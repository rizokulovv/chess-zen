import { useId, type CSSProperties, type ReactNode } from 'react';

/**
 * "Hajmli" (volume) piece set: Chess Zen's own chunky, softly shaded artwork.
 * Rounded silhouettes, a top-to-bottom body gradient, a light from the left
 * and thin outlines. Kept in its own module because it is a React component
 * (it needs `useId` for per-instance gradient and clip ids).
 */

export type PieceKind = 'P' | 'N' | 'B' | 'R' | 'Q' | 'K';

interface VolumePalette {
  top: string;
  bottom: string;
  outline: string;
  /** Opacity of the white highlight on the lit (left) side. */
  light: number;
  /** Opacity of the shadow on the right side. */
  shade: number;
}

const VOLUME_WHITE: VolumePalette = { top: '#ffffff', bottom: '#dcd9d6', outline: '#55514e', light: 0.7, shade: 0.16 };
const VOLUME_BLACK: VolumePalette = { top: '#5d5a58', bottom: '#242221', outline: '#161514', light: 0.26, shade: 0.3 };

const plinth = (x: number, width: number) => <rect x={x} y={77} width={width} height={14} rx={7} />;
const disc = (y: number, half: number) => <rect x={50 - half} y={y} width={half * 2} height={7} rx={3.5} />;
const flare = (top: number, half: number, spread: number) => (
  <path
    d={`M${50 - half} ${top}C${50 - half} ${top + 10} ${44 - spread} ${top + 16} ${38 - spread} 78H${62 + spread}C${56 + spread} ${top + 16} ${50 + half} ${top + 10} ${50 + half} ${top}Z`}
  />
);

/** Each piece: outline geometry (also used as the clip for the side light) plus dark details on top. */
const VOLUME_SHAPES: Record<PieceKind, { silhouette: () => ReactNode; details?: (p: VolumePalette) => ReactNode }> = {
  P: {
    silhouette: () => (
      <>
        {plinth(25, 50)}
        {flare(50, 8, 4)}
        {disc(45, 12)}
        <circle cx={50} cy={32} r={13} />
      </>
    ),
  },
  R: {
    silhouette: () => (
      <>
        {plinth(19, 62)}
        <path d="M34 45H66C65.5 57 66.5 68 71.5 78H28.5C33.5 68 34.5 57 34 45Z" />
        {disc(40, 19)}
        <path d="M25 17.5H37.5V25H44V17.5H56V25H62.5V17.5H75V36C75 38.5 73 40.5 70.5 40.5H29.5C27 40.5 25 38.5 25 36Z" />
      </>
    ),
    details: (p) => <path d="M30 31.5H70" fill="none" stroke={p.outline} strokeWidth={2} strokeOpacity={0.35} />,
  },
  N: {
    silhouette: () => (
      <>
        {plinth(19, 62)}
        <path d="M29.5 78C29.5 67 35 60.5 43.5 55C36 57 28.5 57 23.5 52.5C19 48.5 19.5 42 24.5 37.5C30.5 32 34.5 25.5 40 20C43 17 45.5 13 47.5 9.5C50.5 12 52 14.5 53 17C67.5 20.5 77 32.5 77 48.5C77 61 72.5 68.5 72.5 78Z" />
      </>
    ),
    details: (p) => (
      <>
        <circle cx={42.5} cy={31} r={3.4} fill={p.outline} />
        <path d="M27 46.5C29 46 31 46.4 32.5 47.5" fill="none" stroke={p.outline} strokeWidth={2.2} strokeLinecap="round" />
        <path d="M56.5 22C65 27 70.5 36.5 71 48" fill="none" stroke={p.outline} strokeWidth={2} strokeOpacity={0.35} strokeLinecap="round" />
      </>
    ),
  },
  B: {
    silhouette: () => (
      <>
        {plinth(23, 54)}
        {flare(60, 8.5, 5)}
        {disc(54.5, 13)}
        <path d="M50 17C63.5 24.5 69 36.5 65 47C63.3 51.5 59.6 54.3 56 55H44C40.4 54.3 36.7 51.5 35 47C31 36.5 36.5 24.5 50 17Z" />
        <circle cx={50} cy={12} r={5.5} />
      </>
    ),
    details: (p) => (
      <path d="M57.5 27C52.5 31 48.5 36.5 48 43.5" fill="none" stroke={p.outline} strokeWidth={4} strokeLinecap="round" />
    ),
  },
  Q: {
    silhouette: () => (
      <>
        {plinth(19, 62)}
        {flare(60, 11, 7)}
        {disc(54, 17)}
        <path d="M24 32.5L35.5 55H64.5L76 32.5L63.5 43.5L60.5 27.5L54.5 41.5L50 23.5L45.5 41.5L39.5 27.5L36.5 43.5Z" />
        <circle cx={24} cy={31} r={5} />
        <circle cx={39} cy={25.5} r={5} />
        <circle cx={50} cy={20} r={5.4} />
        <circle cx={61} cy={25.5} r={5} />
        <circle cx={76} cy={31} r={5} />
      </>
    ),
  },
  K: {
    silhouette: () => (
      <>
        {plinth(19, 62)}
        {flare(61, 11, 7)}
        {disc(55, 17)}
        <path d="M45.5 5.5H54.5V12H61V20.5H54.5V29H45.5V20.5H39V12H45.5Z" />
        <path d="M26 41C26 31.5 37 27.5 50 32.5C63 27.5 74 31.5 74 41C74 48.5 68 52.5 65.5 56H34.5C32 52.5 26 48.5 26 41Z" />
      </>
    ),
    details: (p) => <path d="M50 33.5V54" fill="none" stroke={p.outline} strokeWidth={2} strokeOpacity={0.35} strokeLinecap="round" />,
  },
};

const volumeShadow: CSSProperties = { filter: 'drop-shadow(0 2.5px 2px rgba(0, 0, 0, 0.32))' };

/**
 * A component (not a plain render function) so each instance gets unique gradient and
 * clip ids from `useId`: the same piece appears many times on one page.
 */
export function VolumePiece({ kind, color, svgStyle }: { kind: PieceKind; color: 'w' | 'b'; svgStyle?: CSSProperties }) {
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const p = color === 'w' ? VOLUME_WHITE : VOLUME_BLACK;
  const shape = VOLUME_SHAPES[kind];
  const ids = { body: `cz-vb-${uid}`, side: `cz-vs-${uid}`, clip: `cz-vc-${uid}` };
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 100 100"
      width="100%"
      height="100%"
      focusable="false"
      style={{ ...volumeShadow, ...svgStyle }}
    >
      <defs>
        <linearGradient id={ids.body} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={p.top} />
          <stop offset="1" stopColor={p.bottom} />
        </linearGradient>
        <linearGradient id={ids.side} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0.22" stopColor="#ffffff" stopOpacity={p.light} />
          <stop offset="0.44" stopColor="#ffffff" stopOpacity={0} />
          <stop offset="0.6" stopColor="#000000" stopOpacity={0} />
          <stop offset="0.8" stopColor="#000000" stopOpacity={p.shade} />
        </linearGradient>
        <clipPath id={ids.clip}>{shape.silhouette()}</clipPath>
      </defs>
      <g fill={`url(#${ids.body})`} stroke={p.outline} strokeWidth={2.6} strokeLinejoin="round">
        {shape.silhouette()}
      </g>
      <rect width={100} height={100} fill={`url(#${ids.side})`} clipPath={`url(#${ids.clip})`} />
      <g fill="none" stroke={p.outline} strokeWidth={2.6} strokeLinejoin="round">
        {shape.silhouette()}
      </g>
      {shape.details?.(p)}
    </svg>
  );
}
