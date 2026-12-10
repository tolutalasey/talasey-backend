import type { PageType } from './rules/page-types.js';
import type { StockMode } from './rules/stock-mode.js';

export interface VariantState {
  id: string;
  sku: string | null;
  title: string;
  options: Record<string, string>;
  pricePence: number | null;
  wasPricePence: number | null;
  weightKg: number | null;
  coverageM2: number | null;
  piecesPerPack: number | null;
  thicknessMm: number | null;
  // Set when the thickness varies, such as 8–12 mm: thicknessMm is then the thinnest.
  thicknessMaxMm: number | null;
  packContents: string | null;
  stockQuantity: number;
  barcode: string | null;
}

export interface ImageShows {
  option: string;
  value: string;
}

export interface ImageState {
  url: string;
  alt: string;
  width?: number | null;
  height?: number | null;
  // Empty suits every option; with several, it shows when any of them is picked.
  shows: ImageShows[];
  size?: string | null;
  finish?: string | null;
  colour?: string | null;
}

export interface ColourImageState {
  url: string;
  alt: string;
  colourId: string;
  size: string;
  finish: string;
}

// What a product that isn't sold online offers instead of the basket.
export const OFFLINE_ACTIONS = ['stockist', 'installer', 'showroom'] as const;
export type OfflineAction = (typeof OFFLINE_ACTIONS)[number];

// Everything about one product, as edited in the admin, written to the audit log and restored.
export interface ProductState {
  handle: string;
  title: string;
  subtitle: string | null;
  description: string | null;
  brand: string | null;
  published: boolean;
  pageType: PageType | null;
  stockMode: StockMode;
  leadTimeMinDays: number | null;
  leadTimeMaxDays: number | null;
  categoryId: string | null;
  options: { title: string; values: string[]; swatches?: Record<string, string> }[];
  colourSetId: string | null;
  colourOption: string | null;
  colourOptionValue: string | null;
  colourRequired: boolean;
  colourLabel: string | null;
  sellOnline: boolean;
  position: number;
  offlineAction: OfflineAction;
  bespoke: unknown;
  attributes: Record<string, string>;
  pimSku: string | null;
  variants: VariantState[];
  images: ImageState[];
  colourImages: ColourImageState[];
}

export interface ProductSummary {
  id: string;
  handle: string;
  title: string;
  published: boolean;
  pageType: PageType | null;
  sellOnline: boolean;
  categoryId: string | null;
  variantCount: number;
  skus: string[];
  priceFromPence: number | null;
  unpriced: number;
  reduced: number;
  thumbnail: string | null;
  updatedAt: Date;
}

export interface CatalogueProduct extends ProductState {
  id: string;
  updatedAt: Date;
  category: { handle: string; name: string } | null;
}
