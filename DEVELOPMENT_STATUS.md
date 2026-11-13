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
Legend: **T** = passing automated test · **V** = verified in real Chrome (headless, `e2e/run.mjs`, 38/38 checks) · **W** = written, not yet exercised end to end.

- Focus engine, rewards, quests, achievements, store, multi-tab settlement, gap review, CSV — **T** (41 unit tests, `npm test`)
- 3D rooms (Library, Cabin, Observatory), avatar, companion, room growth — **V**
- Onboarding → session → pause → park thought → reload resume → background-tab completion → rewards → summary → break — **V**
- Exactly-once rewards across two tabs; gap review ("only count up to when I left") — **V**
- Planner: add / complete task, parked thought → task — **V** (edit, subtasks, reorder, repeat: **W**)
- Progress: overview + history — **V** (insights, achievements tab, export/import: **W**, logic unit-tested)
- Sanctuary: buy, insufficient funds, place decoration, avatar colour — **V** (companion/places tabs: **W**)
- Sound: mute persists across reload — **V**; the synthesis itself cannot be heard in headless tests — **W**
- Sky, non-3D fallback, timer without 3D, layout at 1366×768 and 1920×1080, zero console errors — **V**
- Time capsules, postcards, friend rooms (Trystero P2P) — **W**

## Deployment
- Vercel project **quietwick** exists (Hobby, team `team_TeACYREGmnjH02blcp90DM1W`), production domain
  **https://quietwick.vercel.app**, linked to the private GitHub repo `vai-dhar00/quietwick` (branch `main`).
  It currently serves the Vite starter placeholder from the clone flow, not the app.
- **Blocked on one permission:** this session's GitHub app cannot see the new private repo, so `git push` is refused.
  Owner fix: github.com/settings/installations → Claude → Configure → Repository access → add `quietwick` → Save.
- Then: `add_repo vai-dhar00/quietwick (push)` → `git remote add origin https://github.com/vai-dhar00/quietwick.git`
  → `git push -f origin main` → Vercel auto-builds (`npm run build`, output `dist`) → verify with
  `URL=https://quietwick.vercel.app/ node e2e/run.mjs` and in Chrome.
- The Vercel connector lost its team scope after the identity check (403); the dashboard in Chrome still works and is enough.
- No existing project has been touched. $0 spent. v0 not used.

## Next steps (in order)
1. Owner completes the Vercel identity check; push; confirm the production build.
2. Run the smoke test against the live URL; two-tab friend-room test on the live URL.
3. Exercise the remaining **W** items once; fix anything found.

## Deferred (architecture leaves room)
More rooms (café, night train, ocean), free-placement decorating, account sync backend, seasonal items, more companion animations, Playwright suite in CI.

## Commands
`npm install` · `npm run dev` · `npm test` · `npm run build` · `npm run preview`
