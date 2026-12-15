// Dopo `vite build`: adatta l'output a GitHub Pages.
//  - 404.html = copia di index.html, così i link diretti (/compiti/123) e il refresh funzionano
//  - .nojekyll per servire i file così come sono
//  - versione univoca nel service worker per invalidare la cache dell'interfaccia
import { copyFile, readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { join } from 'node:path';

const dist = join(process.cwd(), 'dist');
const index = await readFile(join(dist, 'index.html'));
await copyFile(join(dist, 'index.html'), join(dist, '404.html'));
await writeFile(join(dist, '.nojekyll'), '');

const swPath = join(dist, 'sw.js');
const sw = await readFile(swPath, 'utf8');
const buildId = createHash('sha256').update(index).digest('hex').slice(0, 12);
await writeFile(swPath, sw.replace('__BUILD_ID__', buildId));
console.log(`postbuild: 404.html, .nojekyll, sw build ${buildId}`);
