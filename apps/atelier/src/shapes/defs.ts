import type { Motif, ShapeDef } from './tree';

/*
 * Deux descriptions écrites dans le langage de formes (tree.ts) : ce sont des données, pas du code.
 * Elles servent de maquette : une vague d'estampe et une plume, deux familles sans rapport, le même moteur.
 */

/**
 * Motif « volute d'écume » : une petite touffe festonnée, trois lobes qui grossissent vers l'avant, le dernier enroulé
 * (un trait en spirale dedans). C'est un dessin : on peut le remplacer par un tracé fait à la main ou tiré d'une image.
 */
export const volute: Motif = (() => {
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
const profil = (y: string) => `-55*smooth(${y}/0.4) + (220 + 70*enroulement + 50*alea*(rnd3 - 0.5) + 12*sin(2*pi*t))*pow(max(0, (${y} - 0.35)/0.65), 1.3)`;
/**
 * Vague d'estampe, façon Kanagawa : une grande lame qui domine et s'enroule (sa racine descend sous la ligne d'eau :
 * la réunion avec la nappe absorbe son pied), des lobes sur son dos, des vagues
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
    { key: 'alea', name: 'Aléa', title: 'Irrégularité des bandes, de l’écume et des griffes', min: 0, max: 1, def: 0.6 },
    { key: 'seed', name: 'Graine', title: 'Change le tirage de l’aléa', min: 1, max: 99, def: 1, step: 1 },
  ],
  base: { length: 2.4 },
  // la nappe d'eau porte ses propres bandes : elles courent sous la surface d'un bord à l'autre et relient les vagues
  ground: {
    depth: 0.26,
    piece: 'eau',
    bands: [
      { at: '0.2 + 0.07*alea*wave(x, seed + 31)', width: '0.13 + 0.08*alea*wave(x, seed + 32)', piece: 'bandes' },
      { at: '0.5 + 0.08*alea*wave(x, seed + 33)', width: '0.15 + 0.09*alea*wave(x, seed + 34)', piece: 'bandes' },
      { at: '0.8 + 0.06*alea*wave(x, seed + 35)', width: '0.12 + 0.07*alea*wave(x, seed + 36)', piece: 'bandes' },
    ],
  },
  outline: { width: 0.011, piece: 'encre' },
  forms: {
    // La vague est un rouleau : un tube qui se creuse. Un seul profil (le dos se redresse, puis la lèvre bascule et s'enroule
    // sur elle-même), et ses bandes en sont les lignes, du pied jusqu'au cœur du rouleau : irrégulières, chacune ondule et
    // change d'épaisseur en route. L'écume naît du mouvement : rien au pied, puis elle s'épaissit le long du bord à mesure
    // que la vague bascule ; un filet aussi sous la lèvre.
    lame: {
      width: 0.36,
      turn: profil('x'),
      taper: 1,
      foot: 0.15,
      root: 0.04,
      piece: 'eau',
      bands: [
        { at: '-0.6 + 0.1*alea*wave(x, seed + 7*i + 1)', width: '0.26 + 0.14*alea*wave(x, seed + 7*i + 2)', from: 0.03, to: 0.97, piece: 'bandes' },
        { at: '-0.1 + 0.1*alea*wave(x, seed + 7*i + 3)', width: '0.24 + 0.14*alea*wave(x, seed + 7*i + 4)', from: 0.02, to: 0.95, piece: 'bandes' },
        { at: '0.38 + 0.08*alea*wave(x, seed + 7*i + 5)', width: '0.22 + 0.12*alea*wave(x, seed + 7*i + 6)', from: 0.02, to: 0.92, piece: 'bandes' },
        { at: 1, width: '(0.3 + 1.8*ecume)*smooth((x - 0.3)/0.6)*(1 + 0.35*alea*wave(x, seed + 7*i))', from: 0.3, to: 1, piece: 'ecume' },
      ],
    },
    // une griffe d'écume est une petite vague : le même geste (elle se creuse puis bascule vers l'avant), en plus court
    griffe: { width: 0.55, turn: '-25*smooth(x/0.3) + (110 + 40*rnd2)*pow(x, 1.4)', taper: 0.85, root: 0.12, piece: 'ecume' },
    goutte: { disc: true, width: 1, piece: 'ecume' },
  },
  // Chaque niveau de détail ajoute : 1 = le rouleau, ses bandes, son écume ; 2 = les griffes le long du bord ;
  // 3 = les gouttes ; 4 = griffes sur griffes (la règle se rappelle elle-même).
  rules: [
    // le rouleau sort de l'eau par son long dos
    { on: 'base', pose: 'lame', anchored: true, anchorSize: 'a', from: 0.2, to: 0.62, count: 'vagues', size: 'hauteur*(1.3 + 0.5*rnd + 1*max(0, 1 - i))', angle: '20 + 6*rnd2', jitter: '0.2 + 0.4*alea' },
    // les griffes naissent avec l'écume : nulles là où elle commence, de plus en plus grandes vers la lèvre, jamais au même pas
    { on: 'lame', pose: 'griffe', level: 2, from: 0.42, to: 0.99, count: '6 + 10*ecume', size: 'L*(0.04 + 0.14*griffes)*smooth((s - 0.38)/0.5)*min(1, 14*W/L)*(1 + 1.2*alea*(rnd - 0.5))', angle: '50 - 15*u + 20*alea*(rnd2 - 0.5)', side: 'out', lift: -0.08, jitter: '0.3 + 0.9*alea' },
    { on: 'lame', pose: 'goutte', level: 3, layer: 11, from: 0.6, to: 0.95, count: '6*ecume', size: 'L*(0.012 + 0.014*rnd)', lift: '2 + 7*rnd2', side: 'out', jitter: 1 },
    { on: 'griffe', pose: 'griffe', level: 4, from: 0.45, to: 0.45, count: 1, size: 'L*0.45', angle: 40, side: 'out', lift: -0.1 },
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
