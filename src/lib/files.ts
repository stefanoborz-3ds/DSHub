/**
 * Controlli sui file lato client. Il server applica comunque gli stessi limiti
 * (bucket Storage + trigger SQL), questi servono a dare un feedback immediato.
 */
export const ALLOWED_TYPES: Record<string, string> = {
  pdf: 'application/pdf',
  doc: 'application/msword',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xls: 'application/vnd.ms-excel',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  ppt: 'application/vnd.ms-powerpoint',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  odt: 'application/vnd.oasis.opendocument.text',
  ods: 'application/vnd.oasis.opendocument.spreadsheet',
  odp: 'application/vnd.oasis.opendocument.presentation',
  rtf: 'application/rtf',
  txt: 'text/plain',
  csv: 'text/csv',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  gif: 'image/gif',
  heic: 'image/heic',
  mp3: 'audio/mpeg',
  zip: 'application/zip',
  epub: 'application/epub+zip',
};

export const ACCEPT_ATTRIBUTE = Object.keys(ALLOWED_TYPES).map((e) => `.${e}`).join(',');

export function extensionOf(name: string): string {
  const base = name.slice(Math.max(name.lastIndexOf('/'), name.lastIndexOf('\\')) + 1);
  const i = base.lastIndexOf('.');
  const ext = i > 0 ? base.slice(i + 1).toLowerCase() : '';
  return /^[a-z0-9]{1,10}$/.test(ext) ? ext : '';
}

/** Tipo MIME affidabile: deriva dall'estensione (alcuni browser non lo forniscono). */
export function resolveMime(file: { name: string; type: string }): string | null {
  const byExt = ALLOWED_TYPES[extensionOf(file.name)];
  if (!byExt) return null;
  // Se il browser dichiara un tipo diverso da quello atteso per l'estensione, rifiutiamo
  if (file.type && file.type !== byExt && !(byExt === 'text/csv' && file.type === 'application/vnd.ms-excel')
      && !(byExt === 'application/zip' && file.type === 'application/x-zip-compressed')
      && !(byExt === 'application/epub+zip' && ['application/octet-stream', 'application/x-zip-compressed', 'application/zip'].includes(file.type))) {
    return null;
  }
  return byExt;
}

export function validateFile(file: { name: string; type: string; size: number }, maxMb: number): string | null {
  if (file.size <= 0) return 'Il file è vuoto.';
  if (file.size > maxMb * 1024 * 1024) return `Il file supera il limite di ${maxMb} MB.`;
  if (!resolveMime(file)) return 'Tipo di file non consentito.';
  return null;
}

/** Nome sicuro per lo storage: niente accenti, spazi o caratteri speciali. */
export function sanitizeFileName(name: string): string {
  const ext = extensionOf(name);
  const fileName = name.slice(Math.max(name.lastIndexOf('/'), name.lastIndexOf('\\')) + 1);
  const base = (ext ? fileName.slice(0, -(ext.length + 1)) : fileName)
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^A-Za-z0-9._-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^[-.]+|[-.]+$/g, '')
    .slice(0, 120) || 'file';
  return ext ? `${base}.${ext}` : base;
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1).replace('.', ',')} MB`;
}

export function isPreviewable(mime: string): 'pdf' | 'image' | 'epub' | null {
  if (mime === 'application/pdf') return 'pdf';
  if (mime === 'application/epub+zip') return 'epub';
  if (['image/jpeg', 'image/png', 'image/webp', 'image/gif'].includes(mime)) return 'image';
  return null;
}
