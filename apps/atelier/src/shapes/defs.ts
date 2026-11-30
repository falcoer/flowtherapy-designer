import type { ShapeDef } from './tree';

/*
 * Deux descriptions écrites dans le langage de formes (tree.ts) : ce sont des données, pas du code.
 * Elles servent de maquette : une vague d'estampe et une plume, deux familles sans rapport, le même moteur.
 */

/**
 * Vague d'estampe, façon Kanagawa : une grande lame qui domine et s'enroule (sa racine descend sous la ligne d'eau :
 * la réunion avec la nappe absorbe son pied), des lobes sur son dos, des bandes claires
 * qui suivent sa courbe, un ourlet d'écume le long de la lèvre d'où partent des griffes qui se ramifient (la règle
 * « griffe sur griffe » se rappelle elle-même jusqu'à la taille minimale), et des gouttes au bout.
 */
export const vagueEstampe: ShapeDef = {
  name: "Vague d'estampe",
  params: [
    { key: 'vagues', name: 'Vagues', min: 1, max: 6, def: 2, step: 1 },
    { key: 'hauteur', name: 'Hauteur', min: 0.2, max: 1, def: 0.7 },
    { key: 'enroulement', name: 'Enroulement', min: 0, max: 1, def: 0.65 },
    { key: 'ecume', name: 'Écume', min: 0, max: 1, def: 0.6 },
    { key: 'griffes', name: 'Griffes', title: 'Longueur des griffes d’écume', min: 0, max: 1, def: 0.5 },
  ],
  base: { length: 2.4 },
  ground: { depth: 0.22, piece: 'eau' },
  outline: { width: 0.011, piece: 'encre' },
  forms: {
    lame: {
      width: 0.6,
      bend: '80 + 170*enroulement + 12*sin(2*pi*t)',
      bendPow: 1.5,
      taper: 0.8,
      fillet: 0.7,
      filletSide: 'out',
      root: 0.3,
      piece: 'eau',
      ribs: 5,
      ribWidth: 0.05,
      ribPiece: 'bandes',
      ribSpan: 0.92,
    },
    langue: { width: 0.5, bend: '110 + 60*rnd', bendPow: 1.6, taper: 0.9, fillet: 0.6, piece: 'eau', ribs: 2, ribWidth: 0.07, ribPiece: 'bandes', ribSpan: 0.9 },
    ourlet: { disc: true, width: 1, piece: 'ecume' },
    griffe: { width: 0.36, bend: '60 + 80*rnd2', bendPow: 1.3, taper: 0.55, fillet: 0.5, root: 0.12, piece: 'ecume' },
    goutte: { disc: true, width: 1, piece: 'ecume' },
  },
  // Une sous-forme à racine reste dans la couche de ce qui la porte : c'est la réunion qui absorbe sa racine.
  // Les couches d'une vague, du fond vers le devant. Chaque niveau de détail en ajoute : 1 = la lame seule ;
  // 2 = lobes, premier rang d'écume sur la crête, écume au pied ; 3 = second rang, griffes ; 4 = troisième rang, gouttes.
  rules: [
    { on: 'base', pose: 'lame', anchored: true, anchorSize: 'a', from: 0.22, to: 0.8, count: 'vagues', size: 'hauteur*(0.9 + 0.5*rnd + 0.9*max(0, 1 - i))', angle: '93 + 10*rnd2', jitter: 0.4 },
    { on: 'lame', pose: 'langue', level: 2, from: 0.3, to: 0.72, count: 3, size: 'L*(0.28 + 0.14*rnd)', angle: 50, side: 'out', lift: -0.4, jitter: 0.6 },
    { on: 'lame', pose: 'ourlet', level: 2, layer: 2, from: 0.35, to: 1, count: 14, size: 'L*0.075*(0.7 + 0.6*rnd)*(0.5 + ecume)', side: 'out', lift: -0.6, jitter: 0.5 },
    { on: 'lame', pose: 'ourlet', level: 3, layer: 3, from: 0.45, to: 1, count: 20, size: 'W*0.12 + L*0.035*(0.6 + 0.8*rnd)', side: 'in', lift: -0.5 },
    { on: 'lame', pose: 'ourlet', level: 4, layer: 4, from: 0.58, to: 1, count: 16, size: 'L*0.04*(0.6 + 0.8*rnd)', side: 'in', lift: 0.1, jitter: 0.8 },
    { on: 'lame', pose: 'griffe', level: 3, layer: 3, from: 0.5, to: 1, count: '4 + 7*ecume', size: 'L*(0.07 + 0.12*griffes)*(0.6 + 0.8*rnd)', angle: '40 + 30*rnd', side: 'in', jitter: 0.4 },
    { on: 'langue', pose: 'ourlet', level: 3, layer: 2, from: 0.45, to: 1, count: 8, size: 'W*0.25 + L*0.05', side: 'in', lift: -0.5 },
    { on: 'langue', pose: 'griffe', level: 4, layer: 2, from: 0.55, to: 1, count: '2 + 3*ecume', size: 'L*(0.1 + 0.16*griffes)', angle: 45, side: 'in' },
    { on: 'griffe', pose: 'griffe', level: 4, from: 0.35, to: 0.9, count: 2, size: 'L*0.5', angle: '50 + 30*rnd', side: 'both' },
    { on: 'griffe', pose: 'goutte', level: 4, layer: 6, from: 1, to: 1, count: 1, size: 'L*0.2', lift: '0.4 + 1.2*rnd2', side: 'axis', angle: 0 },
    { on: 'lame', pose: 'goutte', level: 4, layer: 6, from: 0.55, to: 0.95, count: '10*ecume', size: 'L*(0.012 + 0.02*rnd)', lift: '2 + 9*rnd2', side: 'out', jitter: 1 },
    // l'écume au pied : des rangs posés sur la ligne d'eau, devant les lames, chaque rang devant le précédent
    { on: 'base', pose: 'ourlet', together: true, level: 2, from: 0.02, to: 0.98, count: 20, size: '(0.1 + 0.08*rnd)*(0.5 + ecume)', lift: -0.35, jitter: 0.7 },
    { on: 'base', pose: 'ourlet', together: true, level: 3, from: 0.01, to: 0.99, count: 30, size: '(0.06 + 0.05*rnd)*(0.5 + ecume)', lift: -0.45, jitter: 0.9 },
  ],
  minSize: 0.02,
  pieces: ['eau', 'bandes', 'ecume', 'encre'],
};

/** Plume : une tige, des barbes des deux côtés, un duvet au pied, des barbules au détail le plus fin. */
export const plume: ShapeDef = {
  name: 'Plume',
  params: [
    { key: 'barbes', name: 'Barbes', min: 10, max: 120, def: 70, step: 1 },
    { key: 'largeur', name: 'Largeur', min: 0.1, max: 0.6, def: 0.3 },
    { key: 'courbure', name: 'Courbure', min: -1, max: 1, def: 0.4 },
    { key: 'ebouriffage', name: 'Ébouriffage', min: 0, max: 1, def: 0.3 },
  ],
  base: { length: 1 },
  forms: {
    tige: { width: 0.022, bend: '45*courbure + 5*sin(2*pi*t)', bendPow: 1.3, taper: 0.9, piece: 'tige' },
    barbe: { width: 0.085, bend: '38 + 30*ebouriffage*(rnd - 0.5)', bendPow: 1.2, taper: 0.8, foot: 0.5, piece: 'barbes', ribs: 1, ribWidth: 0.012 },
    duvet: { width: 0.05, bend: '-80 + 200*rnd', bendPow: 1.6, taper: 1.2, piece: 'barbes' },
    barbule: { width: 0.3, bend: 30, taper: 1.2, piece: 'barbes' },
  },
  rules: [
    { on: 'base', pose: 'tige', from: 0.5, to: 0.5, count: 1, size: 1.6, angle: 90 },
    {
      on: 'tige',
      pose: 'barbe',
      from: 0.2,
      to: 0.985,
      count: 'barbes',
      size: 'L*largeur*(0.25 + 0.75*pow(bell(0.08 + 0.9*s), 0.7))*(1 - 0.35*ebouriffage*rnd2)',
      angle: '48 - 22*s + 40*ebouriffage*(rnd - 0.5)',
      side: 'both',
    },
    { on: 'tige', pose: 'duvet', level: 2, from: 0.1, to: 0.21, count: 14, size: 'L*largeur*(0.3 + 0.4*rnd)', angle: '70 + 50*(rnd2 - 0.5)', side: 'both' },
    { on: 'barbe', pose: 'barbule', level: 4, from: 0.3, to: 0.95, count: 8, size: 'L*0.05', angle: 35, side: 'both' },
  ],
  maxForms: 2500,
  pieces: ['barbes', 'tige', 'stries'],
};

/**
 * Plume sur un trait : le trait dessiné est la tige, les barbes s'y posent directement. Mêmes réglages que la plume,
 * sans la courbure (c'est le trait qui la donne).
 */
export const plumeTrait: ShapeDef = {
  name: 'Plume sur un trait',
  params: plume.params.filter((p) => p.key !== 'courbure'),
  base: { length: 1.6, stroke: { width: 0.022, piece: 'tige' } },
  forms: { barbe: plume.forms.barbe!, duvet: plume.forms.duvet!, barbule: plume.forms.barbule! },
  rules: plume.rules.filter((r) => r.on !== 'base').map((r) => (r.on === 'tige' ? { ...r, on: 'base' } : r)),
  maxForms: 2500,
  pieces: plume.pieces,
};

export const SHAPE_DEFS: Record<string, ShapeDef> = { vagueEstampe, plume, plumeTrait };
