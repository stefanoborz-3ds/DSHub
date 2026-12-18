import { describe, expect, it } from 'vitest';
import { resizeToAvatar } from '../avatar';

describe('resizeToAvatar', () => {
  it('rifiuta i file che non sono immagini', async () => {
    await expect(resizeToAvatar(new File(['ciao'], 'x.txt', { type: 'text/plain' }))).rejects.toThrow(/immagine/);
  });
  it('rifiuta le immagini troppo grandi', async () => {
    const big = new File([new Uint8Array(16 * 1024 * 1024)], 'big.jpg', { type: 'image/jpeg' });
    await expect(resizeToAvatar(big)).rejects.toThrow(/troppo grande/);
  });
});
