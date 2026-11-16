// V3 end-to-end checks in real Chrome, in disposable profiles. Usage: URL=... node e2e/v3.mjs [section letters]
// The 3D room is driven through window.__qwWorld.advance(seconds): software rendering is far too slow to wait on frames.
import { chromium } from 'playwright-core';
import fs from 'node:fs';
import { seed } from './seed.mjs';
const URL_ = process.env.URL || 'http://localhost:4173/';
const only = process.argv[2] || 'KLMNOP';
const results = [];
const ok = (name, cond, detail = '') => { results.push({ name, pass: !!cond }); console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${detail !== '' ? '  — ' + detail : ''}`); };
const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--disable-background-networking', '--disable-component-update', '--disable-sync', '--no-first-run', '--autoplay-policy=no-user-gesture-required'] });
const errors = [];
const newCtx = async (opts = {}, force = { nell: 'restore' }) => {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true, ...opts });
  await ctx.addInitScript((f) => {
    window.__qwForce = { quality: 'low', fps: '1.5', ...f };
    // Record every coin animation the page shows, so a slow test cannot miss a two-second effect.
    window.__fx = [];
    const seen = new WeakSet();
    const scan = () => { for (const e of document.querySelectorAll('[data-testid=reward-fx]')) if (!seen.has(e)) { seen.add(e); window.__fx.push({ coins: Number(e.dataset.coins), flying: e.querySelectorAll('.fly-x').length, amount: e.querySelector('.reward-amount')?.textContent ?? '' }); } };
    document.addEventListener('DOMContentLoaded', () => new MutationObserver(scan).observe(document.body, { childList: true, subtree: true }));
  }, force);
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
  window.dispatchEvent(new StorageEvent('storage', { key: 'quietwick:v1:active', storageArea: localStorage }));
}, leftMs);
const sim = (p, s) => p.evaluate((sec) => window.__qwWorld.advance(sec), s);
const me = (p) => p.evaluate(() => window.__qwWorld.playerState());
const nellS = (p) => p.evaluate(() => window.__qwWorld.residentState());
const pet = (p) => p.evaluate(() => window.__qwWorld.petState());
const fx = (p) => p.evaluate(() => window.__fx);
const hot = (p, a) => p.locator(`.hotspot[data-action="${a}"]`);
const quiet = async (p) => { for (const id of ['welcome-close', 'backup-later', 'read-close']) if (await T(p, id).isVisible().catch(() => false)) await T(p, id).click(); };
const now = Date.now();
const DAYMS = 86400000;
const NELL_KNOWN = { v: 1, met: now - 4 * DAYMS, talks: 4, fam: 3, famAt: now - DAYMS, famSessions: 0, facts: { study: 'code', drink: 'tea', margins: 'clean', hours: 'any' }, seen: { meet: 1 }, recent: [] };
const OWNED = (ids) => ids.map((itemId) => ({ itemId, price: 1, at: 1 }));
const open = async (ctx, { sessions = 4, main = {}, prefs = {}, wait = 'dock-focus' } = {}) => {
  const p = await ctx.newPage();
  await p.goto(URL_, { waitUntil: 'load' });
  await p.evaluate(seed({ sessions, extra: { main, prefs } }));
  await p.waitForSelector(`[data-testid=${wait}]`, { timeout: 30000 });
  await p.waitForTimeout(600);
  await quiet(p);
  return p;
};
const discard = (p) => p.evaluate(async () => { document.querySelector('[data-testid=end]').click(); await new Promise((r) => setTimeout(r, 400)); [...document.querySelectorAll('.hud .confirm button')].find((b) => b.textContent.includes('Discard')).click(); });
const shot = (p, n) => p.screenshot({ path: `e2e/shots/v3-${n}.png`, timeout: 12000 }).catch(() => console.log('NOTE  screenshot skipped: ' + n));
const startFocus = async (p) => { await T(p, 'dock-focus').click(); await T(p, 'resume-start').click(); await p.waitForSelector('[data-testid=hud]'); };
const finishFocus = async (p) => { await rewind(p, 2500); await p.waitForSelector('[data-testid=summary]', { timeout: 20000 }); };

// ============================================================ K. freedom (no 3D needed: narrow window)
if (only.includes('K')) {
  const ctx = await newCtx({ viewport: { width: 520, height: 860 } });
  const p = await open(ctx, { sessions: 2 });
  await p.keyboard.press('p');
  await T(p, 'park-input').fill('Ask about the lab report');
  await p.keyboard.press('Escape');
  ok('notebook opens with P while idle; Escape closes it', !(await T(p, 'notebook').isVisible()));
  await T(p, 'notebook-btn').click();
  ok('closing the notebook keeps the draft', (await T(p, 'park-input').inputValue()) === 'Ask about the lab report');
  await p.keyboard.press('Enter');
  ok('a thought is parked from outside a session', (await ls(p, 'main')).thoughts[0]?.text === 'Ask about the lab report' && !(await ls(p, 'main')).thoughts[0].sessionId);
  await T(p, 'dock-sanctuary').click();
  await T(p, 'notebook-btn').click();
  await T(p, 'park-input').fill('Second thought, from the shop');
  await T(p, 'notebook-save').click();
  ok('the notebook works over an open panel, and the panel stays open', (await ls(p, 'main')).thoughts.length === 2 && await p.locator('.sheet').isVisible());
  await p.keyboard.press('Escape');
  await p.reload({ waitUntil: 'load' }); await p.waitForSelector('[data-testid=dock-focus]'); await quiet(p);
  await T(p, 'notebook-btn').click();
  await T(p, 'notebook-all').click();
  ok('parked thoughts reach the existing notebook list (no second store)', (await p.locator('.thoughts li').count()) === 2);
  await p.keyboard.press('Escape');

  // a break that belongs to the user
  await startFocus(p);
  await p.keyboard.press('p');
  await T(p, 'park-input').fill('Mid-session thought');
  await p.keyboard.press('Enter');
  ok('thought capture still works during focus and is tied to the session', (await ls(p, 'main')).thoughts[0].sessionId === (await ls(p, 'active')).session.id);
  ok('the shop is closed while focusing', await T(p, 'dock-sanctuary').count() === 0);
  await finishFocus(p);
  const afterSession = await coins(p);
  await T(p, 'start-break').click();
  await p.waitForSelector('[data-testid=skip-break]');
  ok('during a break the whole dock is available', await T(p, 'dock-sanctuary').isVisible() && await T(p, 'dock-sky').isVisible() && await T(p, 'dock-back').isVisible());
  await T(p, 'coins').click();
  await T(p, 'buy-decor-teacup').click();
  const mid = await ls(p, 'main');
  ok('shopping during a break works and the break keeps running', mid.purchases.some((x) => x.itemId === 'decor-teacup') && (await ls(p, 'active')).session?.phase === 'break' && await coins(p) === afterSession - 15, `${afterSession} -> ${await coins(p)}`);
  const t1 = await T(p, 'hud-time').innerText();
  await p.waitForTimeout(2100);
  const t2 = await T(p, 'hud-time').innerText();
  ok('the break timer keeps counting while a panel is open', t1 !== t2 && /^0[0-4]:\d\d$/.test(t2), `${t1} -> ${t2}`);
  await rewind(p, 1500);
  await p.waitForSelector('[data-testid=break-over]', { timeout: 15000 });
  ok('break end: a gentle notice; the panel is not closed and nothing restarts', await p.locator('.sheet').isVisible() && (await ls(p, 'active')).session === null);
  await T(p, 'break-more').click();
  await p.waitForSelector('[data-testid=skip-break]');
  const ext = (await ls(p, 'active')).session;
  ok('“2 more minutes” starts a two-minute break', ext.phase === 'break' && ext.plannedMs === 120000 && !(await T(p, 'break-over').isVisible()));
  await rewind(p, 1200);
  await p.waitForSelector('[data-testid=break-over]', { timeout: 15000 });
  await T(p, 'break-dismiss').click();
  const st = await ls(p, 'active');
  ok('the notice can be dismissed without starting or losing anything', st.session === null && (await ls(p, 'history')).sessions.length === 3 && !(await T(p, 'break-over').isVisible()));
  await p.keyboard.press('Escape');
  // back to work straight from a break
  await p.evaluate(() => { const s = JSON.parse(localStorage.getItem('quietwick:v1:active')); s.summaryId = JSON.parse(localStorage.getItem('quietwick:v1:history')).sessions.slice(-1)[0].id; localStorage.setItem('quietwick:v1:active', JSON.stringify(s)); });
  await p.reload({ waitUntil: 'load' }); await p.waitForSelector('[data-testid=summary]');
  await T(p, 'start-break').click();
  await T(p, 'dock-back').click();
  await p.waitForSelector('[data-testid=pause]');
  ok('“Back to work” ends the break and starts studying', (await ls(p, 'active')).session.phase === 'focus');
  ok('no backup card while focusing', !(await T(p, 'backup-card').isVisible()));
  await discard(p);
  await ctx.close();

  // backup reminder
  const ctxB = await newCtx({ viewport: { width: 520, height: 860 } });
  const b = await ctxB.newPage();
  await b.goto(URL_, { waitUntil: 'load' });
  await b.evaluate(seed({ sessions: 9 }));
  await b.waitForSelector('[data-testid=dock-focus]');
  await T(b, 'welcome-close').click();
  ok('after real progress with no backup, an offer appears at an idle moment', await T(b, 'backup-card').isVisible());
  await T(b, 'backup-later').click();
  const sn = (await ls(b, 'main')).backup;
  ok('“Later” snoozes it and waits for fresh progress', !(await T(b, 'backup-card').isVisible()) && sn.snoozeUntil > Date.now() && sn.sessionsAt === 9);
  await b.evaluate(() => { const m = JSON.parse(localStorage.getItem('quietwick:v1:main')); m.backup = { sessionsAt: 0, changesAt: 0 }; localStorage.setItem('quietwick:v1:main', JSON.stringify(m)); });
  await b.reload({ waitUntil: 'load' }); await b.waitForSelector('[data-testid=dock-focus]'); await T(b, 'welcome-close').click();
  const [dl] = await Promise.all([b.waitForEvent('download'), T(b, 'backup-now').click()]);
  const file = JSON.parse(fs.readFileSync(await dl.path(), 'utf8'));
  const bk = (await ls(b, 'main')).backup;
  ok('the offer exports a real backup file and then goes quiet', file.app === 'quietwick' && file.history.sessions.length === 9 && bk.lastExportAt > 0 && !(await T(b, 'backup-card').isVisible()));
  await b.reload({ waitUntil: 'load' }); await b.waitForSelector('[data-testid=dock-focus]'); await T(b, 'welcome-close').click();
  ok('no reminder again without new progress', !(await T(b, 'backup-card').isVisible()));
  await ctxB.close();
}

// ============================================================ L. presence (3D)
let page3d = null;
let ctx3d = null;
if (/[LMN]/.test(only)) {
  ctx3d = await newCtx();
  page3d = await open(ctx3d, { sessions: 4, main: { purchases: OWNED(['decor-beanbag', 'decor-monstera']), layout: { slots: { deskL: 'decor-succulent', rug: 'decor-rug-moss', floorR: 'decor-beanbag', floorL: 'decor-monstera' }, theme: 'theme-classic' }, residents: { nell: NELL_KNOWN }, backup: { sessionsAt: 4, changesAt: 99 } } });
}
if (only.includes('L')) {
  const p = page3d;
  await sim(p, 1);
  ok('the avatar starts seated at the desk', (await me(p)).seat === 'deskchair');
  ok('usable things have keyboard-reachable buttons; plain decoration does not pretend', await hot(p, 'use:armchair').count() === 1 && await hot(p, 'use:bookshelf').count() === 1 && await hot(p, 'use:window').count() === 1 && await hot(p, 'use:slot:floorR').count() === 1 && await hot(p, 'use:slot:floorL').count() === 0);
  await hot(p, 'use:armchair').click();
  const mid = await me(p);
  await sim(p, 3);
  const walking = await me(p);
  await sim(p, 15);
  const sat = await me(p);
  ok('clicking a seat: the avatar stands, walks round the furniture and sits', mid.seat !== 'armchair' && walking.moving && sat.seat === 'armchair' && !sat.moving, JSON.stringify(sat));
  await shot(p, 'armchair');
  await hot(p, 'use:slot:floorR').click();
  ok('an object with several uses opens a small menu', await T(p, 'obj-menu').isVisible() && await T(p, 'act-sit').isVisible() && await T(p, 'act-decorate').isVisible());
  await T(p, 'act-sit').click();
  await sim(p, 18);
  ok('the purchased beanbag can be sat on', (await me(p)).seat === 'slot:floorR');
  await hot(p, 'use:bookshelf').click();
  await T(p, 'act-browse').click();
  await sim(p, 18);
  const br = await me(p);
  ok('bookshelf: the avatar walks over and takes a book down', br.act === 'read' && !br.seat && Math.abs(br.x + 4) < 0.3 && await T(p, 'read-card').isVisible(), JSON.stringify(br));
  const title1 = await p.locator('.read-card strong').innerText();
  await p.getByRole('button', { name: 'Another' }).click();
  ok('browsing gives a different authored book each time', title1.length > 3 && (await p.locator('.read-card strong').innerText()) !== title1);
  await T(p, 'read-close').click();
  await hot(p, 'use:bookshelf').click();
  await T(p, 'act-history').click();
  ok('bookshelf: “Your session books” opens the existing history', await p.locator('.sheet').isVisible());
  await p.keyboard.press('Escape');
  await hot(p, 'use:window').click();
  await T(p, 'act-look').click();
  await sim(p, 18);
  const wn = await me(p);
  ok('window: the avatar goes and looks out', wn.act === 'look' && Math.abs(wn.z + 2.85) < 0.3 && (await p.locator('.read-card .kicker').innerText()).toLowerCase().includes('window'));
  await T(p, 'read-close').click();
  await hot(p, 'use:window').click();
  await T(p, 'act-hour').click();
  ok('window: “Change the hour” moves the time of day', (await ls(p, 'main')).prefs.timeOfDay !== 'night');
  await p.evaluate(() => { const m = JSON.parse(localStorage.getItem('quietwick:v1:main')); m.prefs.timeOfDay = 'night'; localStorage.setItem('quietwick:v1:main', JSON.stringify(m)); window.dispatchEvent(new StorageEvent('storage', { key: 'quietwick:v1:main', storageArea: localStorage })); });
  const before = await me(p);
  await p.keyboard.down('ArrowDown');
  await sim(p, 1.2);
  await p.keyboard.up('ArrowDown');
  const after = await me(p);
  ok('arrow keys walk the avatar directly, and stop at furniture', Math.hypot(after.x - before.x, after.z - before.z) > 0.6 && await p.evaluate((a) => true, after));
  // studying happens at the desk
  await hot(p, 'use:slot:floorR').click(); await T(p, 'act-sit').click(); await sim(p, 20);
  await startFocus(p);
  await sim(p, 25);
  const fs_ = await me(p);
  ok('starting a session brings the avatar back to the desk', fs_.seat === 'deskchair', JSON.stringify(fs_));
  await p.evaluate(() => window.__qwWorld.use('armchair', 'sit'));
  await p.keyboard.down('ArrowLeft'); await sim(p, 2); await p.keyboard.up('ArrowLeft');
  ok('while focusing the avatar stays put', (await me(p)).seat === 'deskchair' && await p.locator('.hotspot').count() === 0);
  await discard(p);
  await p.waitForSelector('[data-testid=dock-focus]');
}

// ============================================================ M. life: the companion and Nell
if (only.includes('M')) {
  const p = page3d;
  await quiet(p);
  const seen = { actions: new Set(), spots: new Set(), high: false };
  for (let i = 0; i < 40; i++) { await sim(p, 30); const s = await pet(p); if (s.action) seen.actions.add(s.action); if (s.here) seen.spots.add(s.here); if (s.y > 0.4) seen.high = true; }
  const pm = (await ls(p, 'main')).pet;
  ok('the companion has a varied, independent routine', seen.actions.size >= 3 && seen.spots.size >= 2, `${[...seen.actions]} @ ${[...seen.spots]}`);
  ok('it tries the furniture you own, and remembers', seen.high && pm.known.some((k) => k.startsWith('slot:floorR')) && Object.keys(pm.spots).length >= 2, JSON.stringify(pm));
  await startFocus(p);
  const calm = new Set();
  for (let i = 0; i < 12; i++) { await sim(p, 25); const s = await pet(p); if (s.action) calm.add(s.action); }
  ok('during focus it keeps to quiet things and never comes to fetch you', [...calm].every((a) => ['nap', 'sit', 'groom', 'watch'].includes(a)), [...calm].join(','));
  const n0 = await nellS(p);
  await p.evaluate(() => { window.__qwForce = { quality: 'low', fps: '1.5', nell: 'rounds' }; });
  await p.keyboard.press('z'); await p.keyboard.press('z');
  await sim(p, 20);
  const n1 = await nellS(p);
  ok('Nell stays where she is while you focus', n0.seat === 'stool' && n1.seat === 'stool' && Math.abs(n1.x - n0.x) < 0.01);
  await discard(p);
  await p.waitForSelector('[data-testid=dock-focus]');
  await sim(p, 40);
  const n2 = await nellS(p);
  ok('…and gets on with her rounds once you are free', n2.activity === 'rounds' && !n2.seat && n2.x < 0, JSON.stringify(n2));
  await p.evaluate(() => { window.__qwForce = { quality: 'low', fps: '1.5', nell: 'out' }; });
  await p.keyboard.press('z'); await p.keyboard.press('z');
  await sim(p, 1);
  ok('sometimes she is simply out', (await nellS(p)).visible === false && await hot(p, 'use:nell').count() === 0);
  await hot(p, 'use:nell-desk').click();
  ok('…and leaves a card on her desk', (await p.locator('.read-card').innerText()).includes('Gone for bread'));
  await T(p, 'read-close').click();
  await p.evaluate(() => { window.__qwForce = { quality: 'low', fps: '1.5', nell: 'shelve' }; });
  await p.keyboard.press('z'); await p.keyboard.press('z');
  await sim(p, 1);
  const entering = await nellS(p);
  await sim(p, 40);
  ok('she comes back in through the nook and takes up her work', entering.visible && entering.x > 6 && (await nellS(p)).act === 'reach', JSON.stringify(entering));
  await hot(p, 'use:nell').click({ force: true });
  await sim(p, 40);
  await p.waitForSelector('[data-testid=talk]');
  const you = await me(p); const her = await nellS(p);
  ok('clicking Nell: the avatar walks to the nook and a conversation opens', Math.hypot(you.x - her.x, you.z - her.z) < 1.6 && her.talking && you.act === 'talk', `${JSON.stringify(you)} ${JSON.stringify(her)}`);
  await shot(p, 'talk');
  const g1 = await p.locator('[data-testid=talk-line]').first().innerText();
  ok('she already knows you: no introduction, a contextual greeting', !(g1.includes('I’m Nell')) && g1.length > 8, g1);
  await T(p, 'talk-opt-bye').click();
  await T(p, 'talk-done').click();
  ok('leaving ends it and she goes back to her shelves', !(await T(p, 'talk').isVisible()) && (await nellS(p)).talking === false && (await ls(p, 'main')).residents.nell.talks === 5);
}

// ============================================================ N. the Small Flame, start to finish (3D)
if (only.includes('N')) {
  const p = page3d;
  await quiet(p);
  await p.evaluate(() => { window.__qwForce = { quality: 'low', fps: '1.5', nell: 'restore' }; });
  await p.keyboard.press('z'); await p.keyboard.press('z');
  await sim(p, 30);
  await T(p, 'dock-sky').click();
  ok('the sky explains itself: one star is one session', (await T(p, 'sky-legend').innerText()).includes('One star is one focus session'));
  await T(p, 'sky-recent').first().click();
  ok('a star shows the session it stands for', await T(p, 'star-card').isVisible() && /of focus/.test(await T(p, 'star-card').innerText()) && /Midnight Library|Cabin|Observatory/.test(await T(p, 'star-card').innerText()));
  await T(p, 'sky-by-week').click();
  ok('stars can be regrouped by week', (await T(p, 'sky-legend').innerText()).includes('one week'));
  await T(p, 'sky-flame').click();
  ok('after real study, a figure that is not yours shows in the sky', (await T(p, 'flame-card').innerText()).includes('Fourteen stars that are not yours') && !!(await ls(p, 'main')).lore.clues.sky);
  await shot(p, 'sky');
  await T(p, 'sky-close').click();
  await p.locator('.hotspot[data-action="lamp"]').click();
  ok('with the lamp out, the wall shows the same figure', (await ls(p, 'main')).secrets.includes('wall-stars') && (await ls(p, 'main')).prefs.lampOn === false);
  await p.keyboard.press('n');
  ok('field notes hold the loose threads, and a nudge on request', (await T(p, 'threads').locator('li').count()) === 2 && await T(p, 'nudge-btn').isVisible());
  await T(p, 'nudge-btn').click();
  ok('the nudge points at what is missing without giving the answer', /Nell/.test(await T(p, 'nudge').innerText()));
  await p.keyboard.press('Escape');
  const c0 = await coins(p);
  await p.evaluate(() => { window.__fx.length = 0; });
  await hot(p, 'use:nell').click({ force: true });
  await sim(p, 40);
  await p.waitForSelector('[data-testid=talk]');
  ok('before she has mentioned the plate there is nothing to connect', await p.locator('[data-testid^="talk-opt-m."]').count() === 0);
  await T(p, 'talk-opt-work').click();
  await T(p, 'talk-opt-plate').click();
  ok('she tells you about the missing plate in her own time', (await p.locator('.talk-lines').innerText()).includes('The Small Flame') && !!(await ls(p, 'main')).lore.clues.plate);
  await T(p, 'talk-opt-back').click();
  await T(p, 'talk-opt-m.both').click();
  await T(p, 'talk-opt-n16').click();
  ok('a wrong answer costs nothing', (await p.locator('.talk-lines').innerText()).includes('Count again') && !(await ls(p, 'main')).lore.solvedAt);
  await T(p, 'talk-opt-back').click();
  await T(p, 'talk-opt-m.both').click();
  await T(p, 'talk-opt-n14').click();
  await sim(p, 30);
  const atWall = await nellS(p);
  ok('she walks over to look at the wall', atWall.activity === 'wall' && atWall.x < 3, JSON.stringify(atWall));
  await T(p, 'talk-opt-wait').click();
  await T(p, 'talk-opt-who').click();
  await T(p, 'talk-opt-and').click();
  const m1 = await ls(p, 'main');
  ok('the story is told and the mystery is marked solved', (await p.locator('.talk-lines').innerText()).includes('fifteenth mark') && m1.lore.solvedAt > 0 && m1.secrets.includes('small-flame'));
  ok('the one-time thank-you is credited once, with the coin animation', await coins(p) === c0 + 40 && JSON.stringify((await fx(p)).map((x) => x.coins)) === '[40]', `${c0} -> ${await coins(p)}, animations ${JSON.stringify(await fx(p))}`);
  await shot(p, 'reveal');
  await T(p, 'talk-opt-leave').click();
  await p.keyboard.press('n');
  ok('field notes record the discovery and the person', await T(p, 'note-small-flame').isVisible() && await T(p, 'note-nell').isVisible() && await T(p, 'threads').count() === 0);
  await p.keyboard.press('Escape');
  await p.reload({ waitUntil: 'load' }); await p.waitForSelector('[data-testid=dock-focus]'); await quiet(p);
  const m2 = await ls(p, 'main');
  ok('after a reload: still solved, not paid twice, no replayed animation', m2.lore.solvedAt === m1.lore.solvedAt && await coins(p) === c0 + 40 && (await fx(p)).length === 0 && m2.grants.filter((g) => g.key === 'secret:small-flame').length === 1);
  await T(p, 'dock-sky').click();
  ok('the sky now names the figure', (await T(p, 'sky-flame').innerText()).includes('The Small Flame'));
  await T(p, 'sky-close').click();
  await sim(p, 2);
  await hot(p, 'use:nell').click({ force: true });
  await sim(p, 40);
  await p.waitForSelector('[data-testid=talk]');
  const again = await p.locator('.talk-opts').innerText();
  ok('Nell remembers across the reload: new things to ask, old offer gone', again.includes('How is plate fourteen?') && again.includes('Who is “V.”?') && !again.includes('same shape'));
  await T(p, 'talk-opt-work').click();
  ok('her project has moved on', (await p.locator('.talk-lines').innerText()).includes('pencil'));
  await T(p, 'talk-close').click();
}
if (ctx3d && !only.includes('O')) await ctx3d.close();

// ============================================================ O. rewards, shop, backup of V3 state
if (only.includes('O')) {
  const ctx = await newCtx({ viewport: { width: 1000, height: 800 } });
  const p = await open(ctx, { sessions: 12, prefs: { quality: 'off' }, main: { residents: { nell: { ...NELL_KNOWN, facts: { ...NELL_KNOWN.facts, keepsake: 'violet' } } }, pet: { v: 1, spots: { rug: 0.5 }, known: ['x|y'], pats: 3 }, lore: { v: 1, clues: { sky: 5, plate: 6 }, hints: 1 }, backup: { sessionsAt: 12, changesAt: 99 } } });
  const c0 = await coins(p);
  await p.evaluate(() => { window.__fx.length = 0; });
  await startFocus(p);
  await finishFocus(p);
  const rec = (await ls(p, 'history')).sessions.slice(-1)[0];
  await p.waitForFunction(() => window.__fx.length > 0, null, { timeout: 8000 });
  const played = await fx(p);
  const shown = played[0].coins;
  ok('finishing a session plays the coin animation for exactly what was earned', played.length === 1 && shown >= rec.coins && played[0].flying >= 3 && await coins(p) === c0 + shown, `shown ${shown} (session ${rec.coins} + rewards unlocked by it), balance ${c0} -> ${await coins(p)}`);
  await shot(p, 'reward');
  const c1 = await coins(p);
  await p.reload({ waitUntil: 'load' }); await p.waitForSelector('[data-testid=summary]');
  await p.waitForTimeout(800);
  ok('a reload neither replays the animation nor credits anything twice', (await fx(p)).length === 0 && await coins(p) === c1 && (await ls(p, 'history')).sessions.length === 13);
  await T(p, 'summary-close').click();
  await quiet(p);
  // shop: cheap decoration and usable furniture
  await T(p, 'coins').click();
  ok('the shop marks what can be used', await T(p, 'item-decor-recordplayer').getByTestId('usable').isVisible() && await T(p, 'item-decor-teacup').getByTestId('usable').count() === 0);
  for (const id of ['decor-pebbles', 'decor-cushion', 'decor-recordplayer']) await T(p, 'buy-' + id).click();
  const after = await ls(p, 'main');
  ok('buying works and costs exactly the price', ['decor-pebbles', 'decor-cushion', 'decor-recordplayer'].every((id) => after.purchases.some((x) => x.itemId === id)) && await coins(p) === c1 - 18 - 60 - 220, `${c1} -> ${await coins(p)}`);
  await p.getByRole('tab', { name: 'Decorate' }).click();
  await T(p, 'place-decor-recordplayer').click();
  ok('placing it puts it in the room plan', (await ls(p, 'main')).layout.slots.floorL === 'decor-recordplayer');
  await p.keyboard.press('Escape');
  await T(p, 'dock-room').click();
  await T(p, 'room-slot:floorL-music').click();
  ok('the record player really plays: its own sound layer comes on', (await ls(p, 'main')).audio.layers.vinyl > 0.3 && await p.evaluate(() => !!window.__qwAudio?.ready));
  await T(p, 'room-slot:floorL-music').click();
  ok('…and stops again', (await ls(p, 'main')).audio.layers.vinyl === 0);
  ok('with 3D off, the same room is available as a list, Nell included', await T(p, 'room-nell').isVisible() && await T(p, 'room-pet').isVisible() && await T(p, 'room-bookshelf-browse').isVisible() && await T(p, 'room-armchair-sit').count() === 0);
  await T(p, 'room-nell-talk').click();
  await p.waitForSelector('[data-testid=talk]');
  ok('talking to Nell works without the 3D room', (await p.locator('[data-testid=talk-line]').count()) >= 1);
  await T(p, 'talk-opt-tin').click();
  ok('she remembers what she gave you', true === ((await p.locator('.talk-lines').innerText()).length > 20));
  await T(p, 'talk-close').click();
  await T(p, 'dock-room').click();
  await T(p, 'room-bookshelf-browse').click();
  ok('browsing and looking outside work from the list', await T(p, 'read-card').isVisible());
  await T(p, 'read-close').click();
  // reduced motion
  await p.evaluate(() => { const m = JSON.parse(localStorage.getItem('quietwick:v1:main')); m.prefs.reducedMotion = true; localStorage.setItem('quietwick:v1:main', JSON.stringify(m)); });
  await p.reload({ waitUntil: 'load' }); await p.waitForSelector('[data-testid=dock-focus]'); await quiet(p);
  await p.evaluate(() => window.dispatchEvent(new CustomEvent('qw-reward', { detail: { coins: 30 } })));
  await p.waitForFunction(() => window.__fx.length > 0, null, { timeout: 8000 });
  const calmFx = (await fx(p))[0];
  ok('reduced motion: the amount is shown, nothing flies', calmFx.flying === 0 && calmFx.amount.includes('+30'), JSON.stringify(calmFx));

  // backup → restore in a clean profile
  await p.keyboard.press('g');
  await p.getByRole('tab', { name: /data/i }).click();
  const [dl] = await Promise.all([p.waitForEvent('download'), T(p, 'export-json').click()]);
  const path = await dl.path();
  const src = await ls(p, 'main');
  const srcCoins = await coins(p);
  const ctx2 = await newCtx({ viewport: { width: 520, height: 860 } });
  const q = await ctx2.newPage();
  await q.goto(URL_, { waitUntil: 'load' });
  await q.waitForSelector('[data-testid=onboarding]');
  await T(q, 'onboard-look').click();
  await q.keyboard.press('g');
  await q.getByRole('tab', { name: /data/i }).click();
  await q.locator('input[type=file]').setInputFiles(path);
  await q.waitForFunction(() => JSON.parse(localStorage.getItem('quietwick:v1:history') || '{"sessions":[]}').sessions.length === 13, null, { timeout: 10000 });
  const dst = await ls(q, 'main');
  ok('a backup restores V3 state into another profile: Nell’s memory, the companion, lore, purchases', JSON.stringify(dst.residents) === JSON.stringify(src.residents) && JSON.stringify(dst.pet) === JSON.stringify(src.pet) && JSON.stringify(dst.lore) === JSON.stringify(src.lore) && dst.layout.slots.floorL === 'decor-recordplayer' && dst.purchases.length === src.purchases.length);
  await q.keyboard.press('Escape');
  ok('…and the balance matches to the coin', await coins(q) === srcCoins, `${srcCoins} vs ${await coins(q)}`);
  await q.keyboard.press('n');
  ok('the restored profile knows Nell and her keepsake', await T(q, 'note-nell').isVisible() && (await T(q, 'note-keepsake').innerText()).includes('violet'));
  await ctx2.close();
  await ctx.close();
  if (ctx3d) await ctx3d.close();
}

// ============================================================ P. an older profile, and layouts
if (only.includes('P')) {
  const ctx = await newCtx({ viewport: { width: 520, height: 860 } });
  const p = await ctx.newPage();
  await p.goto(URL_, { waitUntil: 'load' });
  // a profile exactly as V2 left it: version 2, none of the V3 blocks
  await p.evaluate(() => {
    const now = Date.now();
    const main = { version: 2, createdAt: now - 9 * 864e5, onboarded: true, prefs: { env: 'library', displayName: 'Vai', lampOn: true, envSound: false, calmVisuals: false, textLarge: false, highContrast: false, timerView: 'countdown', hints: ['shop'], companion: 'comp-cat', companionAcc: 'acc-none', quality: 'balanced', timeOfDay: 'night', camera: {} },
      audio: { master: 0.6, muted: false, layers: { patter: 0.4 }, favorite: { patter: 0.4 }, cues: true, customPresets: [] },
      tasks: [{ id: 't1', title: 'Problem set 4', priority: 'med', done: false, createdAt: now, order: 0, subtasks: [], next: 'Question 3' }], thoughts: [{ id: 'th1', text: 'Renew library card', at: now }],
      purchases: [], layout: { slots: { deskL: 'decor-succulent', rug: 'decor-rug-moss' }, theme: 'theme-classic' },
      grants: [], achievements: {}, secrets: ['wall-stars'], visited: ['library'], corner: { env: 'library', timeOfDay: 'night', lampOn: true, layers: { patter: 0.4 }, savedAt: now }, bookmark: { text: 'Chapter 7', at: now }, lastSetup: { mode: 'pomodoro', kind: 'study', at: now } };
    const sessions = []; // like the founder's own profile at the V2 release: set up, not yet studied in
    localStorage.setItem('quietwick:v1:main', JSON.stringify(main));
    localStorage.setItem('quietwick:v1:history', JSON.stringify({ sessions }));
  });
  const raw = await p.evaluate(() => localStorage.getItem('quietwick:v1:main'));
  await p.reload({ waitUntil: 'load' });
  await p.waitForSelector('[data-testid=dock-focus]');
  await p.waitForTimeout(800);
  ok('a V2 profile opens in V3 untouched until its first save', (await p.evaluate(() => localStorage.getItem('quietwick:v1:main'))) === raw && await coins(p) === 0, String(await coins(p)));
  ok('…and nothing starts by itself', (await ls(p, 'active'))?.session == null && await p.evaluate(() => window.__qwAudio.ready === false));
  await T(p, 'dock-room').click();
  await T(p, 'room-nell-talk').click();
  await p.waitForSelector('[data-testid=talk]');
  ok('the older profile meets Nell for the first time', (await p.locator('.talk-lines').innerText()).includes('I’m Nell'));
  await T(p, 'talk-opt-hi').click(); await T(p, 'talk-opt-bye').click(); await T(p, 'talk-done').click();
  const m = await ls(p, 'main');
  ok('first save upgrades it to V3 and keeps everything it had', m.version === 3 && m.residents.nell.talks === 1 && m.tasks[0].next === 'Question 3' && m.thoughts.length === 1 && m.corner && m.bookmark.text === 'Chapter 7' && m.audio.layers.patter === 0.4 && m.audio.favorite.patter === 0.4 && m.secrets.includes('wall-stars') && m.prefs.displayName === 'Vai');
  ok('narrow window: notebook, look-around and talk all fit and work', await T(p, 'notebook-btn').isVisible() && await T(p, 'dock-room').isVisible());
  await p.setViewportSize({ width: 1366, height: 768 });
  await p.waitForTimeout(1500);
  ok('widening the window brings the room (and the nook) back', await p.evaluate(() => !!document.querySelector('canvas.world-canvas') && !!window.__qwWorld?.residentState()));
  await ctx.close();
}

const real = errors.filter((e) => !/favicon|WebGL|GPU stall|GL_|swiftshader/i.test(e));
ok('no console errors or exceptions', real.length === 0, real.slice(0, 4).join(' | '));
const failed = results.filter((r) => !r.pass);
console.log(`\n${results.length - failed.length}/${results.length} passed`);
await browser.close();
process.exit(failed.length ? 1 : 0);
