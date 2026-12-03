import type { CatalogueProduct } from '../product.js';
import type { Cell, Sheet } from './xlsx-writer.js';

const MAX_OPTIONS = 3;
const META_PREFIX = 'Meta: wcpt_';

export interface CategoryRow {
  id: string;
  name: string;
  parentId: string | null;
}

const BASE_HEADINGS = [
  'Type',
  'SKU',
  'Name',
  'Published',
  'Short description',
  'Description',
  'Categories',
  'Parent',
  'Regular price',
  'Sale price',
  'Weight (kg)',
] as const;

const OPTION_HEADINGS = Array.from({ length: MAX_OPTIONS }, (_, index) => [
  `Attribute ${index + 1} name`,
  `Attribute ${index + 1} value(s)`,
]).flat();

const NOT_IMPORTED_HEADINGS = [
  'SKU',
  'Product name (product enrichment sheet)',
  "Why it isn't in the Products tab",
];

function categoryPaths(categories: CategoryRow[]): Map<string, string> {
  const byId = new Map(categories.map((category) => [category.id, category]));
  const pathOf = (category: CategoryRow, seen = new Set<string>()): string[] => {
    const parent = category.parentId ? byId.get(category.parentId) : undefined;
    if (!parent || seen.has(parent.id)) return [category.name];
    return [...pathOf(parent, seen.add(category.id)), category.name];
  };
  return new Map(categories.map((category) => [category.id, pathOf(category).join(' > ')]));
}

const pounds = (pence: number | null) => (pence === null ? null : pence / 100);
const prices = (variant: { pricePence: number | null; wasPricePence: number | null }) =>
  variant.wasPricePence === null
    ? { 'Regular price': pounds(variant.pricePence) }
    : { 'Regular price': pounds(variant.wasPricePence), 'Sale price': pounds(variant.pricePence) };
const optionTitles = (product: CatalogueProduct) =>
  product.options.slice(0, MAX_OPTIONS).map((option) => option.title);
const isSimple = (product: CatalogueProduct) =>
  product.variants.length === 1 && product.options.length === 0;

// The catalogue as the product master sheet, so it can be edited and uploaded back on the import page.
export function masterSheetExport(
  products: CatalogueProduct[],
  categories: CategoryRow[],
): Sheet[] {
  const paths = categoryPaths(categories);
  const metaKeys = [
    ...new Set(products.flatMap((product) => Object.keys(product.attributes))),
  ].sort();
  const headings = [
    ...BASE_HEADINGS,
    ...OPTION_HEADINGS,
    ...metaKeys.map((key) => `${META_PREFIX}${key}`),
  ];
  const row = (values: Partial<Record<string, Cell>>): Cell[] =>
    headings.map((heading) => values[heading] ?? null);

  const productRows: Cell[][] = [];
  const notImported: Cell[][] = [];

  for (const product of [...products].sort((a, b) => a.title.localeCompare(b.title))) {
    const withSku = product.variants.filter((variant) => variant.sku);
    for (const variant of product.variants.filter((variant) => !variant.sku)) {
      notImported.push([
        null,
        `${product.title} (${variant.title})`,
        'No SKU yet: add one in the admin first',
      ]);
    }
    if (withSku.length === 0) continue;

    const shared = {
      Name: product.title,
      Published: product.published ? '1' : '0',
      'Short description': product.subtitle,
      Description: product.description,
      Categories: product.categoryId ? (paths.get(product.categoryId) ?? null) : null,
      ...Object.fromEntries(
        metaKeys.map((key) => [`${META_PREFIX}${key}`, product.attributes[key] ?? null]),
      ),
    };

    if (isSimple(product)) {
      const [variant] = withSku;
      productRows.push(
        row({
          ...shared,
          Type: 'simple',
          SKU: variant?.sku,
          ...(variant && prices(variant)),
          'Weight (kg)': variant?.weightKg,
        }),
      );
      continue;
    }

    const parentSku = product.pimSku ?? `PRODUCT-${product.handle}`;
    const titles = optionTitles(product);
    productRows.push(
      row({
        ...shared,
        Type: 'variable',
        SKU: parentSku,
        ...Object.fromEntries(
          titles.flatMap((title, index) => [
            [`Attribute ${index + 1} name`, title],
            [
              `Attribute ${index + 1} value(s)`,
              product.options.find((option) => option.title === title)?.values.join(', ') ?? null,
            ],
          ]),
        ),
      }),
    );
    for (const variant of withSku) {
      productRows.push(
        row({
          Type: 'variation',
          SKU: variant.sku,
          Published: shared.Published,
          Parent: parentSku,
          ...prices(variant),
          'Weight (kg)': variant.weightKg,
          ...Object.fromEntries(
            titles.flatMap((title, index) => [
              [`Attribute ${index + 1} name`, title],
              [`Attribute ${index + 1} value(s)`, variant.options[title] ?? null],
            ]),
          ),
        }),
      );
    }
  }

  return [
    { name: 'Products', rows: [headings, ...productRows] },
    { name: 'Not imported', rows: [NOT_IMPORTED_HEADINGS, ...notImported] },
  ];
}
