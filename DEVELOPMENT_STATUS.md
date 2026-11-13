# Quietwick — development status

_Last updated: 2026-11-13 (audit from the actual files, not from memory)._

## What this is
A local-first, zero-cost cozy 3D study world. Vite + React 19 + TypeScript + three.js.
No backend, no accounts, no paid services. Friend rooms are peer-to-peer (Trystero/WebRTC).

## Architecture (src/)
| Area | Files | Role |
| --- | --- | --- |
| Domain | `core/types.ts`, `core/util.ts` | Plain-JSON models, date helpers |
| Focus engine | `core/engine.ts` | Pure, timestamp-driven session state machine (no tick counting) |
| Runtime | `core/session.ts` | Controller: ticks, heartbeat, idempotent settlement, breaks, events |
| Economy | `core/economy.ts`, `core/catalog.ts` | Rewards, levels, quests, achievements, shop items, rooms. Wallet is *derived* from history + grants − purchases |
| Persistence | `core/store.ts` | Three localStorage slices (main / active / history), read-before-write, cross-tab sync, import/export |
| Mutations | `core/actions.ts` | Validated user actions (tasks, projects, shop, decor, prefs, capsules) |
| Stats | `core/stats.ts` | Aggregates, insights with data thresholds, CSV |
| 3D | `world/World.ts`, `room.ts`, `avatar.ts`, `decor.ts`, `kit.ts` | Renderer/camera/picking, 3 rooms, avatar + companions, decorations |
| Audio | `audio/engine.ts` | Fully procedural Web Audio mixer (13 layers, presets, cues) |
| Social | `social/room.ts` | P2P presence rooms, invite code + key, sanitised presence card |
| UI | `App.tsx`, `ui/*.tsx`, `styles.css`, `panels.css` | HUD, dock, panels, onboarding, sky, postcards |

## Status by feature
Legend: **T** = covered by passing automated tests · **V** = seen working in a browser · **W** = written, not yet exercised.

- Focus engine, rewards, quests, achievements, store, multi-tab settlement, gap review, CSV — **T** (41 unit tests, `npm test`)
- 3D rooms (Library, Cabin, Observatory), avatar, companion, growth (books/logs/stars) — **V** (headless Chrome screenshots)
- Top bar, dock, onboarding card — **V**
- Focus setup panel, HUD, summary, review dialog — **W**
- Planner (today/quests/tasks/subjects/parked) — **W**
- Progress (overview/insights/history/achievements/data export+import) — **W**
- Sanctuary (shop/decorate/wardrobe/companion/places) — **W**
- Sound mixer — **W** (cannot be heard in headless tests)
- Sky (constellation), time capsules, postcards — **W**
- Friend rooms (Trystero) — **W**, needs a two-browser test on the live URL
- Still-picture fallback when WebGL is off — **W**

## Deployment
- Not deployed yet. Target: new Vercel project `quietwick` (Hobby), built by Vercel from a private GitHub repo.
- Vercel account: Hobby plan, team id `team_TeACYREGmnjH02blcp90DM1W`. Nothing existing is to be touched.

## Next steps (in order)
1. `node e2e/run.mjs` browser smoke test of the core loop; fix what it finds.
2. Push to GitHub, create the Vercel project, deploy, verify the live URL.
3. Two-tab friend-room test on the live URL.
4. Polish pass on anything the tests surface.

## Deferred (architecture leaves room)
More rooms (café, night train, ocean), free-placement decorating, account sync backend, seasonal items, more companion animations, Playwright suite in CI.

## Commands
`npm install` · `npm run dev` · `npm test` · `npm run build` · `npm run preview`
