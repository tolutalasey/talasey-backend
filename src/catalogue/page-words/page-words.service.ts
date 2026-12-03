import { isDeepStrictEqual } from 'node:util';
import { Injectable } from '@nestjs/common';
import { ContentService, type Editor } from '../../content/content.service.js';
import type { CatalogueProduct } from '../product.js';
import type { PimProduct } from '../import/pim-source.js';

const EXTRAS = 'product-extras';

type Words = Record<string, unknown>;

export interface PageWordsResult {
  changed: number;
  unknown: string[];
  problems: string[];
}

const skusOf = (product: CatalogueProduct) => [
  ...(product.pimSku ? [product.pimSku] : []),
  ...product.variants.flatMap((variant) => (variant.sku ? [variant.sku] : [])),
];

// Each product's page words, kept in /content as its "Product extras".
@Injectable()
export class PageWordsService {
  constructor(private readonly content: ContentService) {}

  async saved(): Promise<Map<string, Words>> {
    const documents = await this.content.list(EXTRAS);
    return new Map(
      documents.map((document) => [document.key, document.published ?? document.draft]),
    );
  }

  // The description shoppers see: the page's own words when it has them.
  withPageDescriptions(products: CatalogueProduct[], words: Map<string, Words>) {
    return products.map((product) => {
      const own = words.get(product.handle)?.description;
      return typeof own === 'string' && own.trim() ? { ...product, description: own } : product;
    });
  }

  // The sheet's description wins over a page's own words, so editing it in Products is enough.
  descriptionChanges(
    imported: PimProduct[],
    products: CatalogueProduct[],
    words: Map<string, Words>,
  ): Map<string, Words> {
    const bySku = new Map(
      products.flatMap((product) => skusOf(product).map((sku) => [sku, product])),
    );
    const changes = new Map<string, Words>();
    for (const item of imported) {
      const product =
        bySku.get(item.sku) ?? item.variants.map((variant) => bySku.get(variant.sku)).find(Boolean);
      const own = product && words.get(product.handle)?.description;
      if (
        product &&
        typeof own === 'string' &&
        own.trim() &&
        item.description &&
        own !== item.description
      ) {
        changes.set(product.handle, { description: item.description });
      }
    }
    return changes;
  }

  async apply(
    changes: Map<string, Words>,
    handles: Set<string>,
    editor: Editor,
    dryRun: boolean,
  ): Promise<PageWordsResult> {
    const documents = new Map(
      (await this.content.list(EXTRAS)).map((document) => [document.key, document]),
    );
    const result: PageWordsResult = { changed: 0, unknown: [], problems: [] };

    for (const [handle, change] of changes) {
      if (!handles.has(handle)) {
        result.unknown.push(handle);
        continue;
      }
      const document = documents.get(handle);
      const current: Words = document?.draft ?? { product: handle };
      const cleared = new Set(
        Object.entries(change).flatMap(([field, value]) => (value === null ? [field] : [])),
      );
      const next: Words = Object.fromEntries(
        Object.entries({ ...current, ...change, product: handle }).filter(
          ([field]) => !cleared.has(field),
        ),
      );
      if (isDeepStrictEqual(next, current)) continue;
      result.changed++;
      if (dryRun) continue;

      const saved = document
        ? await this.content.saveDraft(document.id, next, editor)
        : await this.content.create(EXTRAS, next, editor);
      if (saved.status !== 'saved') {
        result.problems.push(`${handle}: ${problemText(saved)}`);
        continue;
      }
      const published = await this.content.publish(saved.document.id, editor);
      if (published.status !== 'saved')
        result.problems.push(`${handle}: ${problemText(published)}`);
    }
    return result;
  }
}

function problemText(
  result: Exclude<Awaited<ReturnType<ContentService['publish']>>, { status: 'saved' }>,
) {
  switch (result.status) {
    case 'not-found':
      return 'not found';
    case 'not-allowed':
      return result.problem;
    case 'invalid':
      return result.problems.join('; ');
  }
}

export const pageWordsReport = (result: PageWordsResult, dryRun: boolean): string[] => [
  '',
  'Page words',
  `  ${dryRun ? 'Would change' : 'Changed'}: ${result.changed} product pages`,
  ...(result.unknown.length > 0
    ? [`  Not in the shop, so skipped: ${result.unknown.join(', ')}`]
    : []),
  ...(result.problems.length > 0
    ? ['  Saved as drafts, not live yet:', ...result.problems.map((problem) => `    ${problem}`)]
    : []),
];
