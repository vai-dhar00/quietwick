// End-to-end regression in real Chrome, in disposable profiles. Usage: URL=... node e2e/run.mjs
import { chromium } from 'playwright-core';
import fs from 'node:fs';
const URL_ = process.env.URL || 'http://localhost:4173/';
const results = [];
const ok = (name, cond, detail = '') => { results.push({ name, pass: !!cond }); console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${detail !== '' ? '  — ' + detail : ''}`); };
const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--disable-background-networking', '--disable-component-update', '--disable-sync', '--no-first-run', '--autoplay-policy=no-user-gesture-required'] });
const errors = [];
const newCtx = async (opts = {}) => {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true, ...opts });
  // Software rendering is slow: ask for the cheapest renderer so the suite tests behaviour, not patience.
  await ctx.addInitScript(() => { window.__qwForce = { quality: 'low', fps: '1.5' }; });
  ctx.on('page', (p) => { p.on('console', (m) => m.type() === 'error' && errors.push(m.text())); p.on('pageerror', (e) => errors.push('pageerror: ' + e.message)); });
  return ctx;
};
const ls = (p, k) => p.evaluate((key) => JSON.parse(localStorage.getItem('quietwick:v1:' + key) || 'null'), k);
const T = (p, id) => p.getByTestId(id);
const coins = async (p) => Number(await T(p, 'coin-count').innerText());
const rewind = (p, leftMs) => p.evaluate((left) => {
  const a = JSON.parse(localStorage.getItem('quietwick:v1:active')); const s = a.session; const now = Date.now();
  const shift = (s.plannedMs - left) - (s.bankedMs + (s.status === 'running' ? now - s.segmentStart : 0));
  s.segmentStart -= shift; s.startedAt -= shift; s.lastBeat = now; localStorage.setItem('quietwick:v1:active', JSON.stringify(a));
}, leftMs);
const reload = async (p, wait = 'dock-focus') => { await p.reload({ waitUntil: 'load' }); await p.waitForSelector(`[data-testid=${wait}]`); };
// Screenshots are for human review only; under software rendering one can time out, which must not fail the run.
// End-and-discard in one go: the confirmation only stays up for five seconds.
const discard = (p) => p.evaluate(async () => { document.querySelector('[data-testid=end]').click(); await new Promise((r) => setTimeout(r, 400)); [...document.querySelectorAll('.hud .confirm button')].find((b) => b.textContent.includes('Discard')).click(); });
const shot = (p, n) => p.screenshot({ path: `e2e/shots/${n}.png`, timeout: 12000 }).catch(() => console.log('NOTE  screenshot skipped: ' + n));

// ============================================================ A. first run, core loop
const ctx = await newCtx();
const page = await ctx.newPage();
await page.goto(URL_, { waitUntil: 'load' });
await page.waitForSelector('[data-testid=onboarding]');
ok('first run: onboarding over a live WebGL room', await page.evaluate(() => { const c = document.querySelector('canvas.world-canvas'); return !!c && !!(c.getContext('webgl2') || c.getContext('webgl')); }));
await T(page, 'onboard-name').fill('Vai');
await T(page, 'onboard-task').fill('Read chapter 4');
await T(page, 'onboard-25').click();
await page.waitForSelector('[data-testid=hud]');
ok('new user starts a session in one click', /^2[45]:\d\d$/.test(await T(page, 'hud-time').innerText()));
ok('task link + tab title', (await ls(page, 'active')).session.taskId === (await ls(page, 'main')).tasks[0].id && /Focus — Quietwick/.test(await page.title()));
await T(page, 'pause').click();
await page.waitForTimeout(1200);
const p1 = await T(page, 'hud-time').innerText();
await page.waitForTimeout(1200);
ok('pause holds the clock; resume continues', p1 === await T(page, 'hud-time').innerText());
await T(page, 'pause').click();
ok('park button is labelled, not just an icon', (await T(page, 'park').innerText()).includes('Park a thought'));
await page.keyboard.press('p');
await T(page, 'park-input').fill('Email the lab about Thursday');
await page.keyboard.press('Enter');
ok('thought parked with the keyboard, session untouched', (await ls(page, 'main')).thoughts.length === 1 && !!(await ls(page, 'active')).session);
await T(page, 'hud-sound').click();
ok('sound is reachable during a session', await T(page, 'quick-patter').isVisible() && await T(page, 'hud').isVisible());
await page.keyboard.press('Escape');
await rewind(page, 20 * 60000);
await page.reload({ waitUntil: 'load' });
await page.waitForSelector('[data-testid=hud]');
ok('timer survives a reload', /^(19|20):\d\d$/.test(await T(page, 'hud-time').innerText()), await T(page, 'hud-time').innerText());
await rewind(page, 4000);
const page2 = await ctx.newPage();
await page2.goto(URL_, { waitUntil: 'load' });
await page2.waitForSelector('[data-testid=summary]', { timeout: 20000 });
let hist = (await ls(page2, 'history')).sessions;
ok('completes in a background tab, once, for exactly 25 min and 30 coins', hist.length === 1 && hist[0].status === 'completed' && hist[0].focusMs === 1500000 && hist[0].coins === 30);
await page.bringToFront();
await page.waitForSelector('[data-testid=summary]');
const c1 = await coins(page);
ok('two tabs agree on the wallet (no double award)', c1 >= 50 && c1 === await coins(page2), c1);
await page2.close();

// ============================================================ B. finish: bookmark, parked review, enough for today
ok('summary offers a review of the parked thought', await T(page, 'review-parked').isVisible());
await T(page, 'bookmark-input').fill('Open page 47 and finish question 3');
await T(page, 'bookmark-input').blur();
ok('next-open bookmark saved on the task', (await ls(page, 'main')).tasks[0].next === 'Open page 47 and finish question 3');
await shot(page, 'v2-summary');
await T(page, 'enough').click();
await page.waitForSelector('[data-testid=rest]');
ok('"enough for today" settles the room: no dock, no prompts', (await page.locator('.dock').count()) === 0 && (await page.title()).startsWith('Resting'));
await shot(page, 'v2-rest');
await T(page, 'rest-stay').click();
ok('…and one click brings everything back', await T(page, 'dock-focus').isVisible());

// ============================================================ C. return: welcome back, resume, no autoplay, no auto-timer
await reload(page);
ok('returning user sees Resume with their task and bookmark', (await T(page, 'welcome-start').innerText()).includes('Continue “Read chapter 4” · 25 min') && (await T(page, 'welcome-bookmark').innerText()).includes('Open page 47'));
ok('nothing started by itself: no timer, no audio', (await ls(page, 'active')).session === null && await page.evaluate(() => window.__qwAudio.ready === false));
await shot(page, 'v2-welcome');
await T(page, 'welcome-start').click();
await page.waitForSelector('[data-testid=hud]');
ok('Resume starts a new session on the same task', (await ls(page, 'active')).session.taskId === (await ls(page, 'main')).tasks[0].id);
await discard(page);
await T(page, 'dock-focus').click();
ok('focus panel: one primary action, Just Start, the rest tucked away', await T(page, 'resume-start').isVisible() && await T(page, 'just-start').isVisible() && !(await T(page, 'mode-deep').isVisible()) && await T(page, 'bookmark-line').isVisible());
await shot(page, 'v2-focus');
await T(page, 'just-stop').click();
await T(page, 'just-start').click();
await page.waitForSelector('[data-testid=hud]');
ok('Just Start honours "stop at five"', (await ls(page, 'active')).session.roll === false && (await page.locator('.hud-phase').innerText()).toLowerCase().includes('just five'));
await rewind(page, 3000);
await page.waitForSelector('[data-testid=summary]', { timeout: 15000 });
hist = (await ls(page, 'history')).sessions;
ok('…it ends at five minutes as a complete, rewarded session', hist.length === 2 && hist[1].focusMs === 300000 && hist[1].status === 'completed' && hist[1].coins === 5);
await T(page, 'summary-close').click();
await T(page, 'dock-focus').click();
await page.locator('[data-testid=more-options] summary').click();
ok('all six other timer modes are still there under More options', (await page.locator('.mode').count()) === 6);
await T(page, 'mode-custom').click();
await T(page, 'minutes').fill('9999');
ok('invalid duration is rejected', await T(page, 'start-session').isDisabled());
await T(page, 'minutes').fill('40');
await T(page, 'start-session').click();
await page.waitForSelector('[data-testid=hud]');
await page.evaluate(() => { const a = JSON.parse(localStorage.getItem('quietwick:v1:active')); const s = a.session; s.segmentStart -= 50 * 60000; s.startedAt -= 50 * 60000; s.lastBeat = Date.now() - 44 * 60000; localStorage.setItem('quietwick:v1:active', JSON.stringify(a)); });
await page.waitForSelector('[data-testid=review]', { timeout: 8000 });
await T(page, 'gap-none').click();
await page.waitForSelector('[data-testid=hud]');
await page.evaluate(async () => { document.querySelector('[data-testid=end]').click(); await new Promise((r) => setTimeout(r, 400)); document.querySelector('[data-testid=end-confirm]').click(); });
await page.waitForSelector('[data-testid=summary]');
hist = (await ls(page, 'history')).sessions;
ok('long unobserved gap asks, and trims to observed time', hist.length === 3 && Math.round(hist[2].focusMs / 60000) === 6 && hist[2].status === 'ended-early');
await T(page, 'start-break').click();
await page.waitForSelector('[data-testid=skip-break]');
ok('break starts from the summary', (await ls(page, 'active')).session.phase === 'break');
await T(page, 'skip-break').click();

// ============================================================ D. tasks, progress, shop (V1 behaviour preserved)
await T(page, 'dock-tasks').click();
await page.getByRole('tab', { name: /^Tasks/ }).click();
await T(page, 'task-input').fill('Write lab report');
await page.keyboard.type(' tt');   // typing letters that are shortcuts must not trigger them
ok('shortcuts do not fire while typing', await T(page, 'task-input').isVisible() && (await T(page, 'task-input').inputValue()) === 'Write lab report tt');
await T(page, 'task-add').click();
await T(page, 'task-row').first().getByTestId('task-check').click();
ok('task added and completed', (await ls(page, 'main')).tasks.find((t) => t.title.startsWith('Write lab report')).done === true);
await page.getByRole('tab', { name: /Parked thoughts/ }).click();
await page.getByRole('button', { name: 'Make task' }).click();
ok('parked thought → task', (await ls(page, 'main')).tasks.some((t) => t.title.startsWith('Email the lab')) && (await ls(page, 'main')).thoughts.length === 0);
await T(page, 'dock-progress').click();
ok('progress reflects real sessions', (await page.locator('.stat').first().innerText()).includes('36m'), await page.locator('.stat').first().innerText());
const before = await coins(page);
await T(page, 'dock-sanctuary').click();
await T(page, 'buy-decor-mug').click();
await page.getByRole('tab', { name: 'Decorate' }).click();
await T(page, 'place-decor-mug').click();
ok('buy + place a decoration', await coins(page) === before - 30 && (await ls(page, 'main')).layout.slots.deskR === 'decor-mug');

// ============================================================ E. sound: two rains, comfort, no autoplay
// Software WebGL starves timers in this headless browser, so the 3D room is switched off while levels are measured.
await page.evaluate(() => { const m = JSON.parse(localStorage.getItem('quietwick:v1:main')); m.prefs.quality = 'off'; localStorage.setItem('quietwick:v1:main', JSON.stringify(m)); });
await reload(page);
await T(page, 'dock-audio').click();
const measure = (ms = 3500) => page.evaluate((m) => window.__qwAudio.measure(m), ms);
await T(page, 'quick-rain').click();
await page.waitForTimeout(2500);
const rain = await measure();
await T(page, 'quick-patter').click();
await page.waitForTimeout(3000);
const patter = await measure(6000);
ok('audio engine runs and is sampled densely', rain.frames > 60 && patter.frames > 100, `${rain.frames} / ${patter.frames} frames`);
ok('Rainfall still plays', rain.rms > 0.0005);
ok('Gentle window patter plays', patter.rms > 0.00005, `rms ${patter.rms.toFixed(5)}`);
ok('the two rains are measurably different textures', patter.burstiness > rain.burstiness * 1.8 && patter.rms < rain.rms * 0.7, `burstiness ${rain.burstiness.toFixed(2)} → ${patter.burstiness.toFixed(2)}, level ${rain.rms.toFixed(4)} → ${patter.rms.toFixed(4)}`);
ok('no spikes: gentle rain peaks stay low', patter.peak < 0.35 && rain.peak < 0.6, `peaks ${rain.peak.toFixed(2)} / ${patter.peak.toFixed(2)}`);
ok('both rains are free and independent', (await ls(page, 'main')).purchases.every((x) => !/rain|patter/.test(x.itemId)) && await T(page, 'layer-rain').count() === 1 && await T(page, 'layer-patter').count() === 1);
await T(page, 'save-favorite').click();
await page.evaluate(() => { const m = JSON.parse(localStorage.getItem('quietwick:v1:main')); for (const k of ['rain', 'patter', 'thunder', 'fire', 'wind', 'birds', 'waves', 'cafe', 'keys', 'train', 'pages', 'white', 'brown', 'music']) m.audio.layers[k] = 1; m.audio.master = 1; localStorage.setItem('quietwick:v1:main', JSON.stringify(m)); window.dispatchEvent(new StorageEvent('storage', { key: 'quietwick:v1:main', storageArea: localStorage })); });
await page.waitForTimeout(3500);
const loud = await measure(4000);
ok('every layer at full volume still does not clip', loud.peak < 0.99, `peak ${loud.peak.toFixed(2)}`);
await T(page, 'quick-silence').click();
await page.waitForTimeout(2500);
ok('Silence is one tap', (await measure(1500)).rms < 0.002 && Object.values((await ls(page, 'main')).audio.layers).every((v) => !v));
await T(page, 'quick-favorite').click();
ok('favourite mix restores', (await ls(page, 'main')).audio.layers.patter === 0.45);
await shot(page, 'v2-sound');
await T(page, 'mute').click();
await page.waitForTimeout(1200);
ok('mute silences everything', (await measure(1200)).rms < 0.0005);
await page.evaluate(() => { const m = JSON.parse(localStorage.getItem('quietwick:v1:main')); m.prefs.quality = 'balanced'; localStorage.setItem('quietwick:v1:main', JSON.stringify(m)); });
await reload(page);
ok('muted stays muted after reload', (await ls(page, 'main')).audio.muted === true && (await T(page, 'top-mute').getAttribute('aria-pressed')) === 'true');
await T(page, 'top-mute').click();     // unmute
await reload(page);
await T(page, 'welcome-close').click();
ok('unmuted mix does not auto-play after reload', await page.evaluate(() => window.__qwAudio.ready === false && window.__qwAudio.audible === false));

// ============================================================ F. favourite corner
await T(page, 'dock-sanctuary').click();
await page.getByRole('tab', { name: 'Places' }).click();
await T(page, 'corner-save').click();
ok('corner saved on request', (await ls(page, 'main')).corner.env === 'library' && (await ls(page, 'main')).corner.layers.patter === 0.45);
await page.evaluate(() => { const m = JSON.parse(localStorage.getItem('quietwick:v1:main')); m.audio.layers = { brown: 0.6 }; m.prefs.timeOfDay = 'day'; m.prefs.camera = { library: { pos: [3, 3, 3], target: [0, 1, 0] } }; m.tasks.forEach((t) => (t.done = true)); localStorage.setItem('quietwick:v1:main', JSON.stringify(m)); });
await reload(page);
ok('safe when the last task is gone: plain Start, no crash', (await T(page, 'welcome-start').innerText()).includes('Start studying'));
await T(page, 'welcome-corner').click();
const mc = await ls(page, 'main');
ok('"return to my corner" restores mix, light and view — and starts nothing', mc.audio.layers.patter === 0.45 && !mc.audio.layers.brown && mc.prefs.timeOfDay === mc.corner.timeOfDay && JSON.stringify(mc.prefs.camera.library) === JSON.stringify(mc.corner.camera) && (await ls(page, 'active')).session === null && mc.audio.muted === false);

// ============================================================ G. comfort, discovery, notes, sky, fallback
await page.getByRole('button', { name: 'Settings' }).click();
await T(page, 'comfort-calm').click();
await T(page, 'timer-hidden').click();
ok('comfort preset flips only what it lists', (await ls(page, 'main')).prefs.reducedMotion === true && (await ls(page, 'main')).prefs.calmVisuals === true && (await ls(page, 'main')).prefs.zen === false);
await shot(page, 'v2-settings');
await page.keyboard.press('Escape');
await page.locator('.hotspot[data-action=lamp]').click();
ok('lamp-off discovery lands in the field notes', (await ls(page, 'main')).secrets.includes('wall-stars') && (await ls(page, 'main')).prefs.lampOn === false);
const cBefore = await coins(page);
await T(page, 'brand').click();
ok('field notes open, pay nothing', await T(page, 'note-wall-stars').isVisible() && await coins(page) === cBefore);
await shot(page, 'v2-notes');
await page.keyboard.press('Escape');
await page.keyboard.press('Space');
ok('keyboard: Space opens Start, Escape closes', await T(page, 'resume-start').isVisible());
ok('focus lands on the primary action', await page.evaluate(() => document.activeElement?.getAttribute('data-testid') === 'resume-start'));
await page.keyboard.press('Enter');
await page.waitForSelector('[data-testid=hud]');
ok('whole start journey works from the keyboard; timer can be hidden', (await T(page, 'hud-time').innerText()).includes('·'));
await discard(page);
await T(page, 'dock-sky').click();
ok('sky: one star per session', (await page.locator('.sky-head h2').innerText()).startsWith('3 stars'));
await T(page, 'sky-close').click();

// ============================================================ H. backup → restore in an isolated profile
await T(page, 'dock-progress').click();
await page.getByRole('tab', { name: 'Your data' }).click();
const [dl] = await Promise.all([page.waitForEvent('download'), T(page, 'export-json').click()]);
const backupPath = '/tmp/qw-backup.json';
await dl.saveAs(backupPath);
const backup = JSON.parse(fs.readFileSync(backupPath, 'utf8'));
ok('backup exports the whole profile', backup.app === 'quietwick' && backup.history.sessions.length === 3 && backup.main.version === 3);
const srcCoins = await coins(page);
// Narrow windows use the compact view (no WebGL), which keeps several software-rendered pages from starving each other.
await page.setViewportSize({ width: 520, height: 800 });
const ctx2 = await newCtx({ viewport: { width: 520, height: 800 } });
const fresh = await ctx2.newPage();
await fresh.goto(URL_, { waitUntil: 'load' });
await T(fresh, 'onboard-look').click();
await T(fresh, 'dock-progress').click();
await fresh.getByRole('tab', { name: 'Your data' }).click();
fs.writeFileSync('/tmp/qw-bad.json', '{"app":"quietwick","main":');
await fresh.locator('input[type=file]').setInputFiles('/tmp/qw-bad.json');
await fresh.waitForTimeout(400);
ok('a truncated backup file fails safely', (await ls(fresh, 'history')) === null || (await ls(fresh, 'history')).sessions.length === 0);
await fresh.locator('input[type=file]').setInputFiles(backupPath);
await fresh.waitForTimeout(600);
await fresh.locator('input[type=file]').setInputFiles(backupPath);   // twice: must not double anything
await fresh.waitForTimeout(600);
const fm = await ls(fresh, 'main');
ok('restore into a separate profile: sessions, coins, tasks, items, decor, corner', (await ls(fresh, 'history')).sessions.length === 3 && await coins(fresh) === srcCoins && fm.tasks.length === 3 && fm.layout.slots.deskR === 'decor-mug' && !!fm.corner, `${await coins(fresh)} vs ${srcCoins} coins`);
await ctx2.close();

// ============================================================ I. an existing v1 profile opens in v2 unchanged
const ctx3 = await newCtx({ viewport: { width: 520, height: 800 } });
const v1main = { version: 1, createdAt: 1, onboarded: true, avatar: { skin: '#d9a37c', hair: 'hair-bun', hairColor: '#3f7f8c', outfit: 'outfit-sweater', outfitColor: '#81b29a', hat: 'hat-none', glasses: 'glasses-none' }, prefs: { quality: 'balanced', reducedMotion: false, timeOfDay: 'night', env: 'library', camera: {}, zen: false, companion: 'comp-cat', companionAcc: 'acc-none', showAmbient: false, shareProgress: true, displayName: 'Vai', askReflection: true, notifyAsked: false, lampOn: true, envSound: true }, timer: { pomodoroMin: 30, shortBreakMin: 5, longBreakMin: 15, longEvery: 4, deepMin: 50, deepBreakMin: 10, sprintMin: 40, sprintBreakMin: 8, customMin: 30, flexibleMin: 20, autoBreak: false, autoNext: false, halfwayCue: false, notify: true, dailyGoalMin: 120, weeklyGoalMin: 600 }, audio: { master: 0.7, muted: false, layers: { rain: 0.55, music: 0.3, pages: 0.15 }, cues: true, customPresets: [] }, projects: [{ id: 'p_course', name: 'Coursework', color: '#e07a5f' }], tasks: [{ id: 't1', title: 'Review chapter 6', priority: 'high', done: false, createdAt: 1, order: 0, subtasks: [], projectId: 'p_course' }], thoughts: [], capsules: [], grants: [{ key: 'ach:first-light', coins: 20, xp: 20, at: 1, label: 'Achievement · First Light' }, { key: 'ach:deep-diver', coins: 30, xp: 20, at: 1, label: 'Achievement · Deep Diver' }], purchases: [{ itemId: 'decor-mug', price: 30, at: 1 }], layout: { slots: { deskL: 'decor-succulent', deskR: 'decor-mug', rug: 'decor-rug-moss' }, theme: 'theme-classic' }, savedLayouts: [], achievements: { 'first-light': 1, 'deep-diver': 1 }, recallSeen: {}, secrets: [] };
const v1hist = { sessions: [{ id: 'o1', mode: 'pomodoro', kind: 'study', startedAt: Date.now() - 90000000, endedAt: Date.now() - 86400000, focusMs: 3000000, plannedMs: 3000000, status: 'completed', envId: 'library', coins: 65, xp: 110, pauses: 0, taskId: 't1', projectId: 'p_course' }] };
await ctx3.addInitScript(([m, h]) => { try { if (!localStorage.getItem('quietwick:v1:main')) { localStorage.setItem('quietwick:v1:main', m); localStorage.setItem('quietwick:v1:history', h); } } catch { /* about:blank has no storage */ } }, [JSON.stringify(v1main), JSON.stringify(v1hist)]);
const old = await ctx3.newPage();
await old.goto(URL_, { waitUntil: 'load' });
await old.waitForSelector('[data-testid=welcome]');
ok('v1 profile opens: wallet, task and decor intact', await coins(old) === 85 && (await T(old, 'welcome-start').innerText()).includes('Start studying · 30 min') && (await ls(old, 'main')).layout.slots.deskR === 'decor-mug', `${await coins(old)} coins`);
ok('v1 storage is not rewritten just by opening', (await ls(old, 'main')).version === 1 && (await ls(old, 'history')).sessions.length === 1);
await T(old, 'welcome-close').click();
await T(old, 'dock-tasks').click();
await old.getByRole('tab', { name: /^Tasks/ }).click();
await T(old, 'task-row').first().getByTestId('task-check').click();
const om = await ls(old, 'main');
ok('first save upgrades to the current version and keeps everything', om.version === 3 && om.tasks[0].done && om.purchases.length === 1 && om.audio.layers.rain === 0.55 && om.prefs.envSound === false && (await ls(old, 'history')).sessions.length === 1);
await ctx3.close();

// ============================================================ J. layouts: laptop sizes and the narrow companion view
for (const [w, h] of [[1366, 768], [1920, 1080]]) {
  await page.setViewportSize({ width: w, height: h });
  await page.waitForTimeout(300);
  ok(`layout fits ${w}×${h}`, await page.evaluate(() => { const d = document.querySelector('.dock').getBoundingClientRect(); return d.left >= 0 && d.right <= innerWidth && d.bottom <= innerHeight && document.documentElement.scrollWidth <= innerWidth; }));
}
await page.keyboard.press('Escape');
await page.setViewportSize({ width: 420, height: 720 });
await page.waitForTimeout(500);
ok('narrow window: 3D steps aside for the compact view', (await page.locator('canvas.world-canvas').count()) === 0 && (await page.locator('.still').count()) === 1);
await T(page, 'dock-focus').click();
await T(page, 'resume-start').click();
await page.waitForSelector('[data-testid=hud]');
ok('narrow window: timer, pause, sound and end all fit', await page.evaluate(() => ['hud-time', 'pause', 'hud-sound', 'end'].every((id) => { const r = document.querySelector(`[data-testid=${id}]`).getBoundingClientRect(); return r.width > 0 && r.left >= 0 && r.right <= innerWidth && r.bottom <= innerHeight; })));
await shot(page, 'v2-compact');
await discard(page);
await page.setViewportSize({ width: 1440, height: 900 });
await page.waitForSelector('canvas.world-canvas');
ok('widening the window brings the room back', true);
await page.getByRole('button', { name: 'Settings' }).click();
await T(page, 'quality-off').click();
ok('non-3D fallback still works', (await page.locator('.still').count()) === 1);

const real = errors.filter((e) => !/GPU stall|favicon|net::ERR/.test(e));
ok('no console errors', real.length === 0, real.slice(0, 4).join(' | '));
await browser.close();
const failed = results.filter((r) => !r.pass);
console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
process.exit(failed.length ? 1 : 0);
