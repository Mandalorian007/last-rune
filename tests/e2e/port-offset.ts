/**
 * How a checkout picks its e2e port offset. Pure logic plus one synchronous port probe; ports.ts
 * applies it once at load, and tests/e2e/port-offset.test.ts covers it (vitest, not Playwright).
 *
 * The offset: `E2E_PORT_OFFSET` if set (used as given, never moved). Otherwise a start offset
 * (0 for the main checkout, a stable hash of the root path for a git worktree, whether under
 * `.claude/worktrees/` or a linked `git worktree add ../last-rune-wt-x` checkout), then the first
 * offset from there whose every port is free. A server left running by another checkout moves
 * this run along instead of breaking its webServer start or, with `reuseExistingServer`,
 * silently testing someone else's code.
 *
 * Same scheme as the engine's e2e/ports.ts (copied, not imported: it is test tooling). The game's
 * base ports end in 3, 5 and 0 and the offsets step by 10, so at any offset they never collide
 * with the engine harness's ports, which end in 2, 4, 6, 7, 8 and 9.
 */
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';

const WORKTREES = '/.claude/worktrees/';
/** Hashed offsets: 10, 20, … 5000. */
export const SLOTS = 500;
/** Base ports at offset 0: vite preview (3), vite dev (5) and the `pnpm social` cover page (0). */
export const BASES = [4173, 5175, 6290] as const;
/**
 * Ports browsers refuse to load (Chromium's and WebKit's restricted-port lists, from 4000 up).
 * An offset that would put any base port on one is skipped.
 */
export const UNSAFE: ReadonlySet<number> = new Set([
  4045, 4190, 5060, 5061, 6000, 6566, 6665, 6666, 6667, 6668, 6669, 6679, 6697, 10080,
]);

export const slotOffset = (key: string): number =>
  10 + (createHash('sha1').update(key).digest().readUInt16BE(0) % SLOTS) * 10;

/** The checkout's start offset: 0 for the main checkout, a hash of a worktree's root path. */
export function startOffset(cwd: string): number {
  const i = cwd.indexOf(WORKTREES);
  if (i < 0) return linkedWorktreeOffset(cwd);
  const name = cwd.slice(i + WORKTREES.length).split('/')[0];
  return slotOffset(`${cwd.slice(0, i)}${WORKTREES}${name}`);
}

/**
 * A linked git worktree anywhere else (where `.git` is a file, not a directory) also gets a
 * stable start offset from its root path. The main checkout, or no git at all, starts at 0.
 */
function linkedWorktreeOffset(cwd: string): number {
  for (let dir = cwd; ; dir = dirname(dir)) {
    const git = join(dir, '.git');
    if (existsSync(git)) return statSync(git).isFile() ? slotOffset(dir) : 0;
    if (dirname(dir) === dir) return 0;
  }
}

/**
 * The candidate offsets in probe order: the start, then the next slots round the range (the main
 * checkout tries 0 first, then 10, 20, …), skipping any that would use an unsafe port.
 */
export function candidates(start: number, bases: readonly number[] = BASES): number[] {
  const out = start === 0 ? [0] : [];
  const first = start === 0 ? 0 : (start - 10) / 10;
  for (let k = 0; k < SLOTS; k++) out.push(10 + ((first + k) % SLOTS) * 10);
  return out.filter((o) => bases.every((b) => !UNSAFE.has(b + o)));
}

/**
 * Runs in a child process (Playwright loads the config synchronously): for each offset, every
 * port must refuse a connection on 127.0.0.1 and ::1 (nothing serving, whichever address it
 * bound) and accept a bind on 127.0.0.1. Prints the first offset that passes, or the first
 * candidate if none does (the webServer start then reports the clash).
 */
const PROBE = `
const net = require('node:net');
const [bases, offsets] = JSON.parse(process.argv[1]);
const connects = (host, port) => new Promise((done) => {
  const s = net.connect({ host, port });
  const end = (v) => { s.destroy(); done(v); };
  s.setTimeout(300, () => end(false));
  s.once('connect', () => end(true));
  s.once('error', () => end(false));
});
const binds = (port) => new Promise((done) => {
  const srv = net.createServer();
  srv.once('error', () => done(false));
  srv.listen({ host: '127.0.0.1', port, exclusive: true }, () => srv.close(() => done(true)));
});
const free = async (port) =>
  !(await connects('127.0.0.1', port)) && !(await connects('::1', port)) && (await binds(port));
(async () => {
  for (const o of offsets) {
    let ok = true;
    for (const b of bases) if (!(await free(b + o))) { ok = false; break; }
    if (ok) { process.stdout.write(String(o)); return; }
  }
  process.stdout.write(String(offsets[0]));
})();
`;

/** The first offset in `offsets` whose ports are all free; the first offset if the probe fails. */
export function probeOffset(bases: readonly number[], offsets: readonly number[]): number {
  const fallback = offsets[0] ?? 0;
  try {
    const out = execFileSync(process.execPath, ['-e', PROBE, JSON.stringify([bases, offsets])], {
      encoding: 'utf8',
      timeout: 20_000,
    }).trim();
    const n = Number(out);
    return out !== '' && Number.isInteger(n) ? n : fallback;
  } catch {
    return fallback; // The probe could not run: keep the start offset.
  }
}

/** The offset for this run: an explicit `E2E_PORT_OFFSET` as given, else the first free one. */
export function chooseOffset(
  env: string | undefined,
  cwd: string,
  probe: (offsets: number[]) => number = (offsets) => probeOffset(BASES, offsets),
): number {
  if (env !== undefined && env !== '') return Number(env);
  return probe(candidates(startOffset(cwd)));
}
