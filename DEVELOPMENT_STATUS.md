# Quietwick — development status

_Updated 2026-11-16 · branch `v3` (merged to `main` on release) · live at https://quietwick.vercel.app_

## Current state
V3 ("A living sanctuary") is implemented on top of V2. No rewrite: the timer, sound, Favourite Corner and focus flow are unchanged. Active stage: **5 — test, preview, deploy**.

## V3 outcomes
| Change | What works | Where |
| --- | --- | --- |
| 1 Freedom | **Notebook everywhere**: top-bar button and `P`, before/during/between sessions, over any panel; the draft survives closing and reloading; it writes to the existing parked-thoughts list. **Breaks are free**: dock, shop, decorating, rooms, sky, field notes, Nell and walking all work; the break clock sits above the dock. When it runs out a notice offers *Back to work* / *2 more minutes* / dismiss — nothing closes, moves or restarts. **Backup offer** after real progress since the last export (never by calendar, never during focus), with *Later* and *Don't remind me*. | `ui/Extras.tsx`, `core/backup.ts`, `App.tsx`, `core/session.ts` |
| 2 Presence | Avatar has hips and knees: sits, stands, walks. Click a seat to walk round the furniture and sit; click the floor or use the arrow keys to walk. **Capabilities** (`seat`, `shelf`, `window`, `light`, `music`, `perch`, `scope`) are declared per object in one plan; menus, hotspots and the text view only list what is implemented. Bookshelf: browse (14 authored books) / session books. Window: look out / sky / change the hour. Seats: desk chair, library armchair, beanbag, floor cushion. A focus session walks the avatar back to the desk and keeps it there; at the desk it writes, turns pages and occasionally sips. | `core/nav.ts`, `core/roomplan.ts`, `world/actors.ts`, `world/avatar.ts`, `world/World.ts`, `ui/Room.tsx` |
| 3 Life | **Companion** (cat/fox): scored choices from energy, fondness per spot, new furniture, time of day and whether you are busy — naps, sits, grooms, watches the window, wanders, inspects new furniture, visits you, occasional zoomies; persistent soft preferences; sometimes ignores a pat. Quiet actions only while you focus. **Nell Harrowgate**, the librarian: a nook at the east end of the library, a clock-driven routine (shelving, cart, restoring, tea, reading, rounds, dozing, out for bread with a card left on the desk), authored dialogue with choices, and memory (met, visits, familiarity, your answers, topics heard, recent greetings). Her atlas restoration advances with time and visits. Generic resident framework; one resident. | `core/pet.ts`, `world/petActor.ts`, `core/resident.ts`, `core/nell.ts`, `world/resident.ts`, `world/nook.ts`, `ui/Talk.tsx` |
| 4 Rewards | Coins fly to the balance with the amount shown, only at the moment of earning (event-driven; reloads, other tabs and restores never replay it). Reduced motion shows the amount only. Seven new items: four cheap decorations (15–25), floor cushion (60), wicker basket (75), record player (220, its own sound layer). Shop marks usable items. | `ui/Extras.tsx` (`RewardFx`), `core/catalog.ts`, `world/decor.ts`, `audio/engine.ts` |
| 5 Mystery | **Sky** rewritten for legibility: one star = one finished session, solid line = same day, dotted = next day, clusters by subject or week, click for session details, plain-language legend. **The Small Flame**: a fixed 14-star figure appears after 3 sessions; the same figure is under the paint on the library wall (lamp out); Nell's atlas is missing plate XIV. Telling her (and counting correctly) reveals her grandmother Ada's wall and that Nell painted over it. Loose threads and optional, progressively plainer hints live in the field notes. | `ui/Sky.tsx`, `core/lore.ts`, `core/nell.ts`, `ui/Notes.tsx` |

## Data
- Storage keys unchanged. `main.version` 2 → 3 (`migrateMain`): additive only, in memory on load; storage is rewritten by the next ordinary save. Damaged V3 blocks are rebuilt empty without touching anything else.
- New: `residents` (per-resident memory, `v:1`), `pet` (`v:1`), `lore` (`v:1`), `backup`, `prefs.backupReminders`, `prefs.floorLampOn`. All are inside `main`, so the existing JSON backup exports and restores them.
- Rewards: wallet is still derived. The mystery's one-time 40 coins is a keyed grant (`secret:small-flame`).

## Tests
- `npm test` — 74 unit tests. New in `tests/v3.test.ts` (23): v2→v3 migration from a realistic v2 profile, damaged-block repair, backup round trip of V3 state, backup reminder rules, break extension, room plan honesty, path-finding round furniture and into the nook, Nell's memory/greetings/absence/familiarity/routine/project, all mystery branches, companion behaviour.
- `node e2e/v3.mjs [KLMNOP]` — 83 browser checks in disposable Chrome profiles (needs `npm run preview` on :4173): K freedom, L presence, M companion and Nell, N the mystery start to finish, O rewards/shop/3D-off/reduced motion/backup→restore, P a V2 profile opening in V3 and layouts. The 3D room is stepped with `window.__qwWorld.advance(seconds)` because software rendering is too slow to wait on frames.
- `node e2e/run.mjs` — the 64 V1/V2 regression checks. Takes ~13 min under software rendering (the V3 suite ~11 min): run them in the background.
- Test-only hooks: `window.__qwForce = { nell, quality, fps }`, `window.__qwWorld`.

## Deployment
- Vercel project `quietwick` (Hobby), Git-linked to private `vai-dhar00/quietwick`. `main` = production; other branches get preview deployments (Vercel-auth protected, separate origin and storage).
- Rollback: Vercel dashboard › Deployments › previous production › Promote, or `git revert` on `main`.

## Known limits
- Software-rendered frame rate is ~15% lower than V2 (1.5 vs 1.75 fps in the headless test browser); draw calls were cut back by merging static nook and outdoor geometry. Check on real hardware.
- Nell exists only in the library. Cabin and observatory have walking, the window, the desk chair and purchased seats, but no room-specific objects to use yet.
- Dialogue is finite and authored (about 110 lines). After the story is told, greetings rotate and topics settle on a final line.
- The companion's energy is not saved between visits; only its preferences are.
- Walking guests (friend rooms) are not synchronised: friends still appear seated.
- Sound is measured, not heard, including the new record-player layer.
- Data is per browser; a backup file is the only transfer.

## Remaining / deferred
Residents beyond Nell (the astronomer "V." is seeded in dialogue only); a second mystery; room-specific interactions for cabin and observatory; saved companion energy; Study Trail mementos; seasonal collections; friend visits.

## Usage credits
Not measurable from inside the session. Claude settings showed $4.01 of a $35 monthly limit used before V3 began (auto-reload off).

## Exact next action
None pending after release. For new work: branch from `main`, run `npm test`, `node e2e/v3.mjs`, `node e2e/run.mjs` (background), push the branch for a preview, then merge.
