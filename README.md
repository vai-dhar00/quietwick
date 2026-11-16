# Quietwick

A cozy little 3D study world that glows a bit brighter every time you focus.
Personal, non-commercial, free: no accounts, no ads, no tracking, no purchases.

## What it does
- **Three diorama rooms** (Midnight Library, Mountain Cabin, Floating Observatory) rendered with three.js, with weather, time-of-day light, orbit/zoom camera and saved camera views per room.
- **A focus timer that cannot lose your time.** Elapsed time is derived from persisted timestamps, never from counting ticks, so it survives tab switches, background throttling, reloads, crashes and multiple tabs. Seven modes: Just Start, Pomodoro, Deep Work, Flexible, Exam Sprint, Custom, Stopwatch.
- **Rewards that are earned once.** One coin per focused minute plus milestone bonuses, XP and levels, daily quests, 18 achievements. The wallet is recomputed from history, so nothing can be credited twice.
- **A sanctuary to build:** ~60 items (decor, outfits, hair, hats, companions, room colours), seven decoration spots, saved layouts, an avatar editor.
- **A real planner:** tasks with subjects, priorities, due dates, estimates vs. actual focus time, subtasks, repeats, drag-to-reorder, a daily quest board and an end-of-day recap.
- **Statistics, all free:** totals, 14-day and 12-week charts, calendar heatmap, subject split, plain-language insights that state their evidence, full history, JSON/CSV export and JSON restore.
- **A procedural sound mixer:** 13 layers synthesised in the browser (rain, fire, wind, birds, café, train, noise, generative music…), presets, custom presets. No audio files.
- **Things of its own:** rooms that grow with you (a book, a log or a star per session), a clickable constellation of every session, time capsules to your future self, a thought parking lot, recall prompts built from what you said you learned, focus postcards, a companion that naps while you work.
- **Friend study rooms:** peer-to-peer presence for up to six people by invite link. No lobby, no fake users.

## New in V2
- One-click **Start / Continue** with your last setup, and a **Welcome back** card showing your task and next-step bookmark.
- **Just Start** now says what happens at five minutes and lets you choose: keep going or stop.
- **Favourite corner**: keep a room, view, light and sound mix, and return to it in one click.
- **Next-open bookmark**: an optional "next time, begin with…" line per task.
- A second, free rain: **Gentle window patter**. Quick sound picks, a limiter, and no sound until you ask for it.
- **Comfort settings**: still weather, larger text, stronger contrast, timer display, three transparent presets.
- **Enough for today**, **Wick's field notes**, a few things hidden in the rooms, and a compact view for narrow windows.

## Run it
```bash
npm install
npm run dev        # http://localhost:5173
npm test           # 51 unit tests
npm run build && npm run preview
node e2e/run.mjs   # 64 browser checks against http://localhost:4173 (needs Chrome)
```

## How it is put together
```
src/core      pure logic: engine (state machine), session (controller), economy, store, stats, actions
src/world     three.js: World (renderer, camera, picking), room (3 environments), avatar, decor, kit
src/audio     Web Audio synthesis
src/social    Trystero peer-to-peer rooms
src/ui        React panels; App.tsx wires everything
```
The 3D layer is deliberately separate from the timer: if WebGL is missing or crashes, a still picture
replaces it and sessions, rewards and tasks carry on.

### Timer guarantees
- A session stores `segmentStart`, `bankedMs` and `plannedMs`; "now" is always passed in.
- A session never credits more than its plan (stopwatch: 4 h cap).
- If no tab saw the session for over 10 minutes (sleep, frozen or closed tab, clock jump), it asks whether the gap counted instead of assuming.
- A clock set backwards re-anchors the segment; earned time is kept and never goes negative.
- Settlement appends a history record keyed by the session id; a second tab or a reload finds it and does nothing.

### Data and privacy
Everything is stored in this browser's `localStorage` under `quietwick:v1:*`. Nothing is sent to a server.
Friend rooms connect browsers directly over encrypted WebRTC; public relays are used only to find each
other, and the invite's key encrypts that handshake. The only data shared is a presence card: display name,
avatar look, status, and (optionally) minutes focused. Task names, notes and history never leave the device.

## Hosting
A static site on Vercel's free Hobby plan. No environment variables, no database, no paid add-ons.

## Known limits
- Data lives in one browser. Use Progress › Your data to move it.
- Browsers can freeze a hidden tab; the session still counts correctly, but the chime/notification can arrive late.
- Peer-to-peer rooms depend on free public relays and can be blocked by strict networks.

## V3 — a living sanctuary

- **Notebook anywhere** (`P` or the notebook button), free breaks with a gentle end-of-break notice, and a backup offer that follows real progress.
- **A room you can be in**: click a seat, the bookshelf or the window and the avatar walks over; arrow keys walk directly. Objects declare what they can do in `src/core/roomplan.ts`; nothing looks usable that is not.
- **Residents**: the companion makes its own choices (`src/core/pet.ts`); Nell Harrowgate keeps the nook at the east end of the library, follows the clock, and remembers your conversations (`src/core/resident.ts`, `src/core/nell.ts`). All dialogue is authored; there is no AI chat and no network call.
- **Rewards and a mystery**: coins land with a short animation only when really earned; seven new shop items; a readable sky; and one optional mystery, *The Small Flame*.

Tests: `npm test` (74), `node e2e/v3.mjs` (V3 browser checks), `node e2e/run.mjs` (V1/V2 regression, slow under software rendering). See `DEVELOPMENT_STATUS.md`.
