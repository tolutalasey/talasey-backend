import type { Cell, Sheet } from '../export/xlsx-writer.js';

export const PAGE_WORDS = 'Page words';
export const CLEAR = '-';

type Words = Record<string, unknown>;

interface Column {
  heading: string;
  field: string;
  write: (value: unknown) => string | null;
  read: (text: string) => unknown;
}

const asText = (value: unknown) => (typeof value === 'string' && value.trim() ? value : null);
const asRows = (value: unknown): Record<string, unknown>[] =>
  Array.isArray(value) ? value.filter((row) => row && typeof row === 'object') : [];
const lines = (text: string) =>
  text
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);
const joined = (items: string[]) => (items.length > 0 ? items.join('\n') : null);
const field = (row: Record<string, unknown>, name: string) =>
  typeof row[name] === 'string' ? (row[name] as string).trim() : '';

// A pair on one line, like "jointing-compound: For the gaps between slabs".
const pairs = (
  first: string,
  second: string,
  separator: string,
): Omit<Column, 'heading' | 'field'> => ({
  write: (value) =>
    joined(asRows(value).map((row) => `${field(row, first)}${separator} ${field(row, second)}`)),
  read: (text) =>
    lines(text).map((line) => {
      const at = line.indexOf(separator.trim());
      return at < 0
        ? { [first]: line, [second]: '' }
        : {
            [first]: line.slice(0, at).trim(),
            [second]: line.slice(at + separator.trim().length).trim(),
          };
    }),
});

const plain: Omit<Column, 'heading' | 'field'> = { write: asText, read: (text) => text };
const list: Omit<Column, 'heading' | 'field'> = {
  write: (value) =>
    joined(Array.isArray(value) ? value.filter((item) => typeof item === 'string') : []),
  read: lines,
};

// Questions as "Q: …" then "A: …", with a blank line between them.
const questions: Omit<Column, 'heading' | 'field'> = {
  write: (value) =>
    asRows(value).length > 0
      ? asRows(value)
          .map((row) => `Q: ${field(row, 'question')}\nA: ${field(row, 'answer')}`)
          .join('\n\n')
      : null,
  read: (text) =>
    text
      .split(/\n\s*\n/)
      .map((block) => {
        const question = /^Q:\s*(.+)$/im.exec(block)?.[1]?.trim() ?? '';
        const answer = /^A:\s*([\s\S]+)$/im.exec(block)?.[1]?.trim() ?? '';
        return { question, answer };
      })
      .filter((row) => row.question || row.answer),
};

const COLUMNS: Column[] = [
  { heading: 'Features (one per line)', field: 'features', ...list },
  { heading: 'Warranty', field: 'warranty', ...plain },
  { heading: 'Installation', field: 'installation', ...plain },
  { heading: 'Care and maintenance', field: 'care', ...plain },
  { heading: 'Questions (Q: and A: lines)', field: 'faqs', ...questions },
  { heading: 'Sold as', field: 'soldAs', ...plain },
  { heading: 'Suits (one per line)', field: 'suits', ...list },
  {
    heading: 'You may also need (web address: why, one per line)',
    field: 'completeTheJob',
    ...pairs('handle', 'reason', ':'),
  },
  {
    heading: 'Documents (title | link, one per line)',
    field: 'documents',
    ...pairs('title', 'url', ' |'),
  },
];

const ADDRESS = 'Web address';
const NAME = 'Product';
const HEADINGS = [ADDRESS, NAME, ...COLUMNS.map((column) => column.heading)];

export interface PageWordsProduct {
  handle: string;
  title: string;
}

// One row per product: what its page says besides the name, prices and description.
export function pageWordsSheet(products: PageWordsProduct[], words: Map<string, Words>): Sheet {
  const rows: Cell[][] = [...products]
    .sort((a, b) => a.title.localeCompare(b.title))
    .map((product) => {
      const saved = words.get(product.handle) ?? {};
      return [
        product.handle,
        product.title,
        ...COLUMNS.map((column) => column.write(saved[column.field])),
      ];
    });
  return { name: PAGE_WORDS, rows: [HEADINGS, ...rows] };
}

export const READ_ME: Sheet = {
  name: 'Read me',
  rows: [
    ['How to use this sheet'],
    ['Products: names, prices, options and the description under each product name.'],
    [`${PAGE_WORDS}: the rest of each product page, one row per product.`],
    [`In ${PAGE_WORDS}, an empty cell leaves that part of the page as it is.`],
    [`To empty a part, type a single ${CLEAR} in its cell.`],
    ['Upload the sheet on the Import page in /admin. Check the report before applying it.'],
  ],
};

// The changes the sheet asks for, by product web address. Empty cells are left out.
export function pageWordsChanges(rows: Record<string, string | null>[]): Map<string, Words> {
  const changes = new Map<string, Words>();
  for (const row of rows) {
    const handle = row[ADDRESS]?.trim();
    if (!handle) continue;
    const change: Words = {};
    for (const column of COLUMNS) {
      const text = row[column.heading];
      if (!text) continue;
      change[column.field] = text.trim() === CLEAR ? null : column.read(text);
    }
    if (Object.keys(change).length > 0) changes.set(handle, change);
  }
  return changes;
}
