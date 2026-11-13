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

## Deployment — LIVE
- Production: **https://quietwick.vercel.app** (Vercel project `quietwick`, Hobby plan, team `team_TeACYREGmnjH02blcp90DM1W`).
- Source: private GitHub repo `vai-dhar00/quietwick`, branch `main`. Every push to `main` deploys automatically.
- No environment variables, no database, no paid add-ons. $0 spent. No other project was touched. v0 not used.
- Verified on the live URL in real Chrome (2026-11-13): WebGL 2 renders; onboarding → 25-minute session → completion →
  30 coins + quest + achievements (73 total) → summary; two tabs joined the same friend room through an invite link and
  saw each other (same machine — not yet tested across two networks).
- The sandbox cannot reach `*.vercel.app`, so `e2e/run.mjs` runs against a local build of the same commit (38/38).

## Next steps
1. Use it for real sessions; note anything that feels off.
2. Friend rooms across two different networks/devices.
3. Exercise once by hand: time capsules, postcards, backup import, task subtasks/reorder/repeat, companion and places tabs, sound layers.
4. Polish: guest seat positions, more rooms.

## Deferred (architecture leaves room)
More rooms (café, night train, ocean), free-placement decorating, account sync backend, seasonal items, more companion animations, Playwright suite in CI.

## Commands
`npm install` · `npm run dev` · `npm test` · `npm run build` · `npm run preview`
