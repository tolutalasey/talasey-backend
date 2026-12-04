export interface FolderLink {
  id: string;
  name: string;
  parentId: string | null;
}

const sameName = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

export function nameTaken(
  folders: FolderLink[],
  name: string,
  parentId: string | null,
  except?: string,
): boolean {
  return folders.some(
    (folder) => folder.id !== except && folder.parentId === parentId && sameName(folder.name, name),
  );
}

// True when the folder would end up inside itself.
export function insideItself(folders: FolderLink[], id: string, parentId: string | null): boolean {
  const parents = new Map(folders.map((folder) => [folder.id, folder.parentId]));
  for (let at = parentId; at; at = parents.get(at) ?? null) {
    if (at === id) return true;
  }
  return false;
}
