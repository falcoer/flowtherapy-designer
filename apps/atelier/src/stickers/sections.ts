import type { Generator, Param } from '@falcoer/shape-kit/kit';

/*
 * Sections du panneau Forme (Param.group) pour les formes riches en réglages : une plaque par partie réglable,
 * posées côte à côte quand la place le permet. Un réglage absent d'ici va dans « Général » (avec les styles tout prêts).
 * Les briques communes (couronne, cœur, part visible) et le moteur des volumes (vue) rangent eux-mêmes leurs réglages.
 * Règle de base pour toute forme, nouvelle comprise (Lauris, 2026-12-03) : dès 7 réglages, la forme déclare ses sections,
 * ici ou par Param.group ; un test le vérifie (test/bricks.test.ts).
 */
export const SECTIONS: Record<string, Record<string, string[]>> = {
  wave: { Vagues: ['count', 'height', 'depth', 'curl', 'sharp', 'shade', 'mirror'], Écume: ['foam', 'foamS', 'foamR', 'foamJ', 'foamSeed'], Volutes: ['volT', 'volN'] },
  mountain: { Sommets: ['count', 'height', 'sharp', 'plateau', 'rough'], 'Neige et ombre': ['snow', 'shade', 'lightFrom'] },
  city: { Immeubles: ['count', 'height', 'vary', 'widths', 'gap'], Toits: ['roofs', 'tiers', 'spires'], Fenêtres: ['windows', 'winSize'] },
  rampart: { Mur: ['height', 'ruin'], Créneaux: ['merlon', 'crenel', 'teeth'], Tours: ['towers', 'towerW', 'towerH', 'roof'], Détails: ['machi', 'slits', 'gate'] },
  forest: { Arbres: ['trees', 'density', 'height', 'vary', 'relief', 'rough'], Profondeur: ['rows', 'clear', 'depth'] },
  arch: { Voûte: ['rise', 'point', 'stones', 'key'], Piliers: ['legs', 'thick', 'wall', 'filled'], Lumière: ['shade', 'lightFrom'] },
  polystar: { Perles: ['dots', 'dotSize', 'seed'] },
  tree: { Feuillage: ['crown', 'tall', 'lobes'], Tronc: ['trunk', 'lean'] },
  cactus: { Bras: ['armL', 'armR', 'arms'], Corps: ['fat', 'ribs', 'bloom'] },
  flower: { Pétales: ['petals', 'length', 'width', 'pointy'] },
  vagueEstampe: { Écume: ['ecume', 'griffes'] },
  bird: { Pièces: ['wing', 'beak', 'tailT'], Ailes: ['span', 'chord', 'sweep', 'sharp'], Corps: ['head', 'body', 'tail'] },
  eye: { Paupière: ['lid', 'lashes', 'lashW', 'lashL'] },
  humanoid: { Pièces: ['sex', 'headT', 'torsoT', 'limbT'], Morphologie: ['heads', 'build', 'shoulders', 'legs', 'arms'], Mouvement: ['stride', 'swing', 'waves', 'leap'] },
  car: { Caisse: ['L', 'W', 'H', 'round'], Profil: ['hood', 'trunk', 'shield', 'back', 'belt'], Roues: ['wheel', 'base', 'clear', 'spokes'], Équipements: ['doors', 'bed', 'spare', 'spoiler'] },
  alpaca: { Pièces: ['view', 'ear', 'muzzle', 'fur', 'base'], Tête: ['head', 'top', 'cheeks'], Oreilles: ['earL', 'earS'], Museau: ['muzL', 'muzW'], 'Cou et toison': ['furL', 'neckL', 'neckW', 'chest'] },
};

/** Range les réglages d'un générateur dans ses sections (un réglage déjà rangé par sa brique garde la sienne). */
export function withSections(g: Generator): void {
  const map = SECTIONS[g.kind];
  if (!map) return;
  const of = new Map(Object.entries(map).flatMap(([name, keys]) => keys.map((k) => [k, name] as const)));
  g.params = g.params.map((p: Param) => (p.group || !of.has(p.key) ? p : { ...p, group: of.get(p.key)! }));
}
