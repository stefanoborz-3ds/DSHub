// Genera le icone PNG della PWA a partire da public/icons/icon.svg usando il Chromium di Playwright.
// Uso: npm run icons   (serve solo quando si cambia l'icona; i PNG sono versionati nel repository)
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const dir = join(dirname(fileURLToPath(import.meta.url)), '..', 'public', 'icons');
const svg = await readFile(join(dir, 'icon.svg'), 'utf8');
const dataUrl = `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`;

// Icona monocromatica per il "badge" Android (sagoma bianca su trasparente)
const badgeSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 96"><path d="M20 50l18 17 38-40" fill="none" stroke="#fff" stroke-width="12" stroke-linecap="round" stroke-linejoin="round"/></svg>`;

const outputs = [
  { file: 'favicon-32.png', size: 32, html: img(dataUrl, 32) },
  { file: 'apple-touch-icon.png', size: 180, html: padded(dataUrl, 180, 0, '#4f46e5') },
  { file: 'icon-192.png', size: 192, html: img(dataUrl, 192) },
  { file: 'icon-512.png', size: 512, html: img(dataUrl, 512) },
  // Maskable: contenuto nella "safe zone" (80%) su sfondo pieno
  { file: 'icon-maskable-512.png', size: 512, html: padded(dataUrl, 512, 0.1, '#4f46e5') },
  { file: 'badge-96.png', size: 96, html: img(`data:image/svg+xml;base64,${Buffer.from(badgeSvg).toString('base64')}`, 96) },
];

function img(src, size) {
  return `<html><body style="margin:0;background:transparent"><img src="${src}" width="${size}" height="${size}"></body></html>`;
}
function padded(src, size, pad, bg) {
  const inner = Math.round(size * (1 - pad * 2));
  return `<html><body style="margin:0;background:${bg};width:${size}px;height:${size}px;display:flex;align-items:center;justify-content:center"><img src="${src}" width="${inner}" height="${inner}" style="${pad === 0 ? '' : 'border-radius:0'}"></body></html>`;
}

const browser = await chromium.launch();
for (const o of outputs) {
  const page = await browser.newPage({ viewport: { width: o.size, height: o.size }, deviceScaleFactor: 1 });
  await page.setContent(o.html);
  await page.waitForLoadState('load');
  await page.screenshot({ path: join(dir, o.file), omitBackground: true, clip: { x: 0, y: 0, width: o.size, height: o.size } });
  await page.close();
  console.log('✓', o.file);
}
await browser.close();
