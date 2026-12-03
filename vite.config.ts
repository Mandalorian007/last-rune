import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

// GitHub Pages serves the game from a sub-path (/last-rune/), and the Electron shell loads it
// from disk: every asset URL must be relative (base: './').
export default defineConfig({
  base: './',
  resolve: {
    alias: {
      '@game': fileURLToPath(new URL('./games/last-rune', import.meta.url)),
    },
  },
  build: {
    target: 'es2022',
    outDir: 'dist',
    assetsInlineLimit: 4096,
  },
  test: {
    include: [
      'games/**/*.test.ts',
      'tests/unit/**/*.test.ts',
      'tests/e2e/**/*.test.ts',
      'scripts/**/*.test.ts',
    ],
    // The solver searches run 0.4-2 s idle but over 10 s on a loaded machine (parallel e2e,
    // other worktrees); the 5 s default made them a rare `pnpm check` flake.
    testTimeout: 30_000,
  },
});
