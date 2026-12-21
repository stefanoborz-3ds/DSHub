import { zipSync, strToU8 } from 'fflate';
import { describe, expect, it } from 'vitest';
import { EpubError, openEpub } from '../epub';
import { isPreviewable, resolveMime } from '../files';

function buildEpub(overrides: Record<string, string> = {}): Uint8Array {
  const files: Record<string, Uint8Array> = {
    mimetype: strToU8('application/epub+zip'),
    'META-INF/container.xml': strToU8(
      '<?xml version="1.0"?><container xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles></container>',
    ),
    'OEBPS/content.opf': strToU8(
      `<?xml version="1.0"?><package xmlns="http://www.idpf.org/2007/opf" version="3.0"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>Libro di prova</dc:title><dc:creator>Autore Uno</dc:creator></metadata><manifest><item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/><item id="c1" href="c1.xhtml" media-type="application/xhtml+xml"/><item id="c2" href="c2.xhtml" media-type="application/xhtml+xml"/><item id="css" href="style.css" media-type="text/css"/></manifest><spine><itemref idref="c1"/><itemref idref="c2"/></spine></package>`,
    ),
    'OEBPS/nav.xhtml': strToU8(
      '<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops"><body><nav epub:type="toc"><ol><li><a href="c1.xhtml">Primo</a></li><li><a href="c2.xhtml#s1">Secondo</a></li></ol></nav></body></html>',
    ),
    'OEBPS/c1.xhtml': strToU8(
      '<html xmlns="http://www.w3.org/1999/xhtml"><head><link rel="stylesheet" href="style.css"/></head><body><h1>Primo</h1><p onclick="alert(1)">Testo <a href="c2.xhtml#s1">avanti</a></p><script>alert(2)</script><img src="https://evil.example/x.png"/></body></html>',
    ),
    'OEBPS/c2.xhtml': strToU8('<html xmlns="http://www.w3.org/1999/xhtml"><body><h2 id="s1">Secondo</h2></body></html>'),
    'OEBPS/style.css': strToU8('p { color: red; background: url(https://evil.example/a.png); } @import url(https://evil.example/b.css);'),
  };
  for (const [name, content] of Object.entries(overrides)) files[name] = strToU8(content);
  return zipSync(files);
}

describe('openEpub', () => {
  it('legge titolo, autore, capitoli e indice', () => {
    const book = openEpub(buildEpub());
    expect(book.title).toBe('Libro di prova');
    expect(book.author).toBe('Autore Uno');
    expect(book.chapters).toHaveLength(2);
    expect(book.toc.map((t) => t.title)).toEqual(['Primo', 'Secondo']);
    expect(book.toc[1].fragment).toBe('s1');
  });

  it('rimuove script, gestori di eventi e immagini remote', () => {
    const rendered = openEpub(buildEpub()).renderChapter(0);
    expect(rendered.html).toContain('Primo');
    expect(rendered.html).not.toMatch(/<script|onclick|evil\.example/);
    expect(rendered.css).not.toMatch(/evil\.example|@import/);
    expect(rendered.html).toContain('data-epub-path');
    rendered.release();
  });

  it('rifiuta file che non sono EPUB', () => {
    expect(() => openEpub(zipSync({ 'a.txt': strToU8('x') }))).toThrow(EpubError);
    expect(() => openEpub(strToU8('non uno zip'))).toThrow(EpubError);
  });
});

describe('tipo EPUB', () => {
  it('è riconosciuto e apribile nel lettore', () => {
    expect(resolveMime({ name: 'libro.epub', type: 'application/octet-stream' })).toBe('application/epub+zip');
    expect(isPreviewable('application/epub+zip')).toBe('epub');
  });
});
