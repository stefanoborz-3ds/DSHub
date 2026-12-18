// Genera le icone PNG della PWA a partire da public/icons/icon.svg usando il Chromium di Playwright.
// Uso: npm run icons   (serve solo quando si cambia l'icona; i PNG sono versionati nel repository)
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const dir = join(dirname(fileURLToPath(import.meta.url)), '..', 'public', 'icons');
const svg = await readFile(join(dir, 'icon.svg'), 'utf8');
const dataUrl = `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`;
// Versione a tutto quadrato (senza angoli arrotondati) per le icone che iOS/Safari arrotondano da soli
const fullSvg = await readFile(join(dir, 'icon-fullbleed.svg'), 'utf8');
const fullUrl = `data:image/svg+xml;base64,${Buffer.from(fullSvg).toString('base64')}`;

// Icona monocromatica per il "badge" Android (sagoma bianca su trasparente)
const badgeSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 96"><path d="M20 50l18 17 38-40" fill="none" stroke="#fff" stroke-width="12" stroke-linecap="round" stroke-linejoin="round"/></svg>`;

const outputs = [
  { file: 'favicon-32.png', size: 32, html: img(dataUrl, 32) },
  { file: 'favicon-16.png', size: 16, html: img(dataUrl, 16) },
  { file: 'favicon-48.png', size: 48, html: img(dataUrl, 48) },
  { file: 'apple-touch-icon.png', size: 180, html: img(fullUrl, 180) },
  { file: 'apple-touch-icon-167.png', size: 167, html: img(fullUrl, 167) },
  { file: 'apple-touch-icon-152.png', size: 152, html: img(fullUrl, 152) },
  { file: 'apple-touch-icon-120.png', size: 120, html: img(fullUrl, 120) },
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

// favicon.ico (PNG incorporati a 16, 32 e 48 px): Safari lo cerca se non trova altro
const sizes = [16, 32, 48];
const pngs = await Promise.all(sizes.map((n) => readFile(join(dir, n === 32 ? 'favicon-32.png' : `favicon-${n}.png`))));
const header = Buffer.alloc(6);
header.writeUInt16LE(1, 2);
header.writeUInt16LE(sizes.length, 4);
let offset = 6 + 16 * sizes.length;
const entries = pngs.map((png, i) => {
  const e = Buffer.alloc(16);
  e.writeUInt8(sizes[i], 0);
  e.writeUInt8(sizes[i], 1);
  e.writeUInt16LE(1, 4);
  e.writeUInt16LE(32, 6);
  e.writeUInt32LE(png.length, 8);
  e.writeUInt32LE(offset, 12);
  offset += png.length;
  return e;
});
await writeFile(join(dir, '..', 'favicon.ico'), Buffer.concat([header, ...entries, ...pngs]));
console.log('✓ favicon.ico');
