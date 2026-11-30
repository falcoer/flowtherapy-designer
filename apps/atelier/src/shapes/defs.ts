import type { ShapeDef } from './tree';

/*
 * Deux descriptions écrites dans le langage de formes (tree.ts) : ce sont des données, pas du code.
 * Elles servent de maquette : une vague d'estampe et une plume, deux familles sans rapport, le même moteur.
 */

/** Vague d'estampe : des lames qui s'enroulent, des langues sur leur dos, des doigts d'écume, des volutes, des gouttes. */
export const vagueEstampe: ShapeDef = {
  name: "Vague d'estampe",
  params: [
    { key: 'vagues', name: 'Vagues', min: 1, max: 6, def: 2, step: 1 },
    { key: 'hauteur', name: 'Hauteur', min: 0.2, max: 1, def: 0.7 },
    { key: 'enroulement', name: 'Enroulement', min: 0, max: 1, def: 0.6 },
    { key: 'ecume', name: 'Écume', min: 0, max: 1, def: 0.6 },
    { key: 'tours', name: 'Volutes', title: "Longueur d'une volute, en tours", min: 0.25, max: 1.5, def: 0.5, step: 0.25 },
  ],
  base: { length: 2.4 },
  ground: { depth: 0.22, piece: 'eau' },
  outline: { width: 0.011, piece: 'encre' },
  forms: {
    vague: {
      width: 0.62,
      bend: '60 + 170*enroulement + 14*sin(2*pi*t)',
      bendPow: 1.45,
      taper: 0.85,
      foot: 1.3,
      piece: 'eau',
      ribs: 7,
      ribWidth: 0.009,
    },
    langue: { width: 0.5, bend: '110 + 60*rnd', bendPow: 1.6, taper: 0.9, piece: 'eau', contour: 0.03, ribs: 3, ribWidth: 0.022 },
    doigt: { width: 0.5, bend: '50 + 60*rnd2', bendPow: 1.4, taper: 0.6, piece: 'ecume', contour: 0.04 },
    volute: { width: 0.55, bend: '360*tours', bendPow: 0.9, taper: 0.7, piece: 'ecume', contour: 0.05 },
    goutte: { disc: true, width: 1, piece: 'ecume', contour: 0.12 },
  },
  rules: [
    { on: 'base', pose: 'vague', from: 0.14, to: 0.8, count: 'vagues', size: 'hauteur*(1.1 + 0.7*rnd)', angle: '93 + 10*rnd2', jitter: 0.5 },
    { on: 'vague', pose: 'langue', level: 2, from: 0.3, to: 0.72, count: 3, size: 'L*(0.2 + 0.14*rnd)', angle: 50, side: 'out', jitter: 0.6 },
    { on: 'vague', pose: 'doigt', level: 2, from: 0.5, to: 1, count: '5 + 9*ecume', size: 'L*(0.05 + 0.06*rnd)*(0.5 + ecume)', angle: '35 + 30*rnd', side: 'in', jitter: 0.4 },
    { on: 'langue', pose: 'doigt', level: 3, from: 0.5, to: 1, count: '2 + 3*ecume', size: 'L*(0.16 + 0.1*rnd)', angle: 45, side: 'in' },
    { on: 'doigt', pose: 'volute', level: 3, from: 1, to: 1, count: 1, size: 'L*0.6', angle: 0, side: 'axis' },
    { on: 'doigt', pose: 'goutte', level: 4, from: 0.7, to: 1, count: 2, size: 'L*(0.1 + 0.12*rnd)', lift: '1 + 3*rnd2', side: 'in' },
    { on: 'vague', pose: 'goutte', level: 4, from: 0.55, to: 0.95, count: '10*ecume', size: 'L*(0.012 + 0.02*rnd)', lift: '2 + 9*rnd2', side: 'out', jitter: 1 },
  ],
  pieces: ['eau', 'ecume', 'stries', 'encre'],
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

export const SHAPE_DEFS: Record<string, ShapeDef> = { vagueEstampe, plume };
