import { describe, expect, it } from 'vitest';
import { insideItself, nameTaken } from './media-folders.js';

const folders = [
  { id: 'a', name: 'Pergolas', parentId: null },
  { id: 'b', name: 'Prestige', parentId: 'a' },
  { id: 'c', name: 'Origin', parentId: 'a' },
];

describe('media folders', () => {
  it('finds a name already used beside it, ignoring case', () => {
    expect(nameTaken(folders, ' prestige ', 'a')).toBe(true);
    expect(nameTaken(folders, 'Prestige', null)).toBe(false);
    expect(nameTaken(folders, 'Prestige', 'a', 'b')).toBe(false);
  });

  it('stops a folder going inside itself', () => {
    expect(insideItself(folders, 'a', 'b')).toBe(true);
    expect(insideItself(folders, 'a', 'a')).toBe(true);
    expect(insideItself(folders, 'b', 'c')).toBe(false);
    expect(insideItself(folders, 'b', null)).toBe(false);
  });
});
