import { bespokeConfigSchema } from './pricing.js';

const choices = [
  {
    label: 'Finish',
    name: 'FIN',
    answers: [
      { label: 'Weathered steel', value: 1 },
      { label: 'Powder coated', value: 2 },
      { label: 'Corten', value: 3 },
    ],
  },
  {
    label: 'Feet',
    name: 'FEET',
    answers: [
      { label: 'No', value: 0 },
      { label: 'Yes', value: 1 },
    ],
  },
  {
    label: 'Drainage holes',
    name: 'HOLES',
    answers: [
      { label: 'Yes', value: 1 },
      { label: 'No', value: 0 },
    ],
  },
];

// The workshop settings from Amy's planter calculators (Dec 2026), named so staff can change
// them in the formula on the pricing page.
const settings = `STEEL_TONNE = 1100;
CORTEN_TONNE = 2200;
THICKNESS = 3;
FLANGE = 25;
OFFCUTS = 10;
FEET_MATERIAL = 10;
PLATE_MATERIAL = 4;
WELD_RATE = 2.85;
ELECTRICITY_PENCE = 26;
MACHINE_KW = 3;
LABOUR_RATE = 25;
T_SELECT = 10;
T_MARK = 5;
T_CUT = 10;
T_FLANGE = 5;
T_ASSEMBLY = 20;
T_GRIND = 10;
T_PLATE = 10;
T_FEET = 20;
T_HOLE_1 = 10;
T_HOLE_2 = 15;
SCALE = 100;
MARGIN = 44;
VAT = 20;
COAT_RATE = 26.11;
COATER_TRIP = 100;
COATER_SHARE = 10;
COAT_SIDES = 1;
PALLET_DELIVERY = 50;
PALLET = 6;
WRAP = 5;`;

// The shared part: one planter on its own pallet, priced at retail inc VAT. Each shape sets
// AREA (m²), WELD_M (metres of weld), SIZE (the lengths and height added up) and LONGEST.
const costing = `KG = AREA * THICKNESS * 7.85;
TONNE = if(FIN > 2.5, CORTEN_TONNE, STEEL_TONNE);
STEEL = KG * (1 + OFFCUTS / 100) * TONNE / 1000 + FEET * FEET_MATERIAL + PLATE_MATERIAL;
WELD = WELD_M * WELD_RATE;
K = 1 + (max(1, SIZE / 900) - 1) * SCALE / 100;
HOLE = HOLES * if(LONGEST > 1000, T_HOLE_2, T_HOLE_1);
MINUTES = T_SELECT + (T_MARK + T_CUT + T_FLANGE + T_ASSEMBLY + T_GRIND) * K + HOLE + FEET * T_FEET + T_PLATE;
MACHINE = (T_CUT + T_FLANGE + T_GRIND) * K + HOLE + FEET * T_FEET;
LABOUR = MINUTES / 60 * LABOUR_RATE;
POWER = MACHINE / 60 * MACHINE_KW * ELECTRICITY_PENCE / 100;
DELIVERY = PALLET_DELIVERY + PALLET + WRAP;
COATED = if(FIN > 1.5, FIN < 2.5, 0);
COATING = COATED * (AREA * COAT_SIDES * COAT_RATE + COATER_TRIP / COATER_SHARE);
COST = STEEL + WELD + LABOUR + POWER + DELIVERY + COATING;
COST / (1 - MARGIN / 100) * (1 + VAT / 100)`;

// Rectangular: four sides with a top flange, and a base.
export const sienna = bespokeConfigSchema.parse({
  unit: 'mm',
  formula: `${settings}
AREA = (2 * (W + D) * (H + FLANGE) + W * D) / 1000000;
WELD_M = (4 * H + 2 * (W + D) + 4 * FLANGE) / 1000;
SIZE = W + D + H;
LONGEST = max(W, D);
${costing}`,
  dimensions: {
    W: { label: 'Length', min: 400, max: 2500, step: 1 },
    D: { label: 'Width', min: 300, max: 2500, step: 1 },
    H: { label: 'Height', min: 300, max: 2500, step: 1 },
  },
  choices,
});

// L-shaped: six sides with a top flange, and an L-shaped base. Both arms are D wide.
export const linea = bespokeConfigSchema.parse({
  unit: 'mm',
  formula: `${settings}
PERIMETER = 2 * (W + L);
AREA = (PERIMETER * (H + FLANGE) + W * D + (L - D) * D) / 1000000;
WELD_M = (6 * H + PERIMETER + 6 * FLANGE) / 1000;
SIZE = W + L + H;
LONGEST = max(W, L);
${costing}`,
  dimensions: {
    W: { label: 'Length 1', min: 600, max: 2500, step: 1 },
    L: { label: 'Length 2', min: 600, max: 2500, step: 1 },
    D: { label: 'Width', min: 300, max: 2500, step: 1 },
    H: { label: 'Height', min: 300, max: 2500, step: 1 },
  },
  choices,
});
