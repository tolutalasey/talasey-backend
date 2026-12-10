import { Injectable } from '@nestjs/common';
import type { Actor } from '../audit/audit-log.js';
import { mediaUrl } from '../media/media-file.js';
import { MediaService } from '../media/media.service.js';
import { MediaRepository } from '../media/media.repository.js';
import { ColourSetRepository } from './colour-sets/colour-set.repository.js';
import type { CatalogueProduct } from './product.js';
import { ProductAdminService } from './product-admin.service.js';
import { ProductRepository } from './product.repository.js';
import { readPhotoName } from './product-photos.js';

export type PhotoOutcome =
  | {
      status: 'added' | 'already-there';
      product: string;
      size: string | null;
      finish: string | null;
      colour: string | null;
    }
  | { status: 'no-match'; problem: string };

// Puts a photo on the product its file name points to, tagged with the size, finish and colour
// it shows, so the product page shows it when a shopper picks those.
@Injectable()
export class ProductPhotosService {
  constructor(
    private readonly products: ProductRepository,
    private readonly admin: ProductAdminService,
    private readonly colourSets: ColourSetRepository,
    private readonly media: MediaService,
    private readonly files: MediaRepository,
  ) {}

  async addByName(bytes: Buffer, fileName: string, actor: Actor): Promise<PhotoOutcome> {
    const named = readPhotoName(fileName);
    if (!named) return { status: 'no-match', problem: 'The name does not say the size and finish' };
    const product = productWithCode(await this.products.all(), named.code);
    if (!product)
      return { status: 'no-match', problem: `No product has SKUs starting ${named.code}` };

    const colour = named.ral ? await this.colourFor(product, named.ral) : null;
    if (named.ral && !colour) {
      return {
        status: 'no-match',
        problem: `${product.title} has no ${named.ral} in its colour set`,
      };
    }

    const source = `file:${fileName}`;
    const existing = await this.files.findBySource(source);
    const stored =
      existing ??
      (await this.media.add(bytes, fileName, actor, { kind: 'photo', sourceUrl: source }));
    const file = 'status' in stored ? (stored.status === 'saved' ? stored.file : null) : stored;
    if (!file) return { status: 'no-match', problem: 'Not a JPEG, PNG or WebP photo' };

    const url = mediaUrl(file);
    const { size, finish } = named;
    const tags = { product: product.title, size, finish, colour };
    if (product.images.some((image) => image.url === url))
      return { status: 'already-there', ...tags };

    const saved = await this.admin.addPhoto(
      product.id,
      {
        url,
        alt: altText(product.title, size, colour ?? finish, named.scene, named.lead),
        width: file.width,
        height: file.height,
        size,
        finish,
        colour,
        shows: [],
      },
      actor,
    );
    return saved.status === 'saved'
      ? { status: 'added', ...tags }
      : { status: 'no-match', problem: `${product.title} could not be saved` };
  }

  // The colour in the product's colour set with this RAL number in its name.
  private async colourFor(product: CatalogueProduct, ral: string): Promise<string | null> {
    if (!product.colourSetId) return null;
    const set = await this.colourSets.find(product.colourSetId);
    const digits = ral.replace(/\D/g, '');
    return (
      set?.colours.find((colour) => colour.name.replace(/\D/g, '').includes(digits))?.name ?? null
    );
  }
}

// The product whose SKUs start with this code followed by a size, such as SCRDR1800-300C.
function productWithCode(all: CatalogueProduct[], code: string) {
  const sku = new RegExp(`^${code}\\d`, 'i');
  return all.find((product) => product.variants.some((variant) => sku.test(variant.sku ?? '')));
}

function altText(
  title: string,
  size: string | null,
  look: string | null,
  scene: string | null,
  lead: boolean,
) {
  if (lead) return `${title} in a garden`;
  return [title, size, look].filter(Boolean).join(', ') + (scene ? `, against ${scene}` : '');
}
