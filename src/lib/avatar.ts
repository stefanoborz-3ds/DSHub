/**
 * Preparazione della foto profilo nel browser: ritaglio quadrato al centro,
 * ridimensionamento a 512 px e compressione JPEG. Il file originale non viene caricato.
 */
export const AVATAR_SIZE = 512;
const MAX_INPUT_BYTES = 15 * 1024 * 1024;

export async function resizeToAvatar(file: File): Promise<Blob> {
  if (!file.type.startsWith('image/')) throw new Error('Scegli un file immagine (JPG, PNG, WebP…).');
  if (file.size > MAX_INPUT_BYTES) throw new Error('L’immagine è troppo grande (massimo 15 MB).');

  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    try {
      bitmap = await createImageBitmap(file);
    } catch {
      throw new Error('Non riesco a leggere questa immagine. Prova con una foto JPG o PNG.');
    }
  }

  const side = Math.min(bitmap.width, bitmap.height);
  const canvas = document.createElement('canvas');
  canvas.width = AVATAR_SIZE;
  canvas.height = AVATAR_SIZE;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Il browser non supporta l’elaborazione delle immagini.');
  ctx.fillStyle = '#ffffff'; // sfondo per le immagini con trasparenza
  ctx.fillRect(0, 0, AVATAR_SIZE, AVATAR_SIZE);
  ctx.drawImage(bitmap, (bitmap.width - side) / 2, (bitmap.height - side) / 2, side, side, 0, 0, AVATAR_SIZE, AVATAR_SIZE);
  bitmap.close();

  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.85));
  if (!blob) throw new Error('Impossibile preparare l’immagine.');
  return blob;
}
