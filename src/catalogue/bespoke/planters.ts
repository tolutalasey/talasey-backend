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
// them in the formula on the pricing page. Each calculator sets its own retail margin.
const settings = (margin: number) => `STEEL_TONNE = 1100;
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
MARGIN = ${margin};
VAT = 20;
COAT_RATE = 26.11;
COATER_TRIP = 100;
COATER_SHARE = 10;
COAT_SIDES = 1;
PALLET_DELIVERY = 50;
PALLET = 6;
WRAP = 5;`;

// The shared part: one planter on its own pallet, priced at retail inc VAT. Each shape sets
// AREA (m² to coat), BUY_KG (steel bought, offcuts included), WELD_M (metres of weld), SIZE
// (the measurements its labour times grow with) and LONGEST.
const costing = `TONNE = if(FIN > 2.5, CORTEN_TONNE, STEEL_TONNE);
STEEL = BUY_KG * TONNE / 1000 + FEET * FEET_MATERIAL + PLATE_MATERIAL;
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
  formula: `${settings(44)}
AREA = (2 * (W + D) * (H + FLANGE) + W * D) / 1000000;
BUY_KG = AREA * (1 + OFFCUTS / 100) * THICKNESS * 7.85;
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
  formula: `${settings(44)}
PERIMETER = 2 * (W + L);
AREA = (PERIMETER * (H + FLANGE) + W * D + (L - D) * D) / 1000000;
BUY_KG = AREA * (1 + OFFCUTS / 100) * THICKNESS * 7.85;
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

// Round: one rolled side with a top flange, and a disc base cut from a square blank. Audra's
// round calculator (Dec 2026) sells at a 48% margin.
export const orta = bespokeConfigSchema.parse({
  unit: 'mm',
  formula: `${settings(48)}
SIDE = 3.14159265 * W * (H + FLANGE) / 1000000;
AREA = SIDE + 3.14159265 * W * W / 4 / 1000000;
BUY_KG = (SIDE * (1 + OFFCUTS / 100) + W * W / 1000000) * THICKNESS * 7.85;
WELD_M = (H + FLANGE + 3.14159265 * W) / 1000;
SIZE = 2 * W + H;
LONGEST = W;
${costing}`,
  dimensions: {
    W: { label: 'Diameter', min: 100, max: 2500, step: 1 },
    H: { label: 'Height', min: 100, max: 2500, step: 1 },
  },
  choices,
});
