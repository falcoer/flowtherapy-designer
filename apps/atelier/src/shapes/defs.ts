import type { ShapeDef } from './tree';

/*
 * Deux descriptions écrites dans le langage de formes (tree.ts) : ce sont des données, pas du code.
 * Elles servent de maquette : une vague d'estampe et une plume, deux familles sans rapport, le même moteur.
 */

/** Le profil de la vague d'estampe : de combien elle a tourné à la position `y` de sa longueur (dos creusé, puis lèvre qui déferle). */
const profil = (y: string) => `-50*smooth(${y}/0.45) + (110 + 120*enroulement + 12*sin(2*pi*t))*pow(max(0, (${y} - 0.35)/0.65), 1.5)`;
/** Part de la lame que longe une vague emboîtée partie de `s`. */
const PORTEE = '(0.84 - 0.95*s)';

/**
 * Vague d'estampe, façon Kanagawa : une grande lame qui domine et s'enroule (sa racine descend sous la ligne d'eau :
 * la réunion avec la nappe absorbe son pied) et soulève le niveau de l'eau sous elle, des lobes sur son dos, des vagues
 * plus fines emboîtées dans la grande, un ourlet d'écume le long de la lèvre d'où partent des griffes qui se ramifient (la règle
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
    // le profil d'une vague : un dos creusé qui se redresse (le cap monte), puis la lèvre qui bascule et s'enroule
    lame: { width: 0.42, turn: profil('x'), taper: 0.8, foot: 0.25, root: 0.3, piece: 'eau' },
    // les « bandes » de l'estampe sont elles-mêmes des vagues : chacune suit le profil de la grande sur la portion qu'elle longe
    veine: { width: '0.12 - 0.01*i', turn: `${profil(`(s + x*${PORTEE})`)} - (${profil('s')})`, taper: 0.9, foot: 0, piece: 'bandes' },
    langue: { width: 0.5, bend: '110 + 60*rnd', bendPow: 1.6, taper: 0.9, fillet: 0.6, piece: 'eau' },
    // une petite griffe d'écume : un crochet court, large au pied
    crochet: { width: 0.42, bend: '110 + 30*rnd2', bendPow: 1.2, taper: 0.8, root: 0.1, piece: 'ecume' },
    ourlet: { disc: true, width: 1, piece: 'ecume' },
    griffe: { width: 0.36, bend: '60 + 80*rnd2', bendPow: 1.3, taper: 0.55, fillet: 0.5, root: 0.12, piece: 'ecume' },
    goutte: { disc: true, width: 1, piece: 'ecume' },
  },
  // Les couches d'une vague, du fond vers le devant. Chaque niveau de détail en ajoute : 1 = la lame et ses vagues emboîtées ;
  // 2 = lobes, rang de petites griffes sur la crête, rang au pied ; 3 = écume et grandes griffes sous la lèvre ; 4 = griffes sur griffes, gouttes.
  // Un rang d'écume = un liseré fin (il porte les pieds) et une rangée régulière de petites griffes qui en sortent.
  rules: [
    // l'écume au pied : des rangs de petites griffes posés sur le niveau de l'eau, derrière les lames (posés avant elles) : la vague sort de l'eau devant eux
    { on: 'base', pose: 'crochet', together: true, level: 2, from: 0.02, to: 0.98, count: 30, size: '(0.07 + 0.03*rnd)*(0.5 + ecume)', angle: 70, lift: -0.1, jitter: 0.3 },
    { on: 'base', pose: 'crochet', together: true, level: 4, from: 0.01, to: 0.99, count: 44, size: '(0.045 + 0.02*rnd)*(0.5 + ecume)', angle: 65, lift: -0.1, jitter: 0.4 },
    // la lame soulève le niveau de l'eau : une houle sous elle, un creux devant sa face
    { on: 'base', pose: 'lame', anchored: true, anchorSize: 'a', from: 0.3, to: 0.8, count: 'vagues', size: 'hauteur*(0.9 + 0.5*rnd + 0.9*max(0, 1 - i))', angle: '28 + 8*rnd2', jitter: 0.2, swell: { rise: 0.1, dig: 0.08, width: 0.6 } },
    // les vagues emboîtées : chacune sa couche, de la plus proche du dos (derrière) à la plus proche de la face (devant) ;
    // plus une vague est proche de la face, plus elle est courte (elle tourne plus serré)
    { on: 'lame', pose: 'veine', layer: '1 + i', from: 0.02, to: 0.3, count: '2 + min(detail, 3)', size: `L*${PORTEE}`, angle: 0, side: 'out', lift: `-(0.14 + 0.7*u)*W/(L*${PORTEE})` },
    { on: 'lame', pose: 'langue', level: 2, from: 0.3, to: 0.72, count: 3, size: 'L*(0.28 + 0.14*rnd)', angle: 50, side: 'out', lift: -0.4, jitter: 0.6 },
    // rang d'écume à l'avant de la lame (couche 8), sous la crête : un liseré fin et une rangée régulière de petites griffes
    { on: 'lame', pose: 'ourlet', level: 2, layer: 8, from: 0.8, to: 1, count: 14, size: 'L*0.016*(0.5 + ecume)', side: 'out', lift: -0.5 },
    { on: 'lame', pose: 'crochet', level: 2, layer: 8, from: 0.82, to: 0.99, count: '3 + 3*ecume', size: 'L*0.08*(0.85 + 0.3*rnd)*(0.5 + ecume)', angle: 62, side: 'out', lift: -0.1, jitter: 0.2 },
    // les arêtes : le bout avant de chaque vague emboîtée porte ses petites griffes, dans sa couche
    { on: 'veine', pose: 'crochet', level: 2, from: 0.86, to: 0.98, count: 2, size: 'L*0.06*(0.85 + 0.3*rnd)*(0.5 + ecume)', angle: 60, side: 'out', lift: -0.1, jitter: 0.2 },
    // rang sous la lèvre (couche 9), avec les grandes griffes
    { on: 'lame', pose: 'ourlet', level: 3, layer: 9, from: 0.5, to: 1, count: 30, size: 'W*0.04 + L*0.01', side: 'in', lift: -0.5 },
    { on: 'lame', pose: 'griffe', level: 3, layer: 9, from: 0.62, to: 1, count: '2 + 4*ecume', size: 'L*(0.07 + 0.12*griffes)*(0.7 + 0.5*rnd)', angle: '40 + 20*rnd', side: 'in', jitter: 0.3 },
    { on: 'griffe', pose: 'griffe', level: 4, from: 0.45, to: 0.75, count: 1, size: 'L*0.45', angle: '45 + 20*rnd', side: 'both' },
    { on: 'lame', pose: 'goutte', level: 4, layer: 11, from: 0.6, to: 0.95, count: '6*ecume', size: 'L*(0.012 + 0.014*rnd)', lift: '2 + 7*rnd2', side: 'out', jitter: 1 },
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
