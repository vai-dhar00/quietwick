# Quietwick — development status

_Updated 2026-11-14 · branch `v2` → merged to `main` on release · live at https://quietwick.vercel.app_

## Current state
V2 ("The next chapter") is implemented on top of V1. No rewrite; V1 systems were extended.

## What V2 added (all in existing files unless noted)
| Area | What | Where |
| --- | --- | --- |
| Begin / return | Focus panel leads with one **Start / Continue** action (last setup), **Just Start** with an explicit *keep going / stop at five* choice, everything else under *More options*. Returning users get a dismissible **Welcome back** card with their task and bookmark. Nothing auto-starts. | `ui/Focus.tsx`, `App.tsx` (`WelcomeBack`), `core/session.ts` (`lastSetup`), `core/engine.ts` (`roll`) |
| Favourite corner | Saved only on request (My room › Places): room, camera, light, lamp, sound mix. *Return to my corner* restores those; never touches mute, volume or a timer. | `core/actions.ts` (`saveCorner`, `restoreCorner`), `ui/Sanctuary.tsx` |
| Next-open bookmark | Optional "Next time, begin with…" on the summary card and in the task editor; shown on Welcome back and in the focus panel; per task, or general when there is no task. | `core/actions.ts` (`setBookmark`), `ui/Focus.tsx`, `ui/Tasks.tsx` |
| Sound | New free layer **Gentle window patter** (separate drops scheduled on the audio clock, almost no hiss). Quick picks: Silence / Rainfall / Gentle rain / Favourite mix; full mixer under *More sounds*. Limiter + per-layer headroom, slower fades, quieter defaults for new profiles. Sound starts only from a sound control or a session start, never from a stray click or a reload. Rooms no longer change the mix unless opted in. | `audio/engine.ts`, `ui/Panels.tsx` (`AudioPanel`) |
| Comfort | Settings › Comfort: three transparent presets, reduce motion, still weather, quiet view, larger text, stronger contrast, timer shows time left / time so far / nothing. | `ui/Panels.tsx` (`SettingsPanel`), `core/actions.ts` (`COMFORT_PRESETS`) |
| Finish | "That's enough for today": lamp out, avatar leans back, companion sleeps, no dock, no prompts. | `ui/Focus.tsx`, `App.tsx` (`RestCard`), `world/avatar.ts` (`rest` pose) |
| Thought parking | Labelled button on the timer, review link on the summary, clearer tab name. | `ui/Focus.tsx`, `ui/Tasks.tsx` |
| Discovery | Three handcrafted finds (lamp-off wall stars, an odd book in the library, a photograph in the cabin) plus the existing companion one. **Wick's field notes** (click the logo, or N): places, finds, and a tiny Study Trail of finished tasks. No rewards for new finds; nothing surfaces during a session. | `world/room.ts`, `ui/Notes.tsx` (new) |
| Navigation | Dock labels: Tasks, Progress, My room, Sky, Friends, Sound. Sound button on the timer. | `App.tsx` |
| Compact view | Under 560 px wide the 3D room is not mounted; timer, task and sound remain. | `App.tsx`, `panels.css` |

## Data
- Storage keys unchanged (`quietwick:v1:main|active|history`). `main.version` 1 → 2 via `migrateMain` (`core/store.ts`): additive only, unknown fields kept, runs in memory on load; storage is rewritten only by the next ordinary save.
- One behavioural migration: `prefs.envSound` is set to `false` (rooms keep your mix). Existing sound levels and mute are untouched.
- New optional fields: `lastSetup`, `corner`, `bookmark`, `visited`, `task.next`, `audio.favorite`, `timer.justStartRoll`, `prefs.{calmVisuals,textLarge,highContrast,timerView,hints}`, `session.roll`.

## Tests
- `npm test` — 51 unit tests (engine, economy, store, controller, stats, V2 migration from a realistic v1 profile, Just Start choice, bookmark, corner, room sound).
- `node e2e/run.mjs` — 64 browser checks in disposable Chrome profiles (needs `npm run preview` on :4173). Covers the V1 core loop plus every V2 item above, measured sound levels, backup export → restore in a second profile, a v1 profile opening in v2, 1366/1920 layouts, the narrow view, and keyboard start.
- Sound is measured, not heard: Rainfall vs Gentle patter differ in level (~0.028 vs ~0.003 RMS, peaks 0.12 vs 0.06) and frame-to-frame variation (0.08 vs 0.67); all 14 layers at full volume peak at 0.56 (no clipping).

## Deployment
- Vercel project `quietwick` (Hobby), Git-linked to private `vai-dhar00/quietwick`. `main` = production; other branches get preview deployments.
- Rollback: Vercel dashboard › Deployments › previous production › Promote, or `git revert` the merge on `main`.
- The sandbox cannot reach `*.vercel.app`; live checks are done through Chrome.

## Deferred
More rooms; friend visits to each other's sanctuaries; full Study Trail with 3D mementos; larger field notes; thought categories; account sync; a "find a tool" directory.

## Known limits
- Data is per browser; backup file is the only transfer.
- Friend rooms verified between two tabs on one machine only.
- A frozen background tab can delay the completion chime; the credited time is still exact.

## Exact next action
None pending. For new work: branch from `main`, run both suites, push the branch for a preview, then merge.
