import { Injectable } from '@nestjs/common';
import type { Actor } from '../audit/audit-log.js';
import { insideItself, nameTaken } from './media-folders.js';
import { MediaFoldersRepository, type FolderRow } from './media-folders.repository.js';
import { MediaRepository } from './media.repository.js';

export interface FolderSummary extends FolderRow {
  files: number;
  folders: number;
}

export type FolderOutcome =
  | { status: 'saved'; folder: FolderRow }
  | { status: 'not-found' }
  | { status: 'invalid'; problem: string };

export interface FolderChange {
  name?: string;
  parentId?: string | null;
}

@Injectable()
export class MediaFoldersService {
  constructor(
    private readonly folders: MediaFoldersRepository,
    private readonly files: MediaRepository,
  ) {}

  async list(): Promise<FolderSummary[]> {
    const [folders, files] = await Promise.all([this.folders.all(), this.folders.fileCounts()]);
    return folders.map((folder) => ({
      ...folder,
      files: files.get(folder.id) ?? 0,
      folders: folders.filter((each) => each.parentId === folder.id).length,
    }));
  }

  async create(name: string, parentId: string | null, editor: Actor): Promise<FolderOutcome> {
    const folders = await this.folders.all();
    if (parentId && !folders.some((folder) => folder.id === parentId))
      return { status: 'not-found' };
    if (nameTaken(folders, name, parentId)) return taken(name);
    return {
      status: 'saved',
      folder: await this.folders.insert({ name, parentId, updatedBy: editor.name }),
    };
  }

  async update(id: string, change: FolderChange, editor: Actor): Promise<FolderOutcome> {
    const folders = await this.folders.all();
    const current = folders.find((folder) => folder.id === id);
    if (!current) return { status: 'not-found' };
    const name = change.name ?? current.name;
    const parentId = change.parentId === undefined ? current.parentId : change.parentId;
    if (parentId && !folders.some((folder) => folder.id === parentId))
      return { status: 'not-found' };
    if (insideItself(folders, id, parentId)) {
      return { status: 'invalid', problem: 'A folder cannot go inside itself' };
    }
    if (nameTaken(folders, name, parentId, id)) return taken(name);
    const folder = await this.folders.update(id, { name, parentId, updatedBy: editor.name });
    return folder ? { status: 'saved', folder } : { status: 'not-found' };
  }

  async remove(id: string): Promise<FolderOutcome> {
    const folders = await this.list();
    const folder = folders.find((each) => each.id === id);
    if (!folder) return { status: 'not-found' };
    if (folder.files > 0 || folder.folders > 0) {
      return { status: 'invalid', problem: 'Move everything out of the folder before deleting it' };
    }
    await this.folders.remove(id);
    return { status: 'saved', folder };
  }

  async moveFiles(ids: string[], folderId: string | null) {
    if (folderId && !(await this.folders.find(folderId))) return null;
    return this.files.moveTo(ids, folderId);
  }
}

const taken = (name: string): FolderOutcome => ({
  status: 'invalid',
  problem: `There is already a folder called "${name}" here`,
});
