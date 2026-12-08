#!/usr/bin/env node
/**
 * Vendors the Stockfish.js "lite single-threaded" engine into public/engine/.
 *
 * Why vendor instead of depending on the `stockfish` npm package?
 * The package ships every engine flavour (~205 MB unpacked); the app only needs
 * the ~1.9 MB lite single-threaded build, which runs without cross-origin isolation.
 *
 * The files are copied byte-for-byte (unmodified) and verified with SHA-256 so the
 * GPL "Corresponding Source" pointer in public/engine/SOURCE.md stays accurate.
 */
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const VERSION = '19.0.1';
const FILES = {
  'package/bin/stockfish-19-lite-single.js': {
    out: 'stockfish-19-lite-single.js',
    sha256: 'ccb130d7ff29408531c47d859a49f91d59d4f482d05a53eb1a3231a4f624c91a',
  },
  'package/bin/stockfish-19-lite-single.wasm': {
    out: 'stockfish-19-lite-single.wasm',
    sha256: 'ee4f115bdb2d32cadf96cada104a05b5ec257d7ad6f57582190b49bc71f096de',
  },
  'package/Copying.txt': { out: 'COPYING.txt', sha256: null },
};

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const outDir = join(root, 'public', 'engine');
const work = mkdtempSync(join(tmpdir(), 'chesszen-stockfish-'));

try {
  console.log(`Downloading stockfish@${VERSION} from the npm registry…`);
  const tarball = execFileSync('npm', ['pack', `stockfish@${VERSION}`, '--pack-destination', work, '--silent'], {
    encoding: 'utf8',
  }).trim().split('\n').pop();
  const tgz = join(work, tarball);

  execFileSync('tar', ['-xzf', tgz, '-C', work, ...Object.keys(FILES)]);
  mkdirSync(outDir, { recursive: true });

  for (const [src, { out, sha256 }] of Object.entries(FILES)) {
    const from = join(work, src);
    const digest = createHash('sha256').update(readFileSync(from)).digest('hex');
    if (sha256 && digest !== sha256) {
      throw new Error(`Checksum mismatch for ${src}: expected ${sha256}, got ${digest}`);
    }
    copyFileSync(from, join(outDir, out));
    console.log(`✓ ${out}  sha256=${digest}`);
  }
  console.log(`Engine files written to ${outDir}`);
} finally {
  rmSync(work, { recursive: true, force: true });
}
