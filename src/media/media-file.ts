import { imageInfo } from '../uploads/image-size.js';

export type MediaKind = 'photo' | 'document';

export interface FileFacts {
  kind: MediaKind;
  contentType: string;
  extension: string;
  width: number | null;
  height: number | null;
}

const isPdf = (bytes: Buffer) => bytes.subarray(0, 5).toString('latin1') === '%PDF-';

// What a file is, from its bytes rather than its name: a JPEG, PNG or WebP photo, or a PDF.
export function factsOf(bytes: Buffer): FileFacts | null {
  const image = imageInfo(bytes);
  if (image) {
    return {
      kind: 'photo',
      contentType: image.contentType,
      extension: image.extension,
      width: image.width,
      height: image.height,
    };
  }
  return isPdf(bytes)
    ? {
        kind: 'document',
        contentType: 'application/pdf',
        extension: 'pdf',
        width: null,
        height: null,
      }
    : null;
}

const slug = (name: string) =>
  name
    .toLowerCase()
    .replace(/\.[a-z0-9]+$/, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 60) || 'file';

export const extensionOf = (contentType: string) =>
  ({ 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'application/pdf': 'pdf' })[
    contentType
  ] ?? 'bin';

// The address the site uses. It stays the same when the file is replaced.
export const mediaUrl = (file: { id: string; name: string; contentType: string }) =>
  `/media/${file.id}/${slug(file.name)}.${extensionOf(file.contentType)}`;

// A readable name from an uploaded file's own name, like "Fitting guide" from fitting_guide.pdf.
export const nameFrom = (fileName: string | undefined, fallback: string) => {
  const base = (fileName ?? '')
    .replace(/\.[a-z0-9]+$/i, '')
    .replace(/[-_]+/g, ' ')
    .trim();
  return base ? base.charAt(0).toUpperCase() + base.slice(1) : fallback;
};
