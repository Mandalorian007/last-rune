# E2E smoke tests (Playwright, Chromium + WebGPU)

```sh
pnpm exec playwright install chromium   # once per machine
pnpm test:e2e                           # builds, starts vite preview + vite dev, runs tests
E2E_SKIP_BUILD=1 pnpm test:e2e          # reuse the existing dist/
pnpm exec playwright test --headed      # watch it
```

`playwright.config.ts` starts two servers:

| URL | What |
|---|---|
| `http://localhost:4173` | `vite preview` of `dist/` (top-level page) |
| `http://127.0.0.1:5175` | `vite dev` (DEV-only handles for story e2e) |

Those are the main checkout's ports. `tests/e2e/ports.ts` (logic in `port-offset.ts`) picks an offset for each run, so parallel checkouts never reuse each other's servers:

- `E2E_PORT_OFFSET`, if set, is used as given. Nothing is probed.
- Otherwise the main checkout starts at 0 and any git worktree (under `.claude/worktrees/` or a linked `git worktree add ../last-rune-wt-x`) starts at a stable hash of its root path: one of 500 slots, 10 to 5000 in steps of 10.
- From there it takes the first offset whose ports (preview, dev and the `pnpm social` cover port 6290) are all free on 127.0.0.1 and ::1, skipping ports browsers refuse to load. So a server left up by main or another worktree moves this run along instead of being reused.
- The choice is written back to `E2E_PORT_OFFSET` so workers and webServer commands agree, and a non-zero pick is printed once at the start (`e2e ports: E2E_PORT_OFFSET=…`). Set it yourself when you need a known port.

`port-offset.test.ts` is a vitest unit test (run by `pnpm test`); Playwright only runs `*.spec.ts`.

The cross-site iframe embed (an itch.io-style host) is an engine platform check: `thunderclap-engine/packages/engine/e2e/host.spec.ts`.

## WebGPU in headless Chromium

Flags are chosen per OS in `playwright.config.ts` (override with `E2E_CHROMIUM_ARGS="..."`). Verified 2026-11-02 with Playwright 1.64.1 / Chromium 156:

| Platform | Flags | Adapter |
|---|---|---|
| macOS (Apple Silicon) | `--enable-unsafe-webgpu --use-angle=metal` | real GPU (`apple` / `metal-3`) |
| macOS, `--enable-unsafe-webgpu` only | | SwiftShader fallback (`isFallbackAdapter`) |
| macOS, no flags (headless shell) | | `requestAdapter()` → `null` |
| Linux (container / CI) | `--enable-unsafe-webgpu --use-angle=swiftshader --enable-features=Vulkan --use-webgpu-adapter=swiftshader` | SwiftShader (software) |

On Linux, leaving out `--use-angle=swiftshader` still gives an adapter, but canvas screenshots come back all black. That combination passed 140/140 runs in `mcr.microsoft.com/playwright:v1.64.1-noble` (arm64).

