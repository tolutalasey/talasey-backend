import sharp, { type Sharp } from 'sharp';

export type PhotoFormat = 'image/webp' | 'image/jpeg' | 'image/png';

export interface OptimisedPhoto {
  bytes: Buffer;
  contentType: PhotoFormat;
  width: number;
  height: number;
}

// Big enough for a full-width photo on a large screen, at twice the pixels for sharp screens.
export const LONGEST_SIDE = 2400;

const QUALITY = 82;

const encode = (image: Sharp, format: PhotoFormat) => {
  if (format === 'image/jpeg') return image.jpeg({ quality: QUALITY, mozjpeg: true });
  if (format === 'image/png') return image.png({ compressionLevel: 9, palette: true, quality: 90 });
  return image.webp({ quality: QUALITY, effort: 5 });
};

// Turns the photo the right way up, shrinks it to LONGEST_SIDE, drops camera details such as
// location, and saves it small.
export async function optimisePhoto(
  original: Buffer,
  format: PhotoFormat = 'image/webp',
): Promise<OptimisedPhoto> {
  const image = sharp(original, { failOn: 'none' })
    .rotate()
    .resize({ width: LONGEST_SIDE, height: LONGEST_SIDE, fit: 'inside', withoutEnlargement: true });
  const { data, info } = await encode(image, format).toBuffer({ resolveWithObject: true });
  return { bytes: data, contentType: format, width: info.width, height: info.height };
}
