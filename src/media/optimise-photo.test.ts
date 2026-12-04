import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import { LONGEST_SIDE, optimisePhoto } from './optimise-photo.js';

const photo = (width: number, height: number, orientation?: number) =>
  sharp({ create: { width, height, channels: 3, background: '#6a1f62' } })
    .jpeg({ quality: 100 })
    .withMetadata(orientation ? { orientation } : {})
    .toBuffer();

describe('optimisePhoto', () => {
  it('shrinks a big photo to the longest side and saves it as WebP', async () => {
    const result = await optimisePhoto(await photo(6000, 4000));
    expect(result).toMatchObject({ contentType: 'image/webp', width: LONGEST_SIDE, height: 1600 });
    expect((await sharp(result.bytes).metadata()).format).toBe('webp');
  });

  it('never makes a small photo bigger', async () => {
    expect(await optimisePhoto(await photo(800, 600))).toMatchObject({ width: 800, height: 600 });
  });

  it('turns a photo taken on its side the right way up', async () => {
    expect(await optimisePhoto(await photo(800, 600, 6))).toMatchObject({
      width: 600,
      height: 800,
    });
  });

  it('keeps the format it is asked for', async () => {
    const result = await optimisePhoto(await photo(800, 600), 'image/jpeg');
    expect((await sharp(result.bytes).metadata()).format).toBe('jpeg');
  });
});
