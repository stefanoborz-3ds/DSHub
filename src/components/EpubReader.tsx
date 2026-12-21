import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, ListTree, Minus, Plus } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { BUCKET } from '@/api/files';
import { EpubError, openEpub, type EpubBook } from '@/lib/epub';
import { cn } from '@/lib/cn';
import type { ClassFile } from '@/types/db';
import { Button } from './ui/Button';
import { ErrorState, Spinner } from './ui/Feedback';
import { Select } from './ui/Field';

type ReaderTheme = 'light' | 'sepia' | 'dark';

const THEMES: Record<ReaderTheme, { background: string; color: string }> = {
  light: { background: '#ffffff', color: '#18181b' },
  sepia: { background: '#f4ecd8', color: '#3b2f1e' },
  dark: { background: '#18181b', color: '#e4e4e7' },
};

const FONT_STEPS = [80, 90, 100, 115, 130, 150, 175];
const STORAGE_PREFIX = 'dshub-epub';

function readStored<T>(key: string, fallback: T, valid: (v: unknown) => boolean): T {
  try {
    const raw = window.localStorage.getItem(key);
    if (raw === null) return fallback;
    const parsed = JSON.parse(raw);
    return valid(parsed) ? (parsed as T) : fallback;
  } catch {
    return fallback;
  }
}

function writeStored(key: string, value: unknown) {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    return;
  }
}

function themeCss(theme: ReaderTheme, zoom: number): string {
  const t = THEMES[theme];
  return `
    :host { display: block; }
    .epub { box-sizing: border-box; padding: 20px 22px 40px; max-width: 42rem; margin: 0 auto; min-height: 100%;
      background: ${t.background}; color: ${t.color}; zoom: ${zoom / 100}; line-height: 1.6; overflow-wrap: anywhere; contain: layout paint; }
    .epub * { color: inherit !important; background-color: transparent !important; max-width: 100%; box-sizing: border-box; }
    .epub img, .epub svg, .epub video { max-width: 100%; height: auto; }
    .epub table { display: block; overflow-x: auto; }
    .epub a { text-decoration: underline; }
    .epub pre { white-space: pre-wrap; }
  `;
}

export function EpubReader({ file }: { file: ClassFile }) {
  const [book, setBook] = useState<EpubBook | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [index, setIndex] = useState(0);
  const [tocOpen, setTocOpen] = useState(false);
  const [theme, setTheme] = useState<ReaderTheme>(() => readStored('dshub-epub-theme', 'light', (v) => v === 'light' || v === 'sepia' || v === 'dark'));
  const [fontStep, setFontStep] = useState(() => readStored('dshub-epub-font', 2, (v) => typeof v === 'number' && v >= 0 && v < FONT_STEPS.length));
  const host = useRef<HTMLDivElement>(null);
  const shadow = useRef<ShadowRoot | null>(null);
  const pendingFragment = useRef<string | null>(null);
  const positionKey = `${STORAGE_PREFIX}:${file.id}`;

  useEffect(() => {
    let cancelled = false;
    setBook(null);
    setError(null);
    supabase.storage
      .from(BUCKET)
      .download(file.storage_path)
      .then(async ({ data, error: downloadError }) => {
        if (downloadError) throw downloadError;
        const opened = openEpub(await data.arrayBuffer());
        if (cancelled) return;
        setBook(opened);
        setIndex(readStored(positionKey, 0, (v) => typeof v === 'number' && v >= 0 && v < opened.chapters.length));
      })
      .catch((e) => !cancelled && setError(e instanceof EpubError ? e : e));
    return () => {
      cancelled = true;
    };
  }, [file.storage_path, positionKey]);

  const goTo = useCallback(
    (path: string, fragment: string | null) => {
      if (!book) return;
      const target = book.chapters.findIndex((c) => c.path === path);
      if (target < 0) return;
      pendingFragment.current = fragment;
      setIndex(target);
      setTocOpen(false);
    },
    [book],
  );

  useEffect(() => {
    const el = host.current;
    if (!el || !book) return;
    const root = shadow.current ?? el.attachShadow({ mode: 'open' });
    shadow.current = root;
    const rendered = book.renderChapter(index);

    const base = document.createElement('style');
    base.textContent = themeCss(theme, FONT_STEPS[fontStep]);
    const bookStyle = document.createElement('style');
    bookStyle.textContent = rendered.css;
    const article = document.createElement('article');
    article.className = 'epub';
    article.innerHTML = rendered.html;
    root.replaceChildren(bookStyle, base, article);

    const fragment = pendingFragment.current;
    pendingFragment.current = null;
    const anchor = fragment ? root.getElementById(fragment) : null;
    if (anchor) anchor.scrollIntoView();
    else el.scrollTop = 0;

    const onClick = (event: Event) => {
      const link = (event.composedPath()[0] as Element | undefined)?.closest?.('a');
      if (!link) return;
      const path = link.getAttribute('data-epub-path');
      if (path) {
        event.preventDefault();
        goTo(path, link.getAttribute('data-epub-fragment'));
      } else if (link.getAttribute('href') === '#') {
        event.preventDefault();
      }
    };
    root.addEventListener('click', onClick);
    return () => {
      root.removeEventListener('click', onClick);
      rendered.release();
    };
  }, [book, index, theme, fontStep, goTo]);

  useEffect(() => {
    if (book) writeStored(positionKey, index);
  }, [book, index, positionKey]);

  const progress = useMemo(() => (book ? `${index + 1} di ${book.chapters.length}` : ''), [book, index]);

  if (error) {
    return <ErrorState error={error instanceof EpubError ? new Error(error.message) : error} />;
  }
  if (!book) {
    return (
      <div className="flex min-h-[50vh] w-full items-center justify-center">
        <Spinner />
      </div>
    );
  }

  return (
    <div className="flex w-full flex-col gap-3 self-stretch">
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="secondary" size="sm" className="min-h-11" icon={<ListTree className="size-4" />} onClick={() => setTocOpen((v) => !v)} aria-expanded={tocOpen}>
          Indice
        </Button>
        <Button variant="secondary" size="icon" className="size-11" aria-label="Capitolo precedente" disabled={index === 0} onClick={() => setIndex((i) => i - 1)}>
          <ChevronLeft className="size-4" />
        </Button>
        <span className="min-w-16 text-center text-sm tabular-nums text-zinc-600 dark:text-zinc-300" aria-live="polite">{progress}</span>
        <Button variant="secondary" size="icon" className="size-11" aria-label="Capitolo successivo" disabled={index >= book.chapters.length - 1} onClick={() => setIndex((i) => i + 1)}>
          <ChevronRight className="size-4" />
        </Button>
        <div className="ml-auto flex items-center gap-2">
          <Button variant="secondary" size="icon" className="size-11" aria-label="Riduci il testo" disabled={fontStep === 0} onClick={() => { setFontStep(fontStep - 1); writeStored('dshub-epub-font', fontStep - 1); }}>
            <Minus className="size-4" />
          </Button>
          <Button variant="secondary" size="icon" className="size-11" aria-label="Ingrandisci il testo" disabled={fontStep === FONT_STEPS.length - 1} onClick={() => { setFontStep(fontStep + 1); writeStored('dshub-epub-font', fontStep + 1); }}>
            <Plus className="size-4" />
          </Button>
          <Select
            aria-label="Tema di lettura"
            className="h-11 w-auto"
            value={theme}
            onChange={(e) => {
              const next = e.target.value as ReaderTheme;
              setTheme(next);
              writeStored('dshub-epub-theme', next);
            }}
          >
            <option value="light">Chiaro</option>
            <option value="sepia">Seppia</option>
            <option value="dark">Scuro</option>
          </Select>
        </div>
      </div>

      <p className="truncate text-xs text-zinc-500">
        {book.title}
        {book.author ? ` · ${book.author}` : ''}
      </p>

      {tocOpen && (
        <nav aria-label="Indice del libro" className="max-h-[40dvh] overflow-y-auto rounded-xl bg-white p-2 ring-1 ring-zinc-200 dark:bg-zinc-900 dark:ring-zinc-700">
          <ul>
            {(book.toc.length > 0 ? book.toc : book.chapters.map((c) => ({ title: c.title, path: c.path, fragment: null }))).map((entry, i) => (
              <li key={`${entry.path}-${entry.fragment ?? ''}-${i}`}>
                <button
                  type="button"
                  onClick={() => goTo(entry.path, entry.fragment)}
                  className={cn(
                    'flex min-h-11 w-full items-center rounded-lg px-3 text-left text-sm hover:bg-zinc-100 dark:hover:bg-zinc-800',
                    book.chapters[index]?.path === entry.path && 'font-semibold text-brand-700 dark:text-brand-300',
                  )}
                >
                  <span className="line-clamp-2">{entry.title}</span>
                </button>
              </li>
            ))}
          </ul>
        </nav>
      )}

      <div
        ref={host}
        role="document"
        aria-label={`Testo di ${book.title}`}
        className="h-[60dvh] overflow-y-auto overscroll-contain rounded-xl ring-1 ring-zinc-200 dark:ring-zinc-700"
        style={{ background: THEMES[theme].background }}
      />
    </div>
  );
}
