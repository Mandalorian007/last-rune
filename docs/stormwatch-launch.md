# Stormwatch launch runbook (D-055)

One page for turning on Stormwatch game events and Link Discord in The Last Rune 1.3, across three repos. It lists the steps in order and who does each. The detail lives in the linked docs; follow them, not memory.

Repos: `~/repos/thunderclap-engine` (engine, npm packages), `~/repos/stormwatch` (hub on Convex, bot as a local `npm start` for now, local `master`), `~/repos/last-rune` (the game).

Until step 8, nothing a player sees changes: the shipped game has `STORMWATCH_HUB_URL = null`, so it shows no Stormwatch UI and makes no requests.

## A. User: publish the engine packages

Done, superseded by E-046: `@thunderclap-engine/stormwatch` was never published (v2.1.0's publish stopped on it with a 404). The client became the engine entry `@thunderclap-engine/engine/stormwatch` in engine **2.2.0** (CI-published), with host-electron 0.4.0 unchanged. Steps 2, 3 and the stormwatch part of 5 no longer apply.

Follow `thunderclap-engine/docs/release-2.1.0-checklist.md` (on engine `main`; background in `docs/releasing.md`, "One-time setup").

1. **PM merges `chore/release-2.1.0`** to engine `main` and pushes; CI green on that push. Done 2026-12-03 (539c3d3), after `feat/stormwatch-form-post`. Pack and tag from the latest `main` only.
2. **`@thunderclap-engine/stormwatch` 0.1.0, by hand, once.** Pack from a clean `main` after the merge (the peer range must read `>=2.1.0 <3`), then `npm publish <tgz> --access public --provenance=false`. Checklist §1–2.
3. **Its trusted publisher.** npmjs.com → the package → Settings → Trusted publishing → GitHub Actions, `Mandalorian007` / `thunderclap-engine` / `publish.yml`. Then *Require two-factor authentication and disallow tokens*. Checklist §3.
4. **Cut and push the tag.** `pnpm release 2.1.0 --tag` (runs `pnpm check` and the full Mac e2e; no `--skip-checks`), then push. `publish.yml` publishes engine **2.1.0**, host-electron **0.4.0**, host-capacitor **0.2.0** (minor, `closeExternal`) and host-pwa 0.1.3, and skips stormwatch (already on npm). Checklist §4 onward.
5. **Check:** `npm view @thunderclap-engine/engine@2.1.0 version`, and the same for `host-electron@0.4.0`, `host-capacitor@0.2.0` and `stormwatch@0.1.0`.

## B. User: deploy the hub

Follow `stormwatch/docs/deploy.md` §9, "First hub deploy (bot already live)". Its step numbers are given in brackets. The bot keeps running throughout; the schema change is additive.

**Where it runs today:** the live data is in the Convex *development* deployment `opulent-cat-636` ("dev in prod", the user's choice of 2026-11-16). Wherever a step says Production, read `opulent-cat-636`; `<deployment>` is `opulent-cat-636`, so the hub URL is `https://opulent-cat-636.convex.site`. The live bot is a detached `npm start` on the user's Mac, in `~/repos/stormwatch`, started 2026-11-25. It doesn't run on Fly. See `stormwatch/docs/deploy.md`, "Where it runs today".

6. **Back up and preflight** [§9.1–2]: Convex dashboard → `opulent-cat-636` (the deployment the live bot uses) → Backups → Backup Now. Then, on a clean `master`: `npm ci && npm run check && npm run hub:preflight` → `Preflight passed`.
7. **Discord OAuth redirect** [§9.3]: Developer portal → your application → OAuth2 → Redirects → add exactly `https://opulent-cat-636.convex.site/v1/link/discord/callback`.
8. **Convex env vars, except the switch** [§9.4]: set `DISCORD_CLIENT_ID`, `DISCORD_CLIENT_SECRET` (dashboard, not the shell) and `STORMWATCH_SESSION_SECRET` (`openssl rand -hex 32`; keep a copy in your password manager). **Not** `DISCORD_GUILD_ID` yet. Never set `HUB_ALLOW_LOCALHOST` on production.
9. **Deploy the functions with the hub off** [§9.5]. **This deploys to `opulent-cat-636`, the deployment with the live data; it goes ahead only on the user's explicit OK.** `CONVEX_DEPLOY_KEY=<the dev: key in .env> npx convex deploy`, then `npm run hub:smoke -- https://opulent-cat-636.convex.site --expect-disabled` → sign-in says `sw_error=hub_misconfigured`. Check the bot (`/sw-rank`, dashboard Logs).
10. **Turn the hub on, last** [§9.6]: set `DISCORD_GUILD_ID` = the ThunderClap server id. No redeploy needed.
11. **Smoke** [§9.6]: `npm run hub:smoke -- https://opulent-cat-636.convex.site` → all eight checks pass, and the redirect_uri it prints matches step 7 exactly.
12. **Restart the bot** [§9.7]: the live bot runs on the Mac, not on Fly, so this is a local restart, not a Fly deploy. Stop the running `npm start` in `~/repos/stormwatch`, then start it again from the deployed `master` under something that outlives the shell. Commands: `stormwatch/docs/deploy.md`, "Where it runs today" and §9 step 7. Never run two copies: two copies double every XP grant. A command-drift warning is expected until the next step. Moving the bot to Fly is optional and comes later.
13. **Register `/sw-games`** [§9.8]: `npm run register-commands -- --dry-run`, then `npm run register-commands`, then `npm run check:drift` → `Commands in sync`.
14. **Record the schema baseline** [§9.10]: `npm run hub:preflight -- --record` and commit `scripts/schema-baseline.json`.

The player-facing check in §9.9 (Link Discord in the real game, the cloak card) is step 17, done 2026-12-03.

## C. PM: ship The Last Rune 1.3

15. ✅ **Finish `ws/stormwatch-real`** (done 2026-12-03, merge 4b5d681; engine 2.2.0). In its worktree, follow `docs/workstreams/stormwatch.md` → "Finish after publish" (on that branch): engine `^2.2.0` (the Stormwatch client is the engine entry `@thunderclap-engine/engine/stormwatch`, E-046; there is no separate stormwatch package) and host-electron `^0.4.0`, `pnpm install` (lockfile names registry tarballs only, no `file:`), wire up `BrowserSignIn.closesBrowser` (the "close the browser to come back" line), gates (`pnpm check`, `env -u NODE_ENV pnpm build`, the e2e suite), commit the lockfile, merge to `main`.
16. ✅ **Point the game at the hub** (done 2026-12-03, 59e6419; Pages redeployed) (PM decision, logged): set `STORMWATCH_HUB_URL` in `games/last-rune/stormwatch/config.ts` to `https://opulent-cat-636.convex.site`, run `node scripts/desktop/connect.mjs` (writes `thunderclap.desktop.connect` in `package.json`; `connect.test.ts` in `pnpm check` fails if you skip it), commit both. The hub's `lastrune` manifest already allows `https://mandalorian007.github.io`; native origins such as `app://bundle` are always allowed for CORS.
17. ✅ **Verify as a player** (done 2026-12-03: the user confirmed Discord linking works on the live build) (`stormwatch/docs/deploy.md` §9.9): on the Pages build, Link Discord → approve → back in the game linked; finish a run over a minute → the "Cloak of the Last Rune" card in the levels channel, the cloak in the wardrobe, `/sw-games` lists the game. On the desktop build, Link Discord opens the system browser and links by itself.
18. ✅ **Release 1.3.0** (done 2026-12-04, tag `v1.3.0`): bump `package.json` to `1.3.0`, `pnpm check` and `pnpm build` green, push `main` (Pages deploys), CI and Pages green, tag `v1.3.0`, and publish the GitHub Release with the notes in [release/v1.3.md](release/v1.3.md). Update STATUS and PLAN.

## Rollback and kill switch

Detail: `stormwatch/docs/deploy.md` §9, "Turning the hub off, and rolling back".

- **Hub kill switch (seconds, no redeploy):** `npx convex env remove DISCORD_GUILD_ID`, then `npm run hub:smoke -- … --expect-disabled`. Events get a retryable `503`, so games keep their outboxes and lose nothing; sign-in fails closed with a plain "couldn't link" toast in the game; the bot stops announcing; every other bot feature is unaffected. To also refuse existing sessions, remove `STORMWATCH_SESSION_SECRET` (restoring the same value later brings them back). Switch back on by setting `DISCORD_GUILD_ID` again and running `hub:smoke`.
- **Hub code:** prefer the kill switch plus a fix. If you must run old functions, keep the current `convex/schema.ts`. Roll the bot back by restarting the local process from the old commit, after the functions (on Fly later: `fly deploy --image …`). Bad data: restore the step 6 backup.
- **Game:** set `STORMWATCH_HUB_URL` back to `null`, run `node scripts/desktop/connect.mjs`, push. Pages redeploys a build with no Stormwatch UI and no requests. Players' queued events stay in their browsers.
- **npm:** published versions can't be replaced. Ship a fix as a patch version, or `npm deprecate` a bad one; the game pins by range in `package.json`.
