import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';

const name = process.argv[2];
if (!name) {
  console.error('Uso: node scripts/bundle-edge-function.mjs <nome-funzione>');
  process.exit(1);
}

const root = resolve(dirname(new URL(import.meta.url).pathname), '..');
const functions = join(root, 'supabase', 'functions');
const seen = new Set();
const external = new Set();
const chunks = [];

function visit(file) {
  if (seen.has(file)) return;
  seen.add(file);
  const source = readFileSync(file, 'utf8');
  const body = [];
  for (const line of source.split('\n')) {
    const match = line.match(/^import\s+(.+?)\s+from\s+'([^']+)';\s*$/);
    if (!match) {
      body.push(line);
      continue;
    }
    if (match[2].startsWith('.')) visit(resolve(dirname(file), match[2]));
    else external.add(line.trim());
  }
  chunks.push(body.join('\n').replace(/^export /gm, '').trim());
}

visit(join(functions, name, 'index.ts'));

const output = [
  `// Versione in un solo file di supabase/functions/${name}, da incollare nell'editor delle Edge Functions della dashboard Supabase.`,
  '// Generata con: node scripts/bundle-edge-function.mjs ' + name,
  ...external,
  '',
  chunks.join('\n\n'),
  '',
].join('\n');

const target = join(root, 'docs', 'edge-functions', `${name}.single.ts`);
mkdirSync(dirname(target), { recursive: true });
writeFileSync(target, output);
console.log(target);
