// End-to-end smoke test of the core loop in real Chrome. Usage: URL=... node e2e/run.mjs
import { chromium } from 'playwright-core';
const URL_ = process.env.URL || 'http://localhost:4173/';
const results = [];
const ok = (name, cond, detail = '') => { results.push({ name, pass: !!cond, detail }); console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${detail ? '  — ' + detail : ''}`); };
const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--disable-background-networking', '--disable-component-update', '--disable-sync', '--no-first-run', '--autoplay-policy=no-user-gesture-required'] });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const page = await ctx.newPage();
const errors = [];
page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
const ls = (p, k) => p.evaluate((key) => JSON.parse(localStorage.getItem('quietwick:v1:' + key) || 'null'), k);
const coins = async (p = page) => Number(await p.getByTestId('coin-count').innerText());
/** Rewind the running session so that `leftMs` remain, without waiting in real time. */
const rewind = (p, leftMs) => p.evaluate((left) => {
  const a = JSON.parse(localStorage.getItem('quietwick:v1:active'));
  const s = a.session; const now = Date.now();
  const shift = (s.plannedMs - left) - (s.bankedMs + (s.status === 'running' ? now - s.segmentStart : 0));
  s.segmentStart -= shift; s.startedAt -= shift; s.lastBeat = now;
  localStorage.setItem('quietwick:v1:active', JSON.stringify(a));
}, leftMs);

await page.goto(URL_, { waitUntil: 'load' });
await page.waitForSelector('[data-testid=onboarding]');
ok('first run shows onboarding over a rendered world', await page.locator('canvas.world-canvas').count() === 1);
const px = await page.evaluate(() => { const c = document.querySelector('canvas.world-canvas'); const g = c.getContext('webgl2') || c.getContext('webgl'); return !!g && c.width > 300; });
ok('WebGL canvas is live', px);

await page.getByTestId('onboard-name').fill('Vai');
await page.getByTestId('onboard-task').fill('Read chapter 4');
await page.getByTestId('onboard-25').click();
await page.waitForSelector('[data-testid=hud]');
const t0 = await page.getByTestId('hud-time').innerText();
ok('session starts from onboarding', /^2[45]:\d\d$/.test(t0), t0);
ok('task created and linked', (await ls(page, 'main')).tasks[0]?.title === 'Read chapter 4' && (await ls(page, 'active')).session.taskId === (await ls(page, 'main')).tasks[0].id);
ok('tab title shows the timer', /Focus — Quietwick/.test(await page.title()), await page.title());

await page.getByTestId('pause').click();
await page.waitForTimeout(1300);
const p1 = await page.getByTestId('hud-time').innerText();
await page.waitForTimeout(1300);
ok('pause holds the clock', p1 === await page.getByTestId('hud-time').innerText(), p1);
await page.getByTestId('pause').click();

await page.keyboard.press('p');
await page.getByTestId('park-input').fill('Email the lab about Thursday');
await page.keyboard.press('Enter');
ok('thought parked without leaving the session', (await ls(page, 'main')).thoughts.length === 1);

await rewind(page, 20 * 60000);
await page.reload({ waitUntil: 'load' });
await page.waitForSelector('[data-testid=hud]');
const t1 = await page.getByTestId('hud-time').innerText();
ok('reload resumes the same session', /^(19|20):\d\d$/.test(t1), t1);

// Hidden tab: completion must not depend on rendering.
await rewind(page, 4000);
const page2 = await ctx.newPage();           // page 1 goes to the background
await page2.goto(URL_, { waitUntil: 'load' });
await page2.waitForSelector('[data-testid=summary]', { timeout: 20000 });
const hist = (await ls(page2, 'history')).sessions;
ok('session completes while its tab is in the background', hist.length === 1 && hist[0].status === 'completed', `${hist.length} record(s)`);
ok('credited exactly the planned 25 minutes', hist[0].focusMs === 25 * 60000, hist[0].focusMs / 60000 + ' min');
ok('reward is 30 coins for 25 minutes', hist[0].coins === 30);
await page.bringToFront();
await page.waitForSelector('[data-testid=summary]');
ok('summary shows the same reward', (await page.getByTestId('summary-coins').innerText()).includes('+30'));
const c1 = await coins();
ok('wallet includes session + first-session grants', c1 >= 50, c1 + ' coins');
ok('two tabs agree on the balance (no double award)', c1 === await coins(page2), `${c1} vs ${await coins(page2)}`);
ok('first achievement unlocked once', (await ls(page, 'main')).grants.filter((g) => g.key === 'ach:first-light').length === 1);
await page2.close();
await page.screenshot({ path: 'e2e/shots/summary.png' });

await page.getByTestId('summary-close').click();
await page.reload({ waitUntil: 'load' });
await page.waitForSelector('[data-testid=dock-focus]');
ok('progress persists across reload', await coins() === c1);

// Planner
await page.getByTestId('dock-tasks').click();
await page.getByRole('tab', { name: /Tasks/ }).click();
await page.getByTestId('task-input').fill('Write lab report');
await page.getByTestId('task-add').click();
ok('task added', (await page.getByTestId('task-row').count()) === 2);
await page.getByTestId('task-row').first().getByTestId('task-check').click();
ok('task completed', (await ls(page, 'main')).tasks.find((t) => t.title === 'Write lab report').done === true);
await page.getByRole('tab', { name: /Parked/ }).click();
await page.getByRole('button', { name: 'Make task' }).click();
ok('parked thought becomes a task', (await ls(page, 'main')).tasks.some((t) => t.title.startsWith('Email the lab')) && (await ls(page, 'main')).thoughts.length === 0);
await page.screenshot({ path: 'e2e/shots/planner.png' });

// Progress
await page.getByTestId('dock-progress').click();
ok('stats reflect the real session', (await page.locator('.stat').first().innerText()).includes('25m'));
await page.getByRole('tab', { name: 'History' }).click();
ok('history lists the session', (await page.locator('.history li').count()) === 1);
await page.screenshot({ path: 'e2e/shots/progress.png' });

// Shop + decorate
const before = await coins();
await page.getByTestId('dock-sanctuary').click();
await page.getByTestId('buy-decor-mug').click();
ok('purchase deducts the price', await coins() === before - 30, `${before} → ${await coins()}`);
ok('expensive item cannot be bought', await page.getByTestId('buy-decor-monstera').isDisabled() || (await coins()) >= 90);
await page.getByRole('tab', { name: 'Decorate' }).click();
await page.getByTestId('place-decor-mug').click();
ok('decoration placed in the room', (await ls(page, 'main')).layout.slots.deskR === 'decor-mug');
await page.getByRole('tab', { name: 'Wardrobe' }).click();
await page.getByRole('radio', { name: /Hair colour #3f7f8c/ }).click();
ok('avatar customised', (await ls(page, 'main')).avatar.hairColor === '#3f7f8c');
await page.screenshot({ path: 'e2e/shots/sanctuary.png' });

// Audio prefs
await page.getByTestId('dock-audio').click();
await page.getByTestId('mute').click();
await page.reload({ waitUntil: 'load' });
await page.waitForSelector('[data-testid=dock-focus]');
ok('mute survives a reload', (await ls(page, 'main')).audio.muted === true && (await page.getByTestId('top-mute').getAttribute('aria-pressed')) === 'true');
ok('purchase and decoration survive a reload', (await ls(page, 'main')).layout.slots.deskR === 'decor-mug' && await coins() === before - 30);

// Custom duration validation + end early + gap review
await page.getByTestId('dock-focus').click();
await page.getByTestId('mode-custom').click();
await page.getByTestId('minutes').fill('9999');
ok('invalid duration is rejected', await page.getByTestId('start-session').isDisabled());
await page.getByTestId('minutes').fill('40');
await page.getByTestId('start-session').click();
await page.waitForSelector('[data-testid=hud]');
await page.evaluate(() => { const a = JSON.parse(localStorage.getItem('quietwick:v1:active')); const s = a.session; s.segmentStart -= 50 * 60000; s.startedAt -= 50 * 60000; s.lastBeat = Date.now() - 44 * 60000; localStorage.setItem('quietwick:v1:active', JSON.stringify(a)); });
await page.waitForSelector('[data-testid=review]', { timeout: 8000 });
ok('long unobserved gap asks instead of assuming', true);
await page.getByTestId('gap-none').click();
await page.waitForSelector('[data-testid=hud]');
await page.getByTestId('end').click();
await page.getByTestId('end-confirm').click();
await page.waitForSelector('[data-testid=summary]');
const h2 = (await ls(page, 'history')).sessions;
ok('trimmed session keeps only observed time', h2.length === 2 && Math.round(h2[1].focusMs / 60000) === 6 && h2[1].status === 'ended-early', `${(h2[1].focusMs / 60000).toFixed(1)} min`);
await page.getByTestId('start-break').click();
await page.waitForSelector('[data-testid=skip-break]');
ok('break starts from the summary', (await ls(page, 'active')).session.phase === 'break');
await page.getByTestId('skip-break').click();

// Sky + 3D fallback
await page.getByTestId('dock-sky').click();
ok('sky shows one star per session', (await page.locator('.sky-head h2').innerText()).startsWith('2 stars'));
await page.screenshot({ path: 'e2e/shots/sky.png' });
await page.getByTestId('sky-close').click();
await page.getByRole('button', { name: 'Settings' }).click();
await page.getByTestId('quality-off').click();
ok('non-3D fallback renders', (await page.locator('.still').count()) === 1 && (await page.locator('canvas.world-canvas').count()) === 0);
await page.keyboard.press('Escape');
await page.getByTestId('dock-focus').click();
await page.getByTestId('mode-pomodoro').click();
await page.getByTestId('start-session').click();
ok('timer works without 3D', await page.getByTestId('hud').isVisible());
await page.getByTestId('end').click();
await page.getByRole('button', { name: 'Discard' }).click();
ok('discard leaves no record', (await ls(page, 'history')).sessions.length === 2);

// Laptop sizes
for (const [w, h] of [[1366, 768], [1920, 1080]]) {
  await page.setViewportSize({ width: w, height: h });
  await page.waitForTimeout(300);
  const fits = await page.evaluate(() => { const d = document.querySelector('.dock').getBoundingClientRect(); return d.left >= 0 && d.right <= innerWidth && d.bottom <= innerHeight && document.documentElement.scrollWidth <= innerWidth; });
  ok(`layout fits ${w}×${h}`, fits);
}
const real = errors.filter((e) => !/GPU stall|favicon|net::ERR/.test(e));
ok('no console errors', real.length === 0, real.slice(0, 4).join(' | '));
await browser.close();
const failed = results.filter((r) => !r.pass);
console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
process.exit(failed.length ? 1 : 0);
