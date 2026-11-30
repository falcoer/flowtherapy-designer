import type { Motif, ShapeDef } from './tree';

/*
 * Deux descriptions écrites dans le langage de formes (tree.ts) : ce sont des données, pas du code.
 * Elles servent de maquette : une vague d'estampe et une plume, deux familles sans rapport, le même moteur.
 */

/**
 * Motif « volute d'écume » : une petite touffe festonnée, trois lobes qui grossissent vers l'avant, le dernier enroulé
 * (un trait en spirale dedans). C'est un dessin : on peut le remplacer par un tracé fait à la main ou tiré d'une image.
 */
const volute: Motif = (() => {
  const lobes: [number, number, number][] = [
    [0.16, 0.02, 0.17],
    [0.42, 0.1, 0.24],
    [0.74, 0.2, 0.3],
  ];
  const [cx, cy, r] = lobes[2]!;
  // le dessus festonné, jusqu'au flanc du dernier lobe
  const top: [number, number][] = [];
  for (let k = 0; k <= 40; k++) {
    const x = -0.01 + ((cx + r + 0.01) * k) / 40;
    top.push([x, Math.max(0, ...lobes.map(([lx, ly, lr]) => (Math.abs(x - lx) < lr ? ly + Math.sqrt(lr * lr - (x - lx) * (x - lx)) : 0)))]);
  }
  // puis le dessous du dernier lobe, qui surplombe : la volute revient sur elle-même avant de retoucher son porteur
  const under = Array.from({ length: 7 }, (_, k): [number, number] => {
    const a = -(k / 6) * Math.asin(cy / r);
    return [cx + r * Math.cos(a), cy + r * Math.sin(a)];
  });
  // les traits du dedans : la spirale du dernier lobe, un pli entre les deux premiers
  const spiral = Array.from({ length: 22 }, (_, k): [number, number] => {
    const a = 0.3 + (k / 21) * 4.4;
    const q = r * (0.78 - 0.6 * (k / 21));
    return [cx + q * Math.cos(a), cy + q * Math.sin(a)];
  });
  const fold: [number, number][] = [
    [0.3, 0.02],
    [0.33, 0.1],
    [0.4, 0.17],
  ];
  return { outline: [...top, ...under], lines: [spiral, fold], lineWidth: 0.035 };
})();

/** Le profil de la vague d'estampe : de combien elle a tourné à la position `y` de sa longueur (dos creusé, puis lèvre qui déferle). */
const profil = (y: string) => `-55*smooth(${y}/0.45) + (150 + 50*enroulement + 12*sin(2*pi*t))*pow(max(0, (${y} - 0.4)/0.6), 1.2)`;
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
    lame: { width: 0.3, turn: profil('x'), taper: 0.7, foot: 0.25, root: 0.3, piece: 'eau' },
    // les « bandes » de l'estampe sont elles-mêmes des vagues : chacune suit le profil de la grande sur la portion qu'elle longe
    veine: { width: '0.12 - 0.01*i', turn: `${profil(`(s + x*${PORTEE})`)} - (${profil('s')})`, taper: 0.9, foot: 0, piece: 'bandes' },
    langue: { width: 0.5, bend: '110 + 60*rnd', bendPow: 1.6, taper: 0.9, fillet: 0.6, piece: 'eau' },
    // une petite griffe d'écume : un crochet court, large au pied
    crochet: { width: 0.42, bend: '110 + 30*rnd2', bendPow: 1.2, taper: 0.8, root: 0.1, piece: 'ecume' },
    ourlet: { disc: true, width: 1, piece: 'ecume' },
    // l'écume en motif dessiné
    volute: { motif: 'volute', width: 1, piece: 'ecume' },
    griffe: { width: 0.36, bend: '60 + 80*rnd2', bendPow: 1.3, taper: 0.55, fillet: 0.5, root: 0.12, piece: 'ecume' },
    goutte: { disc: true, width: 1, piece: 'ecume' },
  },
  // Les couches d'une vague, du fond vers le devant. Chaque niveau de détail en ajoute : 1 = la lame et ses vagues emboîtées ;
  // 2 = lobes, rang de petites griffes sur la crête, rang au pied ; 3 = écume et grandes griffes sous la lèvre ; 4 = griffes sur griffes, gouttes.
  // Un rang d'écume = un liseré fin (il porte les pieds) et une rangée régulière de petites griffes qui en sortent.
  motifs: { volute },
  rules: [
    // l'écume au pied : des rangs de volutes posés sur le niveau de l'eau, derrière les lames (posés avant elles)
    { on: 'base', pose: 'volute', together: true, level: 2, from: 0.02, to: 0.96, count: 16, size: '(0.1 + 0.05*rnd)*(0.5 + ecume)', angle: 0, lift: 0, jitter: 0.5 },
    { on: 'base', pose: 'volute', together: true, level: 4, from: 0.0, to: 0.97, count: 22, size: '(0.07 + 0.03*rnd)*(0.5 + ecume)', angle: 0, lift: 0, jitter: 0.6 },
    // la lame soulève le niveau de l'eau : une houle sous elle, un creux devant sa face
    { on: 'base', pose: 'lame', anchored: true, anchorSize: 'a', from: 0.2, to: 0.62, count: 'vagues', size: 'hauteur*(1.2 + 0.5*rnd + 1*max(0, 1 - i))', angle: '20 + 6*rnd2', jitter: 0.2, swell: { rise: 0.1, dig: 0.08, width: 0.6 } },
    // les vagues emboîtées : chacune sa couche, de la plus proche du dos (derrière) à la plus proche de la face (devant) ;
    // plus une vague est proche de la face, plus elle est courte (elle tourne plus serré)
    { on: 'lame', pose: 'veine', layer: '1 + i', from: 0.02, to: 0.3, count: '2 + min(detail, 3)', size: `L*${PORTEE}`, angle: 0, side: 'out', lift: `-(0.14 + 0.7*u)*W/(L*${PORTEE})` },
    // l'écume de la crête et de la lèvre (couche 8) : des volutes dessinées qui se chevauchent en une bande festonnée
    { on: 'lame', pose: 'volute', level: 2, layer: 8, from: 0.5, to: 0.98, count: '5 + 6*ecume', size: 'L*0.1*(0.8 + 0.4*rnd)*(0.5 + ecume)', angle: 0, side: 'out', lift: -0.04, jitter: 0.3 },
    // rang sous la lèvre (couche 9), avec les grandes griffes
    { on: 'lame', pose: 'griffe', level: 3, layer: 9, from: 0.86, to: 1, count: '2 + 3*ecume', size: 'L*(0.04 + 0.08*griffes)*(0.7 + 0.5*rnd)', angle: '40 + 20*rnd', side: 'in', jitter: 0.3 },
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
