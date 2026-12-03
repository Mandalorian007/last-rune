// Unit test (vitest) for the e2e port-offset choice. Playwright only runs *.spec.ts here.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createServer, type Server } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import {
  BASES,
  candidates,
  chooseOffset,
  probeOffset,
  SLOTS,
  slotOffset,
  startOffset,
  UNSAFE,
} from './port-offset';

const root = mkdtempSync(join(tmpdir(), 'lr-ports-'));
afterAll(() => rmSync(root, { recursive: true, force: true }));

describe('startOffset', () => {
  it('gives the main checkout (.git directory) offset 0, from any subdirectory', () => {
    const main = join(root, 'main');
    mkdirSync(join(main, '.git'), { recursive: true });
    mkdirSync(join(main, 'tests', 'e2e'), { recursive: true });
    expect(startOffset(main)).toBe(0);
    expect(startOffset(join(main, 'tests', 'e2e'))).toBe(0);
  });

  it('hashes a linked worktree (.git file) anywhere, by its root path', () => {
    const wt = join(root, 'last-rune-wt-x');
    mkdirSync(join(wt, 'sub'), { recursive: true });
    writeFileSync(join(wt, '.git'), 'gitdir: /somewhere/.git/worktrees/x\n');
    const o = startOffset(wt);
    expect(o).toBe(slotOffset(wt));
    expect(o).toBeGreaterThanOrEqual(10);
    expect(startOffset(join(wt, 'sub'))).toBe(o);
  });

  it('hashes a .claude/worktrees/ checkout by its worktree root', () => {
    const base = '/repo/.claude/worktrees/agent-1';
    expect(startOffset(base)).toBe(slotOffset(base));
    expect(startOffset(`${base}/tests/e2e`)).toBe(slotOffset(base));
  });
});

describe('candidates', () => {
  it('starts the main checkout at 0, then 10, 20, …', () => {
    expect(candidates(0).slice(0, 3)).toEqual([0, 10, 20]);
  });

  it('starts a worktree at its slot and wraps round the whole range', () => {
    const c = candidates(4990);
    expect(c.slice(0, 3)).toEqual([4990, 5000, 10]);
    expect(c).not.toContain(0);
  });

  it('skips offsets that put a base port on a browser-restricted port', () => {
    const all = candidates(10);
    for (const o of all) for (const b of BASES) expect(UNSAFE.has(b + o)).toBe(false);
    expect(all).not.toContain(6665 - 5175); // vite dev on 6665 (IRC)
    expect(all).not.toContain(10080 - 6290); // cover page on 10080 (Amanda)
    expect(all.length).toBeGreaterThan(SLOTS - 10);
  });
});

describe('chooseOffset', () => {
  it('uses an explicit E2E_PORT_OFFSET as given, without probing', () => {
    let probed = false;
    const probe = () => {
      probed = true;
      return 999;
    };
    expect(chooseOffset('7', '/anywhere', probe)).toBe(7);
    expect(probed).toBe(false);
  });

  it('probes the candidates from the start offset when unset', () => {
    const base = '/repo/.claude/worktrees/agent-2';
    let seen: number[] = [];
    const got = chooseOffset(undefined, base, (offsets) => {
      seen = offsets;
      return offsets[1] ?? -1;
    });
    expect(seen[0]).toBe(slotOffset(base));
    expect(got).toBe(seen[1]);
  });
});

describe('probeOffset', () => {
  it('moves past an offset whose port is taken', async () => {
    const server: Server = createServer();
    await new Promise<void>((done) => server.listen({ host: '127.0.0.1', port: 0 }, done));
    const addr = server.address();
    if (addr === null || typeof addr === 'string') throw new Error('no port');
    const held = addr.port;
    try {
      // Offset 0 lands on the held port, so the probe must pick 1 (held + 1 is almost surely free).
      expect(probeOffset([held], [0, 1])).toBe(1);
    } finally {
      await new Promise<void>((done) => server.close(() => done()));
    }
  });
});
