import { randomUUID } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import type { Editor } from '../content/content.service.js';
import { ContentService } from '../content/content.service.js';
import { contentType } from '../content/content-types.js';
import { FILE_STORAGE, type FileStorage } from '../uploads/file-storage.js';
import { factsOf, mediaUrl, nameFrom, type MediaKind } from './media-file.js';
import { MediaRepository, type MediaRow } from './media.repository.js';

export interface MediaUse {
  label: string;
  href: string;
}

export type MediaOutcome =
  | { status: 'saved'; file: MediaRow }
  | { status: 'not-found' }
  | { status: 'invalid'; problem: string };

export const MAX_MEDIA_BYTES = 25 * 1024 * 1024;

const KIND_TEXT: Record<MediaKind, string> = {
  photo: 'a JPEG, PNG or WebP photo',
  document: 'a PDF',
};

@Injectable()
export class MediaService {
  constructor(
    private readonly files: MediaRepository,
    private readonly content: ContentService,
    @Inject(FILE_STORAGE) private readonly storage: FileStorage,
  ) {}

  list(search?: string, kind?: MediaKind) {
    return this.files.list(search, kind);
  }

  find(id: string) {
    return this.files.find(id);
  }

  async add(
    bytes: Buffer,
    fileName: string | undefined,
    editor: Pick<Editor, 'name'>,
    { kind, sourceUrl }: { kind?: MediaKind; sourceUrl?: string } = {},
  ): Promise<MediaOutcome> {
    const facts = factsOf(bytes);
    if (!facts || (kind && facts.kind !== kind)) {
      return {
        status: 'invalid',
        problem: `Choose ${kind ? KIND_TEXT[kind] : 'a photo or a PDF'}`,
      };
    }
    const path = `media/${randomUUID()}.${facts.extension}`;
    await this.storage.save(path, bytes, facts.contentType);
    const file = await this.files.insert({
      name: nameFrom(fileName, facts.kind === 'photo' ? 'Photo' : 'Document'),
      kind: facts.kind,
      path,
      contentType: facts.contentType,
      bytes: bytes.length,
      width: facts.width,
      height: facts.height,
      sourceUrl: sourceUrl ?? null,
      updatedBy: editor.name,
    });
    return { status: 'saved', file };
  }

  // The new file takes the old one's place everywhere, at the same address.
  async replace(id: string, bytes: Buffer, editor: Pick<Editor, 'name'>): Promise<MediaOutcome> {
    const current = await this.files.find(id);
    if (!current) return { status: 'not-found' };
    const facts = factsOf(bytes);
    if (!facts || facts.kind !== current.kind) {
      return { status: 'invalid', problem: `Replace it with ${KIND_TEXT[current.kind]}` };
    }
    const path = `media/${randomUUID()}.${facts.extension}`;
    await this.storage.save(path, bytes, facts.contentType);
    const file = await this.files.update(id, {
      path,
      contentType: facts.contentType,
      bytes: bytes.length,
      width: facts.width,
      height: facts.height,
      updatedBy: editor.name,
    });
    return file ? { status: 'saved', file } : { status: 'not-found' };
  }

  async rename(id: string, name: string, editor: Pick<Editor, 'name'>): Promise<MediaOutcome> {
    const file = await this.files.update(id, { name, updatedBy: editor.name });
    return file ? { status: 'saved', file } : { status: 'not-found' };
  }

  // Every page and product that links to the file.
  async usedOn(id: string): Promise<MediaUse[]> {
    const address = `/media/${id}/`;
    const [documents, products] = await Promise.all([
      this.content.mentioning(address),
      this.files.productsUsing(address),
    ]);
    return [
      ...documents.map((document) => ({
        label: `${contentType(document.type)?.label ?? 'Content'}: ${String(
          document.draft.title ?? document.draft.name ?? document.draft.company ?? document.key,
        )}`,
        href: `/content/edit/${document.id}/`,
      })),
      ...products.map((product) => ({
        label: `Product: ${product.title}`,
        href: `/admin/products/${product.id}/`,
      })),
    ];
  }

  async remove(id: string): Promise<MediaOutcome | { status: 'in-use'; uses: MediaUse[] }> {
    const file = await this.files.find(id);
    if (!file) return { status: 'not-found' };
    const uses = await this.usedOn(id);
    if (uses.length > 0) return { status: 'in-use', uses };
    await this.files.remove(id);
    return { status: 'saved', file };
  }

  async read(id: string) {
    const file = await this.files.find(id);
    if (!file) return null;
    const bytes = await this.storage.read(file.path);
    return bytes && { file, bytes };
  }

  url = mediaUrl;
}
