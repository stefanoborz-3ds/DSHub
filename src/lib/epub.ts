import { unzipSync } from 'fflate';
import DOMPurify from 'dompurify';

export interface EpubChapter {
  id: string;
  path: string;
  title: string;
}

export interface EpubTocEntry {
  title: string;
  path: string;
  fragment: string | null;
}

export interface EpubBook {
  title: string;
  author: string | null;
  chapters: EpubChapter[];
  toc: EpubTocEntry[];
  renderChapter(index: number): RenderedChapter;
}

export interface RenderedChapter {
  html: string;
  css: string;
  release(): void;
}

interface ManifestItem {
  id: string;
  path: string;
  type: string;
  properties: string;
}

const MAX_ENTRY_BYTES = 60 * 1024 * 1024;
const MAX_TOTAL_BYTES = 400 * 1024 * 1024;
const decoder = new TextDecoder('utf-8');

export class EpubError extends Error {}

function normalizePath(path: string): string {
  const out: string[] = [];
  for (const part of path.split('/')) {
    if (part === '' || part === '.') continue;
    if (part === '..') out.pop();
    else out.push(part);
  }
  return out.join('/');
}

function resolvePath(base: string, href: string): { path: string; fragment: string | null } {
  const [file, fragment] = href.split('#');
  let decoded = file;
  try {
    decoded = decodeURIComponent(file);
  } catch {
    decoded = file;
  }
  const dir = base.includes('/') ? base.slice(0, base.lastIndexOf('/') + 1) : '';
  const path = decoded.startsWith('/') ? normalizePath(decoded) : normalizePath(dir + decoded);
  return { path, fragment: fragment ?? null };
}

function parseXml(text: string, mime: DOMParserSupportedType = 'application/xml'): Document {
  const doc = new DOMParser().parseFromString(text, mime);
  if (doc.getElementsByTagName('parsererror').length > 0) throw new EpubError('Documento XML non valido');
  return doc;
}

function byLocalName(root: ParentNode, name: string): Element[] {
  return Array.from(root.querySelectorAll('*')).filter((e) => e.localName === name);
}

function textOf(el: Element | undefined): string {
  return (el?.textContent ?? '').replace(/\s+/g, ' ').trim();
}

export function sanitizeCss(css: string, resolveUrl: (url: string) => string | null): string {
  return css
    .replace(/@import[^;]*;?/gi, '')
    .replace(/expression\s*\(/gi, 'blocked(')
    .replace(/-moz-binding\s*:[^;}]*/gi, '')
    .replace(/behavior\s*:[^;}]*/gi, '')
    .replace(/url\(\s*(['"]?)([^)'"]*)\1\s*\)/gi, (_m, _q, url: string) => {
      const resolved = resolveUrl(url.trim());
      return resolved ? `url("${resolved}")` : 'none';
    });
}

export function sanitizeChapterHtml(html: string): string {
  return DOMPurify.sanitize(html, {
    USE_PROFILES: { html: true, svg: true },
    FORBID_TAGS: ['style', 'link', 'form', 'input', 'button', 'iframe', 'object', 'embed', 'base', 'meta', 'script'],
    FORBID_ATTR: ['style', 'srcset'],
    ALLOW_DATA_ATTR: true,
    ALLOWED_URI_REGEXP: /^(?:(?:https?|mailto|tel|blob):|[^a-z]|[a-z+.-]+(?:[^a-z+.\-:]|$))/i,
  });
}

export function openEpub(data: ArrayBuffer | Uint8Array): EpubBook {
  const bytes = data instanceof Uint8Array ? data : new Uint8Array(data);
  let total = 0;
  let files: Record<string, Uint8Array>;
  try {
    files = unzipSync(bytes, {
      filter: (f) => {
        total += f.originalSize;
        if (f.originalSize > MAX_ENTRY_BYTES || total > MAX_TOTAL_BYTES) throw new EpubError('Il libro è troppo grande per essere aperto');
        return true;
      },
    });
  } catch (e) {
    if (e instanceof EpubError) throw e;
    throw new EpubError('Il file non è un EPUB valido');
  }

  const read = (path: string): Uint8Array | undefined => files[path] ?? files[Object.keys(files).find((k) => k.toLowerCase() === path.toLowerCase()) ?? ''];
  const readText = (path: string): string | null => {
    const entry = read(path);
    return entry ? decoder.decode(entry) : null;
  };

  const container = readText('META-INF/container.xml');
  if (!container) throw new EpubError('Il file non è un EPUB valido');
  const rootfile = byLocalName(parseXml(container), 'rootfile')[0]?.getAttribute('full-path');
  if (!rootfile) throw new EpubError('Struttura EPUB non riconosciuta');
  const opfPath = normalizePath(rootfile);
  const opfText = readText(opfPath);
  if (!opfText) throw new EpubError('Struttura EPUB non riconosciuta');
  const opf = parseXml(opfText);

  const title = textOf(byLocalName(opf, 'title')[0]) || 'Senza titolo';
  const author = textOf(byLocalName(opf, 'creator')[0]) || null;

  const manifest = new Map<string, ManifestItem>();
  const byPath = new Map<string, ManifestItem>();
  for (const el of byLocalName(opf, 'item')) {
    const id = el.getAttribute('id');
    const href = el.getAttribute('href');
    if (!id || !href) continue;
    const item = { id, path: resolvePath(opfPath, href).path, type: el.getAttribute('media-type') ?? '', properties: el.getAttribute('properties') ?? '' };
    manifest.set(id, item);
    byPath.set(item.path, item);
  }

  const spine = byLocalName(opf, 'spine')[0];
  const chapterItems = byLocalName(spine ?? opf, 'itemref')
    .map((r) => manifest.get(r.getAttribute('idref') ?? ''))
    .filter((i): i is ManifestItem => Boolean(i) && /x?html/.test(i!.type) && Boolean(read(i!.path)));
  if (chapterItems.length === 0) throw new EpubError('Il libro non contiene capitoli leggibili');

  const toc: EpubTocEntry[] = [];
  const navItem = [...manifest.values()].find((i) => i.properties.split(/\s+/).includes('nav'));
  const ncxItem = manifest.get(spine?.getAttribute('toc') ?? '') ?? [...manifest.values()].find((i) => i.type === 'application/x-dtbncx+xml');
  try {
    if (navItem && readText(navItem.path)) {
      const nav = parseXml(readText(navItem.path)!, 'application/xhtml+xml');
      const navEl = byLocalName(nav, 'nav').find((n) => (n.getAttribute('epub:type') ?? n.getAttribute('type') ?? '').includes('toc')) ?? byLocalName(nav, 'nav')[0];
      for (const a of byLocalName(navEl ?? nav, 'a')) {
        const href = a.getAttribute('href');
        if (!href) continue;
        const { path, fragment } = resolvePath(navItem.path, href);
        toc.push({ title: textOf(a) || path, path, fragment });
      }
    } else if (ncxItem && readText(ncxItem.path)) {
      const ncx = parseXml(readText(ncxItem.path)!);
      for (const point of byLocalName(ncx, 'navPoint')) {
        const label = textOf(byLocalName(point, 'text')[0]);
        const src = byLocalName(point, 'content')[0]?.getAttribute('src');
        if (!src) continue;
        const { path, fragment } = resolvePath(ncxItem.path, src);
        toc.push({ title: label || path, path, fragment });
      }
    }
  } catch {
    toc.length = 0;
  }

  const titleByPath = new Map<string, string>();
  for (const entry of toc) if (!titleByPath.has(entry.path)) titleByPath.set(entry.path, entry.title);
  const chapters: EpubChapter[] = chapterItems.map((item, i) => ({
    id: item.id,
    path: item.path,
    title: titleByPath.get(item.path) ?? `Sezione ${i + 1}`,
  }));
  const tocEntries = toc.filter((t) => chapters.some((c) => c.path === t.path));

  function resourceUrl(fromPath: string, href: string, urls: string[]): string | null {
    if (!href || /^(https?:|data:|javascript:|\/\/)/i.test(href)) return href.startsWith('data:image/') ? href : null;
    const { path } = resolvePath(fromPath, href);
    const entry = read(path);
    if (!entry) return null;
    const type = byPath.get(path)?.type || 'application/octet-stream';
    if (/svg/.test(type) || /javascript|html/.test(type)) return null;
    const url = URL.createObjectURL(new Blob([entry as BlobPart], { type }));
    urls.push(url);
    return url;
  }

  return {
    title,
    author,
    chapters,
    toc: tocEntries,
    renderChapter(index: number): RenderedChapter {
      const chapter = chapters[index];
      if (!chapter) throw new EpubError('Capitolo non trovato');
      const urls: string[] = [];
      const source = readText(chapter.path) ?? '';
      let doc: Document;
      try {
        doc = parseXml(source, 'application/xhtml+xml');
      } catch {
        doc = new DOMParser().parseFromString(source, 'text/html');
      }

      const cssChunks: string[] = [];
      for (const el of Array.from(doc.querySelectorAll('link[rel~="stylesheet"], style'))) {
        if (el.localName === 'style') {
          cssChunks.push(sanitizeCss(el.textContent ?? '', (u) => resourceUrl(chapter.path, u, urls)));
        } else {
          const href = el.getAttribute('href');
          if (!href || /^[a-z]+:/i.test(href)) continue;
          const { path } = resolvePath(chapter.path, href);
          const css = readText(path);
          if (css) cssChunks.push(sanitizeCss(css, (u) => resourceUrl(path, u, urls)));
        }
      }

      for (const img of Array.from(doc.querySelectorAll('img, image'))) {
        const attr = img.hasAttribute('src') ? 'src' : 'href';
        const resolved = resourceUrl(chapter.path, img.getAttribute(attr) ?? img.getAttribute('xlink:href') ?? '', urls);
        if (resolved) img.setAttribute(attr, resolved);
        else img.remove();
      }
      for (const a of Array.from(doc.querySelectorAll('a[href]'))) {
        const href = a.getAttribute('href') ?? '';
        if (/^(https?:|mailto:|tel:)/i.test(href)) {
          a.setAttribute('target', '_blank');
          a.setAttribute('rel', 'noopener noreferrer');
        } else if (!href.startsWith('#')) {
          const { path, fragment } = resolvePath(chapter.path, href);
          a.setAttribute('data-epub-path', path);
          if (fragment) a.setAttribute('data-epub-fragment', fragment);
          a.setAttribute('href', '#');
        }
      }

      const body = doc.body ?? doc.documentElement;
      const clean = sanitizeChapterHtml(body.innerHTML);
      return {
        html: clean,
        css: cssChunks.join('\n'),
        release: () => urls.forEach((u) => URL.revokeObjectURL(u)),
      };
    },
  };
}
