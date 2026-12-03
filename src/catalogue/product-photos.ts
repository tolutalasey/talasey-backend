// Reads what a photo shows from its file name, in the form the photo studio uses:
// FTSCRDR1800-300C_Deco_Radiance_1800x300_Corten_Exposed_Brick.jpg, or for a product's lead
// photo FTSCRDR_Deco_Radiance_Category_Hero.jpg.

export interface NamedPhoto {
  // The start every SKU of the product shares, such as SCRDR.
  code: string;
  lead: boolean;
  size: string | null;
  finish: string | null;
  // RAL 7032, as written in the name.
  ral: string | null;
  // Where the photo was taken, such as exposed brick.
  scene: string | null;
}

const FINISHES: Record<string, string> = {
  corten: 'Weathered Steel',
  mild_steel: 'Galvanised Steel',
  ral: 'Powder Coated',
};

const LOOK =
  /_(\d{3,4})x(\d{3,4})_(corten|mild_steel|ral\d{4}(?:_[a-z]+)+?)(?:_(painted_brick|exposed_brick|white_render))?$/i;

export function readPhotoName(fileName: string): NamedPhoto | null {
  const base = fileName.replace(/\.[a-z0-9]+$/i, '');
  const code = /^(?:FT)?([A-Z]+)/i.exec(base)?.[1]?.toUpperCase();
  if (!code) return null;
  if (/_category_hero$/i.test(base)) {
    return { code, lead: true, size: null, finish: null, ral: null, scene: null };
  }
  const look = LOOK.exec(base);
  if (!look) return null;
  const [, width, height, finishWords = '', scene] = look;
  const ral = /^ral(\d{4})/i.exec(finishWords)?.[1];
  return {
    code,
    lead: false,
    size: `${width} × ${height} mm`,
    finish: FINISHES[ral ? 'ral' : finishWords.toLowerCase()] ?? null,
    ral: ral ? `RAL ${ral}` : null,
    scene: scene ? scene.replace(/_/g, ' ').toLowerCase() : null,
  };
}
