import { randomUUID } from 'node:crypto';
import { Inject, Injectable, type OnModuleInit } from '@nestjs/common';
import { eq } from 'drizzle-orm';
import type { Actor } from '../audit/audit-log.js';
import { AuditService } from '../audit/audit.service.js';
import type { Database } from '../database/client.js';
import { DATABASE } from '../database/database.module.js';
import { mediaFiles } from '../database/schema/index.js';
import { ContentService } from '../content/content.service.js';
import { contentType } from '../content/content-types.js';
import { FILE_STORAGE, type FileStorage } from '../uploads/file-storage.js';
import {
  extensionOf,
  factsOf,
  mediaUrl,
  nameFrom,
  type FileFacts,
  type MediaKind,
} from './media-file.js';
import { optimisePhoto, type PhotoFormat } from './optimise-photo.js';
import { MediaRepository, type MediaQuery, type MediaRow } from './media.repository.js';

export interface MediaUse {
  label: string;
  href: string;
}

export type MediaOutcome =
  | { status: 'saved'; file: MediaRow }
  | { status: 'not-found' }
  | { status: 'invalid'; problem: string };

export const MAX_MEDIA_BYTES = 80 * 1024 * 1024;

const SUBJECT = 'media_file';

// What the change log keeps: enough to bring back an earlier file, since old files stay stored.
type MediaState = Pick<
  MediaRow,
  | 'name'
  | 'kind'
  | 'path'
  | 'contentType'
  | 'bytes'
  | 'width'
  | 'height'
  | 'sourceUrl'
  | 'updatedBy'
>;

const stateOf = (file: MediaRow): MediaState => ({
  name: file.name,
  kind: file.kind,
  path: file.path,
  contentType: file.contentType,
  bytes: file.bytes,
  width: file.width,
  height: file.height,
  sourceUrl: file.sourceUrl,
  updatedBy: file.updatedBy,
});

interface Stored {
  bytes: Buffer;
  contentType: string;
  width: number | null;
  height: number | null;
}

// Photos are shrunk and compressed before they are kept; PDFs are kept as they are. A photo
// that can't be opened, such as a damaged file, gives null.
async function storable(
  bytes: Buffer,
  facts: FileFacts,
  format?: PhotoFormat,
): Promise<Stored | null> {
  if (facts.kind !== 'photo') return { bytes, ...facts };
  return optimisePhoto(bytes, format).catch(() => null);
}

const UNREADABLE =
  "That photo couldn't be opened. It may be damaged: save it again as a JPEG or PNG and try once more.";

const KIND_TEXT: Record<MediaKind, string> = {
  photo: 'a JPEG, PNG or WebP photo',
  document: 'a PDF',
};

@Injectable()
export class MediaService implements OnModuleInit {
  constructor(
    private readonly files: MediaRepository,
    private readonly content: ContentService,
    private readonly audit: AuditService,
    @Inject(FILE_STORAGE) private readonly storage: FileStorage,
    @Inject(DATABASE) private readonly db: Database,
  ) {}

  onModuleInit() {
    this.audit.register<MediaState>({
      subject: SUBJECT,
      permission: 'uploads',
      current: async (executor, id) => {
        const [row] = await executor.select().from(mediaFiles).where(eq(mediaFiles.id, id));
        return row ? stateOf(row) : null;
      },
      restore: async (executor, id, state) => {
        if (!state) {
          const uses = await this.usedOn(id);
          if (uses.length > 0) return [`Still used on ${uses.map((use) => use.label).join(', ')}`];
          await executor.delete(mediaFiles).where(eq(mediaFiles.id, id));
          return [];
        }
        await executor
          .insert(mediaFiles)
          .values({ id, ...state })
          .onConflictDoUpdate({ target: mediaFiles.id, set: { ...state, updatedAt: new Date() } });
        return [];
      },
    });
  }

  private log(actor: Actor, id: string, before: MediaRow | null, after: MediaRow | null) {
    return this.audit.record(this.db, actor, {
      subject: SUBJECT,
      subjectId: id,
      label: `File: ${(after ?? before)?.name ?? id}`,
      before: before && stateOf(before),
      after: after && stateOf(after),
    });
  }

  list(query: MediaQuery) {
    return this.files.list(query);
  }

  find(id: string) {
    return this.files.find(id);
  }

  async add(
    bytes: Buffer,
    fileName: string | undefined,
    editor: Actor,
    { kind, sourceUrl, folderId }: { kind?: MediaKind; sourceUrl?: string; folderId?: string } = {},
  ): Promise<MediaOutcome> {
    const facts = factsOf(bytes);
    if (!facts || (kind && facts.kind !== kind)) {
      return {
        status: 'invalid',
        problem: `Choose ${kind ? KIND_TEXT[kind] : 'a photo or a PDF'}`,
      };
    }
    const kept = await storable(bytes, facts);
    if (!kept) return { status: 'invalid', problem: UNREADABLE };
    const path = `media/${randomUUID()}.${extensionOf(kept.contentType)}`;
    await this.storage.save(path, kept.bytes, kept.contentType);
    const file = await this.files.insert({
      name: nameFrom(fileName, facts.kind === 'photo' ? 'Photo' : 'Document'),
      kind: facts.kind,
      path,
      contentType: kept.contentType,
      bytes: kept.bytes.length,
      width: kept.width,
      height: kept.height,
      sourceUrl: sourceUrl ?? null,
      folderId: folderId ?? null,
      updatedBy: editor.name,
    });
    await this.log(editor, file.id, null, file);
    return { status: 'saved', file };
  }

  // The new file takes the old one's place everywhere, at the same address.
  async replace(id: string, bytes: Buffer, editor: Actor): Promise<MediaOutcome> {
    const current = await this.files.find(id);
    if (!current) return { status: 'not-found' };
    const facts = factsOf(bytes);
    if (!facts || facts.kind !== current.kind) {
      return { status: 'invalid', problem: `Replace it with ${KIND_TEXT[current.kind]}` };
    }
    // Kept in the current file's format, so its address stays exactly the same.
    const kept = await storable(bytes, facts, current.contentType as PhotoFormat);
    if (!kept) return { status: 'invalid', problem: UNREADABLE };
    const path = `media/${randomUUID()}.${extensionOf(kept.contentType)}`;
    await this.storage.save(path, kept.bytes, kept.contentType);
    const file = await this.files.update(id, {
      path,
      contentType: kept.contentType,
      bytes: kept.bytes.length,
      width: kept.width,
      height: kept.height,
      updatedBy: editor.name,
    });
    if (!file) return { status: 'not-found' };
    await this.log(editor, id, current, file);
    return { status: 'saved', file };
  }

  async rename(id: string, name: string, editor: Actor): Promise<MediaOutcome> {
    const before = await this.files.find(id);
    const file = before && (await this.files.update(id, { name, updatedBy: editor.name }));
    if (!before || !file) return { status: 'not-found' };
    await this.log(editor, id, before, file);
    return { status: 'saved', file };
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

  async remove(
    id: string,
    editor: Actor,
  ): Promise<MediaOutcome | { status: 'in-use'; uses: MediaUse[] }> {
    const file = await this.files.find(id);
    if (!file) return { status: 'not-found' };
    const uses = await this.usedOn(id);
    if (uses.length > 0) return { status: 'in-use', uses };
    await this.files.remove(id);
    await this.log(editor, id, file, null);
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
