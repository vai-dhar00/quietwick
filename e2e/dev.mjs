// Dev-only visual probe: node e2e/dev.mjs <name> <js> [<js> ...]   (each step: eval, wait, screenshot, print result)
import { chromium } from 'playwright-core';
import { seed } from './seed.mjs';
const [name = 'dev', ...steps] = process.argv.slice(2);
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--disable-background-networking', '--disable-component-update', '--disable-sync', '--no-first-run'] });
const page = await browser.newPage({ viewport: { width: +(process.env.W || 1440), height: +(process.env.H || 900) } });
const errors = [];
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
await page.goto(process.env.URL || 'http://localhost:4173/', { waitUntil: 'load' });
const extra = JSON.parse(process.env.SEED || '{}');
await page.evaluate(seed({ sessions: +(process.env.SESSIONS || 12), tod: process.env.TOD || 'night', env: process.env.ENV_ || 'library', extra: { main: { purchases: [{ itemId: 'decor-beanbag', price: 120, at: 1 }], layout: { slots: { deskL: 'decor-succulent', rug: 'decor-rug-moss', floorR: 'decor-beanbag' }, theme: 'theme-classic' }, ...(extra.main || {}) }, prefs: extra.prefs } }));
await page.waitForTimeout(2500);
await page.keyboard.press('Escape');
let i = 0;
for (const js of steps) {
  const [code, wait = '2500'] = js.split('@@');
  let out;
  try { out = await page.evaluate(code); } catch (e) { out = 'ERR ' + e.message; }
  await page.waitForTimeout(+wait);
  await page.screenshot({ path: `e2e/shots/${name}-${i++}.png`, timeout: 15000 }).catch(() => console.log('shot skipped'));
  console.log(`[${i - 1}]`, typeof out === 'string' ? out : JSON.stringify(out));
}
console.log(errors.slice(0, 10).join('\n') || 'no console errors');
await browser.close();
