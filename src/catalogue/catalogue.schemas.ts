import { z } from 'zod';
import { OFFLINE_ACTIONS } from './product.js';
import { PAGE_TYPES } from './rules/page-types.js';
import { STOCK_MODES } from './rules/stock-mode.js';

const image = z.object({
  url: z.string(),
  alt: z.string(),
  width: z.number().int().positive().nullish(),
  height: z.number().int().positive().nullish(),
  shows: z
    .preprocess(
      // A single option, as sent before photos could show several, counts as a list of one.
      (value) => (value == null ? [] : Array.isArray(value) ? value : [value]),
      z.array(z.object({ option: z.string(), value: z.string() })),
    )
    .describe(
      'The options this photo shows, such as Colour: White and Colour: Grey; empty suits every option',
    ),
  size: z
    .string()
    .nullish()
    .describe('The size it shows, such as 1800 × 300 mm; empty suits every size'),
  finish: z.string().nullish().describe('The finish it shows; empty suits every finish'),
  colour: z.string().nullish().describe('The colour it shows; empty suits every colour'),
});
const option = z.object({
  title: z.string(),
  values: z.array(z.string()),
  swatches: z
    .record(z.string(), z.string())
    .optional()
    .describe('A small picture for each value, such as a colour, by value'),
});

export const storeVariantSchema = z.object({
  id: z.uuid(),
  title: z.string(),
  sku: z.string().nullable(),
  barcode: z.string().nullable(),
  options: z.record(z.string(), z.string()),
  pricePence: z.number().int().nullable().describe('Including VAT; null means not for sale yet'),
  wasPricePence: z
    .number()
    .int()
    .nullable()
    .describe('The price before a clearance markdown; null when it is not reduced'),
  stock: z.object({
    managed: z.boolean().describe('False means made to order: always available'),
    quantity: z.number().int().nullable(),
    backorder: z.boolean().describe('Made to order once the stock runs out'),
  }),
  coverageM2: z.number().nullable(),
  weightKg: z.number().nullable(),
  piecesPerPack: z.number().int().nullable(),
  thicknessMm: z.number().nullable(),
  thicknessMaxMm: z.number().nullable(),
  packContents: z.array(z.string()).describe('For a project pack: what comes in it'),
});

const measurementsSchema = z.object({
  unit: z.enum(['mm', 'cm']),
  dimensions: z.array(
    z.object({
      key: z.string(),
      label: z.string(),
      min: z.number(),
      max: z.number(),
      step: z.number(),
    }),
  ),
  choices: z.array(z.object({ name: z.string(), label: z.string(), answers: z.array(z.string()) })),
});

export const storeProductSchema = z.object({
  id: z.uuid(),
  handle: z.string(),
  title: z.string(),
  subtitle: z.string().nullable(),
  brand: z.string().nullable(),
  description: z.string().nullable(),
  thumbnail: z.string().nullable(),
  images: z.array(image),
  pageType: z.enum(PAGE_TYPES).nullable(),
  madeToMeasure: z.boolean(),
  sellOnline: z.boolean(),
  position: z.number().int().describe('Lower first when sorted by Recommended'),
  offlineAction: z.enum(OFFLINE_ACTIONS),
  measurements: measurementsSchema
    .nullable()
    .describe(
      'The sizes and choices a made-to-measure product asks for; the price formula stays private',
    ),
  leadTime: z.object({ minDays: z.number(), maxDays: z.number() }).nullable(),
  updatedAt: z.iso.datetime(),
  categories: z.array(z.object({ handle: z.string(), name: z.string() })),
  options: z.array(option),
  colourChoice: z
    .object({
      label: z.string(),
      option: z.string().nullable(),
      value: z.string().nullable(),
      required: z.boolean(),
    })
    .nullable(),
  variants: z.array(storeVariantSchema),
});

export const colourOfferSchema = z
  .object({
    required: z.boolean(),
    colours: z.array(
      z.object({
        id: z.uuid(),
        name: z.string(),
        hex: z.string(),
        photoUrl: z.string().nullable(),
      }),
    ),
  })
  .nullable();

export type StoreProduct = z.infer<typeof storeProductSchema>;
export type ColourOfferDto = z.infer<typeof colourOfferSchema>;

const variantInput = z.object({
  id: z.uuid().optional().describe('Leave out for a new option'),
  sku: z.string().trim().min(1).nullable(),
  title: z.string().trim(),
  options: z.record(z.string(), z.string()).default({}),
  pricePence: z.number().int().nullable(),
  wasPricePence: z.number().int().positive().nullable().default(null),
  weightKg: z.number().positive().nullable(),
  coverageM2: z.number().positive().nullable(),
  piecesPerPack: z.number().int().positive().nullable().default(null),
  thicknessMm: z.number().positive().nullable().default(null),
  thicknessMaxMm: z.number().positive().nullable().default(null),
  packContents: z.string().trim().nullable().default(null),
  stockQuantity: z.number().int().min(0).default(0),
  barcode: z.string().trim().min(1).nullable().default(null),
});

export const productInputSchema = z.object({
  handle: z.string().trim(),
  title: z.string().trim(),
  subtitle: z.string().trim().nullable(),
  description: z.string().nullable(),
  brand: z.string().trim().nullable(),
  published: z.boolean(),
  pageType: z.enum(PAGE_TYPES).nullable(),
  stockMode: z.enum(STOCK_MODES),
  leadTimeMinDays: z.number().int().nullable(),
  leadTimeMaxDays: z.number().int().nullable(),
  categoryId: z.uuid().nullable(),
  options: z.array(option),
  colourSetId: z.uuid().nullable(),
  colourOption: z.string().nullable(),
  colourOptionValue: z.string().nullable(),
  colourRequired: z.boolean(),
  colourLabel: z.string().nullable(),
  sellOnline: z.boolean().default(true),
  position: z.number().int().min(0).max(9999).default(0),
  offlineAction: z.enum(OFFLINE_ACTIONS).default('stockist'),
  bespoke: z.unknown().nullable(),
  variants: z.array(variantInput),
  images: z.array(image),
  colourImages: z.array(
    image
      .omit({ shows: true })
      .extend({ colourId: z.uuid(), size: z.string(), finish: z.string() }),
  ),
});

export const newProductSchema = z.object({
  title: z.string().trim().min(1),
  handle: z
    .string()
    .trim()
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)
    .optional(),
});

export const adminProductSchema = productInputSchema.extend({
  id: z.uuid(),
  attributes: z.record(z.string(), z.string()),
  pimSku: z.string().nullable(),
  updatedAt: z.iso.datetime(),
  variants: z.array(variantInput.extend({ id: z.uuid() })),
  problems: z.array(z.string()).describe('SKU checks for this product'),
});

export const productSummarySchema = z.object({
  id: z.uuid(),
  handle: z.string(),
  title: z.string(),
  published: z.boolean(),
  pageType: z.enum(PAGE_TYPES).nullable(),
  sellOnline: z.boolean(),
  categoryId: z.uuid().nullable(),
  variantCount: z.number().int(),
  skus: z.array(z.string()).describe("Every option's SKU, so staff can find a product by one"),
  priceFromPence: z.number().int().nullable(),
  unpriced: z.number().int(),
  reduced: z.number().int().describe('Options with a was price, shown as clearance'),
  thumbnail: z.string().nullable(),
  updatedAt: z.iso.datetime(),
});

export const bespokeTrialSchema = z.object({
  config: z.unknown().describe('The made-to-measure set-up being tried, saved or not'),
  dimensions: z.record(z.string(), z.number()),
  choices: z.record(z.string(), z.string()).describe('Choice short name → answer label'),
});

export const bespokeTrialResultSchema = z.discriminatedUnion('ok', [
  z.object({ ok: z.literal(true), pricePence: z.number().int() }),
  z.object({ ok: z.literal(false), problems: z.array(z.string()) }),
]);

export const productSearchSchema = z.object({ search: z.string().optional() });

export const categorySchema = z.object({
  id: z.uuid(),
  handle: z.string(),
  name: z.string(),
  parentId: z.uuid().nullable(),
});

export const categoryRowSchema = categorySchema.extend({
  products: z.number().int(),
  children: z.number().int(),
});

export const categoryInputSchema = z.object({
  name: z.string().max(80),
  parentId: z.uuid().nullable().default(null),
});

const colourInput = z.object({
  id: z.uuid().optional(),
  name: z.string().trim(),
  hex: z.string().trim(),
  photoUrl: z.string().nullable().default(null),
});

export const colourSetInputSchema = z.object({
  name: z.string().trim(),
  colours: z.array(colourInput),
});

export const colourSetSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  usedBy: z.number().int(),
  colours: z.array(colourInput.extend({ id: z.uuid() })),
});

export const skuProblemSchema = z.object({
  productId: z.uuid(),
  productTitle: z.string(),
  variantId: z.string().optional(),
  rule: z.enum(['missing-sku', 'duplicate-sku', 'colour-option', 'colour-in-sku', 'code-in-name']),
  message: z.string(),
});

export type ProductInput = z.infer<typeof productInputSchema>;
export type NewProduct = z.infer<typeof newProductSchema>;
export type AdminProduct = z.infer<typeof adminProductSchema>;
export type ColourSetInput = z.infer<typeof colourSetInputSchema>;
