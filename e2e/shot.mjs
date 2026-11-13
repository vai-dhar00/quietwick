// Quick visual check: node e2e/shot.mjs <name> [js-to-eval-before-shot]
import { chromium } from 'playwright-core';
const [name = 'shot', pre = '', w = '1440', h = '900'] = process.argv.slice(2);
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--disable-background-networking', '--disable-component-update', '--disable-sync', '--no-first-run', '--disable-features=OptimizationHints,MediaRouter'] });
const page = await browser.newPage({ viewport: { width: +w, height: +h } });
const errors = [];
page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') errors.push(m.type() + ': ' + m.text()); });
page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
await page.goto(process.env.URL || 'http://localhost:4173/', { waitUntil: 'load' });
await page.waitForTimeout(1500);
if (pre) { await page.evaluate(pre); await page.waitForTimeout(2500); }
await page.screenshot({ path: `e2e/shots/${name}.png` });
console.log(errors.slice(0, 15).join('\n') || 'no console errors');
await browser.close();
