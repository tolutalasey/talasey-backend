import { describe, expect, it } from 'vitest';
import { readPhotoName } from './product-photos.js';

describe('readPhotoName', () => {
  it('reads a steel finish photo against a wall', () => {
    expect(
      readPhotoName('FTSCRDR1800-300C_Deco_Radiance_1800x300_Corten_Exposed_Brick.jpg'),
    ).toEqual({
      code: 'SCRDR',
      lead: false,
      size: '1800 × 300 mm',
      finish: 'Weathered Steel',
      ral: null,
      scene: 'exposed brick',
    });
  });

  it('reads the RAL colour of a powder coated cut-out', () => {
    expect(readPhotoName('FTSCRD1800-600_Dahlia_1800x600_RAL7032_Pebble_Grey.png')).toEqual({
      code: 'SCRD',
      lead: false,
      size: '1800 × 600 mm',
      finish: 'Powder Coated',
      ral: 'RAL 7032',
      scene: null,
    });
  });

  it('keeps a white colour apart from a white render wall', () => {
    expect(
      readPhotoName('FTSCRCB1800-600_Clematis_Burst_1800x600_RAL9010_Pure_White_White_Render.jpg'),
    ).toMatchObject({ ral: 'RAL 9010', scene: 'white render' });
  });

  it('reads galvanised steel', () => {
    expect(readPhotoName('FTSCRBE1800-900MS_Baroque_Emblem_1800x900_Mild_Steel.png')).toMatchObject(
      { code: 'SCRBE', finish: 'Galvanised Steel', scene: null },
    );
  });

  it('reads a lead photo', () => {
    expect(readPhotoName('FTSCRDR_Deco_Radiance_Category_Hero.jpg')).toMatchObject({
      code: 'SCRDR',
      lead: true,
    });
  });
});
