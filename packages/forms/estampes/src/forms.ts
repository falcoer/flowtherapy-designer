import type { ChildDef, PatternDef } from '@ftd/engine-patterns/pattern';
import type { Allure, ShapeModule } from '@ftd/engine-patterns/shape-module';

/*
 * Formes écrites en patterns (pattern.ts) : ce sont des données, pas du code. Une vague d'estampe et une plume, deux familles
 * sans rapport, le même moteur que l'écume des vagues en ligne. Chaque niveau de détail (`detail`) ajoute un étage :
 * un enfant `when: 'detail >= n'` ne se pose qu'à partir de ce niveau.
 */

export type FormModule = ShapeModule & { allure?: Allure };

/** Le profil de la vague d'estampe : de combien elle a tourné à la place `x` de sa longueur (dos creusé, puis lèvre qui déferle). */
const PROFIL = '-55*smooth(x/0.4) + (220 + 70*enroulement + 50*alea*(r3 - 0.5) + 12*sin(2*PI*time))*max(0, (x - 0.35)/0.65)**1.3';

/** Une bande de la nappe d'eau : sa profondeur et son épaisseur (parts de la profondeur), qui ondulent d'un bord à l'autre. */
const groundBand = (at: number, ja: number, wd: number, jw: number, k: number) => ({
  band: {
    n: 64,
    s: 'tot*k/N',
    vars: [
      ['x', 'k/N'],
      ['c', `${at} + ${ja}*alea*wave(x, seed + ${k})`],
      ['hw', `(${wd} + ${jw}*alea*wave(x, seed + ${k + 1}))/2`],
    ] as const,
    a: ['px', 'py + max(0, c - hw)*depth'] as const,
    b: ['px', 'py + min(1, c + hw)*depth'] as const,
    piece: 'bandes',
    under: true,
  },
});

/**
 * Vague d'estampe, façon Kanagawa. La vague est un rouleau : un tube qui se creuse. Un seul profil (le dos se redresse, puis
 * la lèvre bascule et s'enroule sur elle-même), et ses bandes en sont les lignes, du pied jusqu'au cœur du rouleau :
 * irrégulières, chacune ondule et change d'épaisseur en route. L'écume naît du mouvement : rien au pied, puis elle s'épaissit
 * le long du bord à mesure que la vague bascule. Des griffes d'écume (de petites vagues, le même geste en plus court) partent
 * du bord vers l'avant, des gouttes s'en détachent, et au détail le plus fin chaque griffe en porte une autre.
 * La nappe d'eau porte ses propres bandes : elles courent sous la surface d'un bord à l'autre et relient les vagues.
 */
const lame: PatternDef = {
  id: 'lame',
  name: 'Lame',
  args: ['size', 'angle', 'k'],
  vars: [['r3', 'rnd']],
  shapes: [
    {
      piece: 'eau',
      limb: {
        size: 'size',
        angle: 'angle',
        width: 0.36,
        turn: PROFIL,
        taper: 1,
        foot: 0.15,
        root: 0.04,
        bands: [
          { at: '-0.6 + 0.1*alea*wave(x, seed + 7*k + 1)', width: '0.26 + 0.14*alea*wave(x, seed + 7*k + 2)', from: 0.03, to: 0.97, piece: 'bandes' },
          { at: '-0.1 + 0.1*alea*wave(x, seed + 7*k + 3)', width: '0.24 + 0.14*alea*wave(x, seed + 7*k + 4)', from: 0.02, to: 0.95, piece: 'bandes' },
          { at: '0.38 + 0.08*alea*wave(x, seed + 7*k + 5)', width: '0.22 + 0.12*alea*wave(x, seed + 7*k + 6)', from: 0.02, to: 0.92, piece: 'bandes' },
          { at: 1, width: '(0.3 + 1.8*ecume)*smooth((x - 0.3)/0.6)*(1 + 0.35*alea*wave(x, seed + 7*k))', from: 0.3, to: 1, piece: 'ecume' },
        ],
      },
    },
  ],
  children: [
    // les griffes naissent avec l'écume : nulles là où elle commence, de plus en plus grandes vers la lèvre, jamais au même pas
    {
      when: 'detail >= 2',
      pattern: 'griffe',
      n: 'round(6 + 10*ecume)',
      vars: [
        ['q1', 'rnd'],
        ['q2', 'rnd'],
        ['q3', 'rnd'],
      ],
      on: { from: 0.42, to: 0.99, side: 'out', shift: '(0.3 + 0.9*alea)*gap*(q3 - 0.5)', lift: '-0.08*size' },
      args: { size: 'L*(0.04 + 0.14*griffes)*smooth((s - 0.38)/0.5)*min(1, 14*W/L)*(1 + 1.2*alea*(q1 - 0.5))', angle: '50 - 15*u + 20*alea*(q2 - 0.5)' },
      keep: 'size >= 0.02',
    },
    // des gouttes détachées, devant tout
    {
      when: 'detail >= 3',
      pattern: 'goutte',
      n: 'round(6*ecume)',
      vars: [
        ['q1', 'rnd'],
        ['q2', 'rnd'],
        ['q3', 'rnd'],
      ],
      on: { from: 0.6, to: 0.95, side: 'out', shift: 'gap*(q3 - 0.5)', lift: '(2 + 7*q2)*size' },
      args: { size: 'L*(0.012 + 0.014*q1)' },
      keep: 'size >= 0.02',
      layer: 11,
    },
  ],
};

const griffe: PatternDef = {
  id: 'griffe',
  name: "Griffe d'écume",
  args: ['size', 'angle'],
  vars: [['r2', 'rnd']],
  // une griffe d'écume est une petite vague : elle se creuse puis bascule vers l'avant, en plus court
  shapes: [{ piece: 'ecume', limb: { size: 'size', angle: 'angle', width: 0.55, turn: '-25*smooth(x/0.3) + (110 + 40*r2)*x**1.4', taper: 0.85, root: 0.12 } }],
  // griffe sur griffe : le pattern se rappelle lui-même jusqu'à la taille minimale
  children: [{ when: 'detail >= 4', pattern: 'griffe', on: { from: 0.45, to: 0.45, side: 'out', lift: '-0.1*size' }, args: { size: 'L*0.45', angle: 40 }, keep: 'size >= 0.02' }],
};

const goutte: PatternDef = {
  id: 'goutte',
  name: "Goutte d'écume",
  args: ['size'],
  shapes: [{ piece: 'ecume', circle: ['px + nx*size/2', 'py + ny*size/2', 'size/2'], seg: 14 }],
};

export const vagueEstampe: FormModule = {
  id: 'vagueEstampe',
  name: "Vague d'estampe",
  allure: 'houle',
  params: [
    { key: 'vagues', name: 'Vagues', min: 1, max: 6, def: 2, step: 1 },
    { key: 'hauteur', name: 'Hauteur', min: 0.2, max: 1, def: 0.7 },
    { key: 'enroulement', name: 'Enroulement', min: 0, max: 1, def: 0.65 },
    { key: 'ecume', name: 'Écume', min: 0, max: 1, def: 0.6 },
    { key: 'griffes', name: 'Griffes', title: 'Longueur des griffes d’écume', min: 0, max: 1, def: 0.5 },
    { key: 'alea', name: 'Aléa', title: 'Irrégularité des bandes, de l’écume et des griffes', min: 0, max: 1, def: 0.6 },
    { key: 'seed', name: 'Graine', title: 'Change le tirage de l’aléa', min: 1, max: 99, def: 1, step: 1 },
  ],
  base: 2.4,
  module: {
    id: 'vagueEstampe',
    name: "Vague d'estampe",
    keyed: true,
    consts: [
      ['depth', 0.26],
      // les ancres d'un geste (une vague par bosse dessinée), sinon une répartition régulière
      ['A', 'anchors > 0'],
      ['nv', 'A*anchors + (1 - A)*round(vagues)'],
    ],
    bricks: [
      // la nappe d'eau, de la ligne de base jusqu'au fond, et ses bandes
      { band: { n: 64, s: 'tot*k/N', a: ['px', 'py'], b: ['px', 'low + depth'], piece: 'eau', under: true } },
      groundBand(0.2, 0.07, 0.13, 0.08, 31),
      groundBand(0.5, 0.08, 0.15, 0.09, 33),
      groundBand(0.8, 0.06, 0.12, 0.07, 35),
      // le rouleau sort de l'eau par son long dos
      {
        at: {
          n: 'nv',
          s: 'tot*(A*anchor(k) + (1 - A)*clamp(0.2 + 0.42*((n > 1)*k/max(1, n - 1) + (n <= 1)) + (0.2 + 0.4*alea)*0.42/max(1, n - 1)*(rnd - 0.5)))',
          vars: [
            ['r1', 'rnd'],
            ['r2', 'rnd'],
          ],
          pattern: 'lame',
          args: { size: 'A*anchorSize(k) + (1 - A)*hauteur*(1.3 + 0.5*r1 + max(0, 1 - k))', angle: '20 + 6*r2', k: 'k' },
        },
      },
    ],
  },
  patterns: { lame, griffe, goutte },
  outline: { width: 0.011, piece: 'encre' },
  ground: 'eau',
  pieces: ['eau', 'bandes', 'ecume', 'encre'],
};

// --- plume ---

const plumeParams = [
  { key: 'barbes', name: 'Barbes', min: 10, max: 120, def: 70, step: 1 },
  { key: 'largeur', name: 'Largeur', min: 0.1, max: 0.6, def: 0.3 },
  { key: 'courbure', name: 'Courbure', min: -1, max: 1, def: 0.4 },
  { key: 'ebouriffage', name: 'Ébouriffage', title: 'Barbes en désordre', min: 0, max: 1, def: 0.3 },
];

const barbe: PatternDef = {
  id: 'barbe',
  name: 'Barbe',
  args: ['size', 'angle', 'bend'],
  shapes: [{ piece: 'barbes', limb: { size: 'size', angle: 'angle', width: 0.085, turn: 'bend*x**1.2', taper: 0.8, foot: 0.5, n: 14, ribs: { n: 1, width: 0.012, piece: 'stries' } } }],
  children: [{ when: 'detail >= 4', pattern: 'barbule', n: 8, on: { from: 0.3, to: 0.95, side: 'both' }, args: { size: 'L*0.05', angle: 35 }, keep: 'size >= 0.006' }],
};
const duvet: PatternDef = {
  id: 'duvet',
  name: 'Duvet',
  args: ['size', 'angle'],
  vars: [['r', 'rnd']],
  shapes: [{ piece: 'barbes', limb: { size: 'size', angle: 'angle', width: 0.05, turn: '(-80 + 200*r)*x**1.6', taper: 1.2, n: 14 } }],
};
const barbule: PatternDef = {
  id: 'barbule',
  name: 'Barbule',
  args: ['size', 'angle'],
  shapes: [{ piece: 'barbes', limb: { size: 'size', angle: 'angle', width: 0.3, turn: '30*x', taper: 1.2, n: 8 } }],
};

/** Barbes et duvet le long d'une tige : `s` (0..1) et `L` (longueur de la tige) sont donnés par qui pose. */
const barbeArgs = { size: 'L*largeur*(0.25 + 0.75*bell(0.08 + 0.9*s)**0.7)*(1 - 0.35*ebouriffage*q2)', angle: '48 - 22*s + 40*ebouriffage*(q1 - 0.5)', bend: '38 + 30*ebouriffage*(q1 - 0.5) + 6*sin(2*PI*(time + s))' };
const duvetArgs = { size: 'L*largeur*(0.3 + 0.4*q1)', angle: '70 + 50*(q2 - 0.5)' };
const draws = [
  ['q1', 'rnd'],
  ['q2', 'rnd'],
] as const;
const onTige: ChildDef[] = [
  { pattern: 'barbe', n: 'round(barbes)', vars: draws, on: { from: 0.2, to: 0.985, side: 'both' }, args: barbeArgs, keep: 'size >= 0.006' },
  { when: 'detail >= 2', pattern: 'duvet', n: 14, vars: draws, on: { from: 0.1, to: 0.21, side: 'both' }, args: duvetArgs, keep: 'size >= 0.006' },
];
const tige: PatternDef = {
  id: 'tige',
  name: 'Tige',
  args: ['size'],
  shapes: [{ piece: 'tige', limb: { size: 'size', width: 0.022, turn: '(45*courbure + 5*sin(2*PI*time))*x**1.3', taper: 0.9, n: 24 } }],
  children: onTige,
};

/** Plume : une tige, des barbes des deux côtés, un duvet au pied, des barbules au détail le plus fin. */
export const plume: FormModule = {
  id: 'plume',
  name: 'Plume',
  params: plumeParams,
  base: 1,
  module: { id: 'plume', name: 'Plume', keyed: true, bricks: [{ at: { s: 'tot*0.5', pattern: 'tige', args: { size: 1.6 } } }] },
  patterns: { tige, barbe, duvet, barbule },
  pieces: ['barbes', 'tige', 'stries'],
  max: 2500,
};

/**
 * Plume sur un trait : le trait dessiné est la tige, les barbes s'y posent directement (une de chaque côté en alternance).
 * Mêmes réglages que la plume, sans la courbure (c'est le trait qui la donne).
 */
const onBase = (pattern: string, n: string | number, from: number, to: number, args: Record<string, string>) => ({
  at: {
    n,
    s: `tot*(${from} + ${to - from}*((n > 1)*k/max(1, n - 1) + (n <= 1)))`,
    vars: [['sg', '1 - 4*frac(k/2)'], ['L', 'tot'], ['s', 's/tot'], ...draws] as ReadonlyArray<readonly [string, string]>,
    frame: { nx: 'sg*nx', ny: 'sg*ny' },
    pattern,
    args,
  },
});
export const plumeTrait: FormModule = {
  id: 'plumeTrait',
  name: 'Plume sur un trait',
  allure: 'trait',
  params: plumeParams.filter((p) => p.key !== 'courbure'),
  base: 1.6,
  module: {
    id: 'plumeTrait',
    name: 'Plume sur un trait',
    keyed: true,
    bricks: [
      { band: { n: 64, s: 'tot*k/N', vars: [['h', '0.011*tot*(1 - k/N)**0.9']], a: ['px + nx*h', 'py + ny*h'], b: ['px - nx*h', 'py - ny*h'], piece: 'tige' } },
      onBase('barbe', 'round(barbes)', 0.2, 0.985, barbeArgs),
      onBase('duvet', '14*(detail >= 2)', 0.1, 0.21, duvetArgs),
    ],
  },
  patterns: { barbe, duvet, barbule },
  pieces: plume.pieces,
  max: 2500,
};

export const FORM_MODULES: Record<string, FormModule> = { vagueEstampe, plume, plumeTrait };
