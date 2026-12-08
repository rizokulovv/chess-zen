import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

/*
 * Chess Zen "Staunton" set: original 3D models of the traditional Staunton
 * pattern, rendered with studio lighting. Units: the king is 9.5 tall.
 */

const V2 = THREE.Vector2;
const smooth = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const gauss = (x, w) => Math.exp(-((x / w) ** 2));
const STEP = 0.012;

/* ───────────── lathe profiles ───────────── */

class Profile {
  constructor(x = 0, y = 0) {
    this.pts = [new V2(x, y)];
    this.corners = [];
  }
  get end() {
    return this.pts[this.pts.length - 1];
  }
  mark(round) {
    if (round > 0) this.corners.push({ i: this.pts.length - 1, round });
  }
  L(x, y, round = 0) {
    this.mark(round);
    const a = this.end.clone();
    const b = new V2(x, y);
    const n = Math.max(1, Math.ceil(a.distanceTo(b) / STEP));
    for (let k = 1; k <= n; k++) this.pts.push(a.clone().lerp(b, k / n));
    return this;
  }
  C(x1, y1, x2, y2, x, y, round = 0) {
    this.mark(round);
    const c = new THREE.CubicBezierCurve(this.end.clone(), new V2(x1, y1), new V2(x2, y2), new V2(x, y));
    const n = Math.max(6, Math.ceil(c.getLength() / STEP));
    const p = c.getSpacedPoints(n);
    for (let k = 1; k < p.length; k++) this.pts.push(p[k]);
    return this;
  }
  /** Rounded bead: up by h, bulging `out` beyond the straight line, ending at radius endX. */
  bead(h, out, endX, round = 0) {
    const { x, y } = this.end;
    return this.C(x + 1.33 * out, y, endX + 1.33 * out, y + h, endX, y + h, round);
  }
  /** Concave quarter (scotia): inward first, then up. */
  cove(x1, y1, round = 0) {
    const { x, y } = this.end;
    return this.C(x - 0.55 * (x - x1), y, x1, y1 - 0.55 * (y1 - y), x1, y1, round);
  }
  arc(cx, cy, r, a0, a1, round = 0) {
    this.mark(round);
    const n = Math.max(8, Math.ceil((Math.abs(a1 - a0) * r) / STEP));
    for (let k = 1; k <= n; k++) {
      const a = a0 + ((a1 - a0) * k) / n;
      this.pts.push(new V2(cx + r * Math.cos(a), cy + r * Math.sin(a)));
    }
    return this;
  }
  build() {
    let out = this.pts.slice();
    for (const { i, round } of [...this.corners].sort((a, b) => b.i - a.i)) {
      const P = out[i];
      let acc = 0;
      let ia = i;
      let A = P.clone();
      while (ia > 0) {
        const d = out[ia].distanceTo(out[ia - 1]);
        if (acc + d >= round) {
          A = out[ia].clone().lerp(out[ia - 1], (round - acc) / d);
          break;
        }
        acc += d;
        ia--;
        A = out[ia].clone();
      }
      acc = 0;
      let ib = i;
      let B = P.clone();
      while (ib < out.length - 1) {
        const d = out[ib].distanceTo(out[ib + 1]);
        if (acc + d >= round) {
          B = out[ib].clone().lerp(out[ib + 1], (round - acc) / d);
          break;
        }
        acc += d;
        ib++;
        B = out[ib].clone();
      }
      const arc = new THREE.QuadraticBezierCurve(A, P.clone(), B).getPoints(10);
      out = [...out.slice(0, ia), ...arc, ...out.slice(ib + 1)];
    }
    // drop near-duplicate points
    return out.filter((p, k) => k === 0 || p.distanceTo(out[k - 1]) > 1e-4);
  }
}

function lathe(profile, segments = 256) {
  return new THREE.LatheGeometry(profile.build(), segments, Math.PI, Math.PI * 2);
}

/** Traditional Staunton base: foot, large torus, scotia, small bead. Ends at the body's start. */
function base(R, s, waist) {
  return new Profile(0, 0)
    .L(R - 0.02, 0)
    .L(R, 0.25 * s, 0.07 * s)
    .L(R - 0.13 * s, 0.27 * s, 0.05 * s)
    .bead(0.5 * s, 0.12 * s, R - 0.3 * s, 0.03 * s)
    .L(R - 0.42 * s, 0.79 * s, 0.03 * s)
    .cove(waist * R, 1.38 * s, 0.02 * s)
    .bead(0.22 * s, 0.09 * s, (waist - 0.025) * R, 0.02 * s)
    .L((waist - 0.07) * R, 1.64 * s, 0.03 * s);
}

/** Moves lathe vertices; `fn(p, r, phi)` edits p in place. phi = 0 faces the camera. */
function displace(geo, fn) {
  const pos = geo.attributes.position;
  const p = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    p.fromBufferAttribute(pos, i);
    const r = Math.hypot(p.x, p.z);
    const phi = Math.atan2(p.x, p.z);
    fn(p, r, phi);
    pos.setXYZ(i, p.x, p.y, p.z);
  }
  geo.computeVertexNormals();
  return geo;
}

/* ───────────── pieces ───────────── */

function goldRing(y, r) {
  const g = new THREE.TorusGeometry(r, 0.028, 12, 200);
  g.rotateX(Math.PI / 2);
  g.translate(0, y, 0);
  return g;
}

function king() {
  const p = base(2.3, 1, 0.6)
    .C(1.0, 2.25, 0.7, 3.95, 0.66, 5.45, 0.02)
    .bead(0.16, 0.09, 0.66, 0.02)
    .L(0.74, 5.63, 0.02)
    .L(1.0, 5.66, 0.03)
    .L(1.0, 5.92, 0.05)
    .L(0.82, 5.94, 0.05)
    .bead(0.14, 0.06, 0.76, 0.02)
    .L(0.6, 6.1, 0.02)
    .C(0.56, 6.55, 0.74, 7.25, 1.07, 7.56, 0.02)
    .C(1.16, 7.62, 1.13, 7.76, 1.0, 7.77)
    .L(0.84, 7.75, 0.02)
    .C(0.6, 7.74, 0.38, 7.96, 0.2, 8.12, 0.02)
    .L(0.15, 8.16, 0.02)
    .L(0.15, 8.3)
    .L(0, 8.3, 0.02);
  const upright = new RoundedBoxGeometry(0.36, 1.42, 0.3, 4, 0.07);
  upright.translate(0, 8.15 + 0.71, 0);
  const bar = new RoundedBoxGeometry(1.06, 0.34, 0.3, 4, 0.07);
  bar.translate(0, 9.02, 0);
  return { wood: [lathe(p), upright, bar], gold: [goldRing(5.79, 1.0)] };
}

function queen() {
  const p = base(2.2, 0.96, 0.6)
    .C(0.98, 2.2, 0.66, 3.95, 0.6, 5.5, 0.02)
    .bead(0.15, 0.08, 0.6, 0.02)
    .L(0.7, 5.67, 0.02)
    .L(0.96, 5.7, 0.03)
    .L(0.96, 5.92, 0.05)
    .L(0.78, 5.94, 0.05)
    .bead(0.13, 0.05, 0.72, 0.02)
    .L(0.54, 6.09, 0.02)
    .C(0.5, 6.6, 0.7, 7.2, 1.02, 7.5, 0.02)
    .C(1.1, 7.55, 1.08, 7.66, 0.97, 7.66)
    .L(0.84, 7.6, 0.02)
    .C(0.6, 7.5, 0.36, 7.7, 0.22, 7.9, 0.02)
    .L(0.12, 7.95, 0.02)
    .L(0.12, 8.02)
    .L(0, 8.02, 0.02);
  const body = displace(lathe(p), (v, r, phi) => {
    if (v.y > 7.2 && r > 0.62) {
      const dip = 1 - Math.pow(Math.abs(Math.cos(4 * phi)), 2.6);
      v.y -= 0.3 * dip * smooth(7.2, 7.58, v.y);
    }
  });
  const parts = [body];
  const top = new THREE.SphereGeometry(0.27, 48, 32);
  top.translate(0, 8.24, 0);
  parts.push(top);
  for (let k = 0; k < 8; k++) {
    const phi = (k * Math.PI) / 4;
    const ball = new THREE.SphereGeometry(0.105, 24, 16);
    ball.translate(0.99 * Math.sin(phi), 7.71, 0.99 * Math.cos(phi));
    parts.push(ball);
  }
  return { wood: parts, gold: [goldRing(5.81, 0.96)] };
}

function bishop() {
  const p = base(2.05, 0.9, 0.6)
    .C(0.92, 2.05, 0.56, 3.55, 0.52, 4.45, 0.02)
    .bead(0.14, 0.07, 0.52, 0.02)
    .L(0.62, 4.61, 0.02)
    .L(0.86, 4.64, 0.03)
    .L(0.86, 4.82, 0.05)
    .L(0.7, 4.84, 0.05)
    .bead(0.12, 0.05, 0.64, 0.02)
    .L(0.42, 4.99, 0.02)
    .C(0.98, 5.15, 1.02, 6.05, 0.64, 6.75, 0.03)
    .C(0.42, 7.1, 0.24, 7.22, 0.13, 7.3)
    .L(0.1, 7.34, 0.02)
    .C(0.27, 7.34, 0.27, 7.68, 0, 7.68, 0.02);
  const n = new THREE.Vector3(0.78, 1, 0).normalize();
  const p0 = new THREE.Vector3(-0.05, 6.12, 0);
  const tmp = new THREE.Vector3();
  const body = displace(lathe(p, 320), (v, r) => {
    if (v.y < 5.05 || v.y > 7.25) return;
    const s = Math.abs(tmp.copy(v).sub(p0).dot(n));
    const f = 1 - smooth(0.045, 0.07, s);
    const g = 1 - smooth(0.12, 0.24, v.x);
    const k = f * g;
    if (k <= 0) return;
    const scale = 1 - 0.72 * k;
    v.x *= scale;
    v.z *= scale;
  });
  return { wood: [body], gold: [] };
}

function rook() {
  const p = base(2.1, 0.92, 0.74)
    .C(1.34, 2.3, 1.22, 3.3, 1.24, 3.95, 0.02)
    .bead(0.17, 0.08, 1.24, 0.02)
    .L(1.36, 4.14, 0.02)
    .L(1.36, 4.3, 0.04)
    .C(1.36, 4.5, 1.52, 4.6, 1.53, 4.8, 0.03)
    .L(1.53, 5.78, 0.02)
    .C(1.53, 5.83, 1.5, 5.86, 1.45, 5.86)
    .L(1.12, 5.86, 0.02)
    .C(1.07, 5.86, 1.05, 5.83, 1.05, 5.78)
    .L(1.05, 5.12, 0.02)
    .L(0, 5.12, 0.04);
  const body = displace(lathe(p, 360), (v, r, phi) => {
    if (v.y <= 5.3 || r < 0.95) return;
    const notch = smooth(-0.12, -0.28, Math.cos(6 * phi));
    v.y -= (v.y - 5.3) * notch;
  });
  return { wood: [body], gold: [] };
}

function pawn() {
  const R = 1.75;
  const s = 0.78;
  const c = 3.16 + Math.sqrt(0.76 ** 2 - 0.37 ** 2);
  const p = base(R, s, 0.6)
    .C(0.8, 1.75, 0.5, 2.5, 0.47, 2.86, 0.02)
    .L(0.56, 2.88, 0.02)
    .L(0.84, 2.91, 0.03)
    .L(0.84, 3.08, 0.05)
    .L(0.5, 3.1, 0.04)
    .L(0.37, 3.16, 0.02)
    .arc(0, c, 0.76, Math.atan2(3.16 - c, 0.37), Math.PI / 2, 0.02);
  return { wood: [lathe(p)], gold: [] };
}

/* ───────────── knight: sculpted head on a turned base ───────────── */

function bezierPath(start, segs) {
  const pts = [new V2(...start)];
  for (const s of segs) {
    const a = pts[pts.length - 1];
    if (s.length === 2) {
      const b = new V2(...s);
      const n = Math.max(2, Math.ceil(a.distanceTo(b) / 0.02));
      for (let k = 1; k <= n; k++) pts.push(a.clone().lerp(b, k / n));
    } else {
      const c = new THREE.CubicBezierCurve(a.clone(), new V2(s[0], s[1]), new V2(s[2], s[3]), new V2(s[4], s[5]));
      const n = Math.max(8, Math.ceil(c.getLength() / 0.02));
      const p = c.getSpacedPoints(n);
      for (let k = 1; k < p.length; k++) pts.push(p[k]);
    }
  }
  return pts;
}

const KNIGHT_OUTLINE = bezierPath(
  [-1.05, 1.7],
  [
    [-1.2, 2.3, -1.28, 2.75, -1.2, 3.2],
    [-1.1, 3.6, -0.86, 3.85, -0.74, 4.05],
    [-0.66, 4.2, -0.62, 4.3, -0.66, 4.38],
    [-0.85, 4.33, -1.05, 4.28, -1.25, 4.3],
    [-1.5, 4.32, -1.72, 4.22, -1.9, 4.28],
    [-2.05, 4.33, -2.12, 4.42, -2.1, 4.5],
    [-2.02, 4.53],
    [-2.14, 4.58],
    [-2.22, 4.7, -2.22, 4.95, -2.1, 5.08],
    [-1.75, 5.45, -1.15, 6.0, -0.78, 6.4],
    [-0.62, 6.58, -0.48, 6.75, -0.42, 6.85],
    [-0.28, 7.42],
    [-0.18, 7.3, -0.05, 7.05, 0.02, 6.95],
    [0.14, 7.3],
    [0.26, 7.15, 0.38, 6.98, 0.45, 6.88],
    [1.05, 6.55, 1.48, 5.75, 1.55, 4.8],
    [1.6, 3.9, 1.45, 2.8, 1.12, 1.7],
  ],
);

const MANE = bezierPath(
  [0.45, 6.88],
  [
    [1.05, 6.55, 1.48, 5.75, 1.55, 4.8],
    [1.6, 3.9, 1.45, 2.8, 1.12, 1.7],
  ],
);

function segDist(px, py, ax, ay, bx, by) {
  const dx = bx - ax;
  const dy = by - ay;
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(px - ax - t * dx, py - ay - t * dy);
}

function nearestOnPolyline(pts, x, y, closed) {
  let best = Infinity;
  let bx = 0;
  let by = 0;
  let bs = 0;
  let acc = 0;
  const n = closed ? pts.length : pts.length - 1;
  for (let k = 0; k < n; k++) {
    const a = pts[k];
    const b = pts[(k + 1) % pts.length];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len2 = dx * dx + dy * dy || 1e-9;
    const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) / len2));
    const qx = a.x + t * dx;
    const qy = a.y + t * dy;
    const d = Math.hypot(x - qx, y - qy);
    const len = Math.sqrt(len2);
    if (d < best) {
      best = d;
      bx = qx;
      by = qy;
      bs = acc + t * len;
    }
    acc += len;
  }
  return { d: best, x: bx, y: by, s: bs, total: acc };
}

function knightHeadThickness(x, y, d) {
  let W = 0.64 - 0.2 * smooth(-0.9, -2.1, x) * smooth(3.9, 4.6, y);
  W *= 1 - 0.62 * smooth(6.75, 7.35, y);
  const t = Math.min(d / 0.5, 1);
  let z = W * Math.sqrt(1 - (1 - t) ** 2) * (0.92 + 0.08 * Math.min(d / 1.2, 1));

  let det = 0;
  // cheek plate (jowl)
  const rj = Math.hypot(x + 0.72, y - 4.95);
  det += 0.075 * (1 - smooth(0.44, 0.6, rj));
  // eye with socket
  const re = Math.hypot(x + 0.55, (y - 6.02) * 1.25);
  det += 0.08 * (1 - smooth(0, 0.13, re)) - 0.055 * gauss(re - 0.185, 0.045);
  // brow ridge
  det += 0.035 * gauss(Math.hypot(x + 0.5, y - 6.26) - 0.0, 0.16);
  // nostril
  const rn = Math.hypot(x + 1.93, (y - 4.92) * 1.2);
  det += -0.1 * (1 - smooth(0, 0.1, rn)) + 0.03 * gauss(rn - 0.125, 0.035);
  // mouth
  det += -0.065 * (1 - smooth(0, 0.035, segDist(x, y, -2.06, 4.54, -1.6, 4.62)));
  // mane: carved strands along the crest, separated from the neck by a groove
  const m = nearestOnPolyline(MANE, x, y, false);
  if (m.d < 0.75) {
    const along = smooth(0.12, 0.45, m.s) * (1 - smooth(m.total - 0.7, m.total - 0.2, m.s));
    const band = 1 - smooth(0.4, 0.5, m.d);
    const strands = 0.5 - 0.5 * Math.cos(2 * Math.PI * (m.s / 0.27 + m.d / 0.55));
    det += along * (0.035 * band - 0.06 * strands * band * smooth(0.03, 0.14, m.d));
    det += -0.055 * along * gauss(m.d - 0.52, 0.03);
  }
  return Math.max(0, z + det * smooth(0, 0.18, d));
}

function knightHead() {
  const P = KNIGHT_OUTLINE;
  const step = 0.0125;
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const p of P) {
    minX = Math.min(minX, p.x);
    maxX = Math.max(maxX, p.x);
    minY = Math.min(minY, p.y);
    maxY = Math.max(maxY, p.y);
  }
  minX -= 2 * step;
  minY -= 2 * step;
  const nx = Math.ceil((maxX + 2 * step - minX) / step) + 1;
  const ny = Math.ceil((maxY + 2 * step - minY) / step) + 1;
  const inside = new Uint8Array(nx * ny);
  const M = P.length;
  for (let j = 0; j < ny; j++) {
    const y = minY + j * step;
    // scanline crossings
    const xs = [];
    for (let k = 0, l = M - 1; k < M; l = k++) {
      const a = P[k];
      const b = P[l];
      if (a.y > y !== b.y > y) xs.push(((b.x - a.x) * (y - a.y)) / (b.y - a.y) + a.x);
    }
    xs.sort((u, v) => u - v);
    for (let q = 0; q + 1 < xs.length; q += 2) {
      const i0 = Math.ceil((xs[q] - minX) / step);
      const i1 = Math.floor((xs[q + 1] - minX) / step);
      for (let i = Math.max(0, i0); i <= Math.min(nx - 1, i1); i++) inside[j * nx + i] = 1;
    }
  }
  const index = new Int32Array(nx * ny).fill(-1);
  const front = [];
  const uvs = [];
  for (let j = 0; j < ny; j++) {
    for (let i = 0; i < nx; i++) {
      const id = j * nx + i;
      if (!inside[id]) continue;
      let x = minX + i * step;
      let y = minY + j * step;
      const edge =
        !inside[id - 1] || !inside[id + 1] || !inside[id - nx] || !inside[id + nx] || i === 0 || j === 0 || i === nx - 1 || j === ny - 1;
      const near = nearestOnPolyline(P, x, y, true);
      let z;
      if (edge) {
        x = near.x;
        y = near.y;
        z = 0;
      } else {
        z = knightHeadThickness(x, y, near.d);
      }
      index[id] = front.length / 3;
      front.push(x, y, z);
      uvs.push(x / 4, y / 8);
    }
  }
  const nFront = front.length / 3;
  const positions = new Float32Array(nFront * 6);
  const uv = new Float32Array(nFront * 4);
  for (let k = 0; k < nFront; k++) {
    positions[k * 3] = front[k * 3];
    positions[k * 3 + 1] = front[k * 3 + 1];
    positions[k * 3 + 2] = front[k * 3 + 2];
    positions[(nFront + k) * 3] = front[k * 3];
    positions[(nFront + k) * 3 + 1] = front[k * 3 + 1];
    positions[(nFront + k) * 3 + 2] = -front[k * 3 + 2];
    uv[k * 2] = uvs[k * 2];
    uv[k * 2 + 1] = uvs[k * 2 + 1];
    uv[(nFront + k) * 2] = uvs[k * 2];
    uv[(nFront + k) * 2 + 1] = uvs[k * 2 + 1];
  }
  const tris = [];
  for (let j = 0; j < ny - 1; j++) {
    for (let i = 0; i < nx - 1; i++) {
      const a = index[j * nx + i];
      const b = index[j * nx + i + 1];
      const c = index[(j + 1) * nx + i + 1];
      const d = index[(j + 1) * nx + i];
      const quad = [a, b, c, d].filter((v) => v >= 0);
      if (quad.length === 4) {
        tris.push(a, b, c, a, c, d);
      } else if (quad.length === 3) {
        tris.push(quad[0], quad[1], quad[2]);
      }
    }
  }
  const all = tris.slice();
  for (let k = 0; k < tris.length; k += 3) all.push(tris[k] + nFront, tris[k + 2] + nFront, tris[k + 1] + nFront);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geo.setIndex(all);
  geo.computeVertexNormals();
  return geo;
}

function knight() {
  const p = base(2.05, 0.9, 0.62)
    .bead(0.28, 0.1, 1.08, 0.02)
    .L(1.0, 1.78, 0.02)
    .L(0, 1.8, 0.02);
  return { wood: [lathe(p), knightHead()], gold: [], turn: THREE.MathUtils.degToRad(14) };
}

/* ───────────── materials ───────────── */

function grain(base, streaks, seed) {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 32;
  const g = c.getContext('2d');
  g.fillStyle = base;
  g.fillRect(0, 0, c.width, c.height);
  let s = seed;
  const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 340; i++) {
    const x = rnd() * c.width;
    const w = 0.6 + rnd() * 4;
    g.globalAlpha = 0.03 + rnd() * 0.1;
    g.fillStyle = streaks[Math.floor(rnd() * streaks.length)];
    g.fillRect(x, 0, w, c.height);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(2, 1);
  t.anisotropy = 8;
  return t;
}

const MATERIALS = {
  w: new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    map: grain('#dfcda6', ['#c6ad7f', '#efe2c6', '#d4be93'], 7),
    roughness: 0.42,
    clearcoat: 0.35,
    clearcoatRoughness: 0.22,
    sheen: 0.35,
    sheenRoughness: 0.5,
    sheenColor: new THREE.Color('#fff3df'),
    envMapIntensity: Number(new URLSearchParams(location.search).get('ivoryEnv') ?? (location.search.includes('export') ? 0.26 : 0.38)),
  }),
  b: new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    map: grain('#141010', ['#2a1e18', '#0a0808', '#211915'], 11),
    roughness: 0.26,
    clearcoat: 1,
    clearcoatRoughness: 0.05,
    envMapIntensity: 1.35,
  }),
  gold: new THREE.MeshPhysicalMaterial({ color: new THREE.Color('#d8b46a'), metalness: 1, roughness: 0.24 }),
};

/* ───────────── scene ───────────── */

const BUILDERS = { K: king, Q: queen, R: rook, B: bishop, N: knight, P: pawn };
const MODELS = Object.fromEntries(Object.entries(BUILDERS).map(([k, fn]) => [k, fn()]));

/** Board images enlarge the short pieces a little so they stay legible in small squares. */
const BOARD_SCALE = { K: 1, Q: 1, B: 1, N: 1, R: 1.08, P: 1.15 };

function pieceGroup(kind, color) {
  const m = MODELS[kind];
  const g = new THREE.Group();
  if (EXPORT) g.scale.setScalar(BOARD_SCALE[kind]);
  for (const geo of m.wood) {
    const mesh = new THREE.Mesh(geo, MATERIALS[color]);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    g.add(mesh);
  }
  for (const geo of m.gold) g.add(new THREE.Mesh(geo, MATERIALS.gold));
  if (m.turn) g.rotation.y = m.turn;
  return g;
}

function contactShadowTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(128, 128, 0, 128, 128, 128);
  grad.addColorStop(0, 'rgba(0,0,0,0.55)');
  grad.addColorStop(0.55, 'rgba(0,0,0,0.28)');
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 256, 256);
  return new THREE.CanvasTexture(c);
}

const params = new URLSearchParams(location.search);
const EXPORT = params.has('export');
const SIZE = Number(params.get('size') ?? (EXPORT ? 768 : 380));
const ASPECT = Number(params.get('aspect') ?? 1);
const W = Math.round(SIZE * ASPECT);
const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(1);
renderer.setSize(W, SIZE, false);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = Number(params.get('exposure') ?? 1.0);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.VSMShadowMap;
renderer.setClearColor(0x000000, 0);

const scene = new THREE.Scene();
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = Number(params.get('env') ?? 0.8);

const key = new THREE.DirectionalLight(0xfffaf2, Number(params.get('key') ?? (EXPORT ? 2.7 : 2.5)));
key.position.set(-4, 10, 8);
key.castShadow = true;
key.shadow.mapSize.set(2048, 2048);
Object.assign(key.shadow.camera, { left: -6, right: 6, top: 11, bottom: -2, near: 1, far: 40 });
key.shadow.bias = -0.0006;
key.shadow.normalBias = 0.02;
key.shadow.radius = 10;
key.shadow.blurSamples = 24;
scene.add(key);
const rim = new THREE.DirectionalLight(0xfff0da, 1.7);
rim.position.set(6, 6, -7);
scene.add(rim);
const fill = new THREE.DirectionalLight(0xe6ecff, 0.45);
fill.position.set(7, 2, 6);
scene.add(fill);

const showGround = params.get('ground') !== '0';
if (showGround) {
  const contact = new THREE.Mesh(
    new THREE.PlaneGeometry(5.6, 5.6),
    new THREE.MeshBasicMaterial({ map: contactShadowTexture(), transparent: true, depthWrite: false, opacity: EXPORT ? 0.7 : 1 }),
  );
  contact.rotation.x = -Math.PI / 2;
  contact.position.y = 0.004;
  scene.add(contact);
}

const camera = new THREE.PerspectiveCamera(16, ASPECT, 1, 200);
const target = new THREE.Vector3(0, EXPORT ? 4.55 : 4.72, 0);
const elev = THREE.MathUtils.degToRad(Number(params.get('elev') ?? 11));
const dist = (EXPORT ? 10.6 : 10.5) / (2 * Math.tan(THREE.MathUtils.degToRad(8)));
camera.position.set(0, target.y + dist * Math.sin(elev), dist * Math.cos(elev));
camera.lookAt(target);

const NAMES = { K: 'Shoh', Q: 'Farzin', R: 'Ruh', B: 'Fil', N: 'Ot', P: 'Piyoda' };

function renderPiece(kind, color) {
  const g = pieceGroup(kind, color);
  scene.add(g);
  renderer.render(scene, camera);
  scene.remove(g);
  const out = document.createElement('canvas');
  out.width = W;
  out.height = SIZE;
  out.getContext('2d').drawImage(renderer.domElement, 0, 0);
  return out;
}

const big = params.get('big');
if (EXPORT) {
  // Square board images: rendered at SIZE (supersampled), saved at `out` px as WebP.
  const OUT = Number(params.get('out') ?? 256);
  const result = {};
  for (const color of ['w', 'b']) {
    for (const kind of ['K', 'Q', 'R', 'B', 'N', 'P']) {
      const src = renderPiece(kind, color);
      const o = document.createElement('canvas');
      o.width = o.height = OUT;
      const ctx = o.getContext('2d');
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      // Soft baked shadow so ivory stays visible on light squares (no outline).
      const sil = document.createElement('canvas');
      sil.width = sil.height = OUT;
      const sctx = sil.getContext('2d');
      sctx.imageSmoothingQuality = 'high';
      sctx.drawImage(src, 0, 0, OUT, OUT);
      sctx.globalCompositeOperation = 'source-in';
      sctx.fillStyle = `rgba(28, 18, 10, ${Number(params.get('shadow') ?? 0.6)})`;
      sctx.fillRect(0, 0, OUT, OUT);
      const blur = Number(params.get('blur') ?? 2.6) * (OUT / 256);
      ctx.filter = `blur(${blur}px)`;
      ctx.drawImage(sil, 0, blur * 0.7);
      ctx.filter = 'none';
      ctx.drawImage(src, 0, 0, OUT, OUT);
      result[color + kind] = o.toDataURL('image/webp', Number(params.get('q') ?? 0.92));
      document.getElementById('big').append(o);
    }
  }
  window.__exports = result;
} else if (big) {
  for (const id of big.split(',')) document.getElementById('big').append(renderPiece(id[1], id[0]));
} else {
  const grid = document.getElementById('grid');
  for (const color of ['w', 'b']) {
    for (const kind of ['K', 'Q', 'R', 'B', 'N', 'P']) {
      const fig = document.createElement('figure');
      fig.append(renderPiece(kind, color));
      const cap = document.createElement('figcaption');
      cap.textContent = NAMES[kind];
      fig.append(cap);
      grid.append(fig);
    }
  }
}
window.__done = true;
