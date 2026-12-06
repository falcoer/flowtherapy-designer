import type { BrushTip } from './tips';
import type { LookSettings } from './looks';
import type { Fx } from './fx';
import type { PartBlend } from '@falcoer/shape-kit/types';
import { DEFAULT_FORMATS, MAX_MARGIN, MAX_ZONE, anchorsFor, formatFraction, nearestAnchor, parseFraction, resolveAnchor, type AnchorFrame, type AnchorPoint, type Format } from '@ftd/core';

/**
 * Modèle de l'atelier : un document est une pile de couches. Chaque couche a
 * sa découpe (masque), son ordre, sa hauteur et ses traits de peinture. Toutes
 * les couleurs viennent des guides de l'unique palette du document.
 */

/** Point d'un trait ou d'un masque, en coordonnées de la couche (0..1 sur sa boîte). */
export interface Pt {
  x: number;
  y: number;
  /** Pression du stylet (0..1). */
  p?: number;
  /** Tampons : rotation donnée par le stylet (radians, repère de la couche). */
  r?: number;
  /** Tampons : inclinaison (0 = droit, 1 = très penché) et côté où il penche (radians, repère de la couche). */
  k?: number;
  d?: number;
}

/** Passage d'une teinte à l'autre dans un dégradé : douce (fondu continu), faible (aplats aux bords fondus), sans (aplats nets). */
export type Blend = 'smooth' | 'soft' | 'hard';
/**
 * `role` : rôle de la couleur dans les variantes de l'activité (fond, texte…) ; changer de variante remplace la couleur du même rôle.
 * `from` : nom de l'objet ou du dessin importé qui a apporté la couleur dans le document.
 */
export type Guide =
  | { name: string; type: 'color'; color: string; role?: string; from?: string; token?: CharteLink }
  | { name: string; type: 'gradient'; stops: string[]; blend?: Blend; shape?: GradStyle; role?: string; from?: string; token?: CharteLink }
  | ImageGuide;
/**
 * Lien d'un champ (ou d'une couleur du document) vers un jeton de la charte : son identifiant, le niveau qui donnait
 * la valeur et sa version au moment de l'usage. La valeur du champ elle-même est l'instantané : le rendu ne lit qu'elle.
 */
export interface CharteLink {
  t: string;
  at: import('@ftd/core').CharteLevel;
  v: number;
  /** Instantané pris en mode sombre (fond et premier plan). */
  m?: 'dark';
  /** Valeur retouchée sur ce document : le lien est gardé (pour y revenir) mais ne suit plus le jeton. */
  own?: true;
}
/** Champs d'un objet qui peuvent suivre un jeton de la charte (les couleurs passent par les guides). */
export type CharteField = 'border' | 'border.width' | 'radius' | 'text.font' | 'text.style';
/**
 * Revêtement tiré d'une image ou d'une illustration : il prend la place d'une couleur ou d'un dégradé.
 * `src` : l'image (adresse de la bibliothèque ou image posée sur la page) ; `thumb` : sa vignette pour les pastilles ;
 * `tone` : sa teinte moyenne, prise là où il faut une seule couleur (pinceaux, lueurs, aperçus) ;
 * `ar` : ses proportions (largeur / hauteur). Le repère de l'objet en règle le centre, l'orientation et l'échelle.
 */
export type ImageGuide = { name: string; type: 'image'; src: string; thumb?: string; tone?: string; ar?: number; role?: string; from?: string };
/** Teintes moyennes des images déjà chargées (par adresse), quand le revêtement n'a pas encore la sienne. */
export const imageTones = new Map<string, string>();

/** Mode d'un dégradé : le long d'un axe, en cercle, autour d'un centre (angle), en losange. */
export type GradMode = 'linear' | 'radial' | 'conic' | 'diamond';
/**
 * Forme d'un dégradé, dans la boîte de l'objet qu'il colore (0..1 sur chaque côté).
 * `angle` en degrés (0 = vers la droite, 90 = vers le bas) ; `spread` : étendue (1 = la boîte) ;
 * `repeat` : nombre de passages ; `mirror` : un passage sur deux à l'envers ; `ellipse` : le radial suit la boîte.
 */
export interface GradShape {
  mode: GradMode;
  cx: number;
  cy: number;
  angle: number;
  spread: number;
  repeat: number;
  mirror?: boolean;
  ellipse?: boolean;
}
/** Ce que la palette retient d'un dégradé : son mode et ses répétitions. */
export type GradStyle = Pick<GradShape, 'mode' | 'repeat' | 'mirror' | 'ellipse'>;
/** Ce que chaque objet retient : où se pose le dégradé (centre, angle, étendue), réglé avec le repère sur l'objet. */
export type GradPlace = Pick<GradShape, 'cx' | 'cy' | 'angle' | 'spread'>;
/** Sans forme enregistrée : l'ancien dégradé, du haut vers le bas. */
export const DEFAULT_SHAPE: GradShape = { mode: 'linear', cx: 0.5, cy: 0.5, angle: 90, spread: 1, repeat: 1 };
/** Forme d'un dégradé sur un objet : le style de la palette, posé selon le repère de l'objet ; undefined = ancien dégradé. */
export function shapeOf(g: Guide | undefined, place?: GradPlace): GradShape | undefined {
  if (g?.type !== 'gradient' || (!g.shape && !place)) return undefined;
  const st = g.shape;
  return { ...DEFAULT_SHAPE, ...(st ? { mode: st.mode, repeat: st.repeat, mirror: st.mirror, ellipse: st.ellipse } : {}), ...(place ? { cx: place.cx, cy: place.cy, angle: place.angle, spread: place.spread } : {}) };
}

/** Arrêts d'un dégradé (position 0..1, couleur) selon sa transition. */
export function blendStops(stops: string[], blend: Blend = 'smooth'): Array<[number, string]> {
  const n = stops.length;
  if (n < 2 || blend === 'smooth') return stops.map((c, i) => [i / Math.max(1, n - 1), c]);
  // aplats de même largeur ; « faible » fond les bords sur un tiers de la largeur d'un aplat
  const half = blend === 'soft' ? 0.17 / n : 0;
  const out: Array<[number, string]> = [];
  stops.forEach((c, i) => {
    const a = i / n;
    const b = (i + 1) / n;
    out.push([i === 0 ? 0 : a + half, c], [i === n - 1 ? 1 : b - half, c]);
  });
  return out;
}
/** Le même dégradé en CSS, pour les pastilles et aperçus. */
export const cssGradient = (stops: string[], blend: Blend | undefined, angle = '135deg') =>
  stops.length > 1
    ? `linear-gradient(${angle}, ${blendStops(stops, blend)
        .map(([p, c]) => `${c} ${(p * 100).toFixed(2)}%`)
        .join(',')})`
    : (stops[0] ?? '#888888');

/** Modes de projection du pinceau. */
export type BrushKind = 'aquarelle' | 'acrylic' | 'roller' | 'spray' | 'glitter' | 'hair' | 'stamp' | 'branch' | 'burn';

export interface Stroke {
  brush: BrushKind;
  guide: number;
  /** Rayon du pinceau en fraction du petit côté du format. */
  size: number;
  opacity: number;
  seed: number;
  pts: Pt[];
  /**
   * Aquarelle : passe humide à laquelle appartient le trait. Les traits d'une même passe se
   * mêlent sur le papier mouillé (couleurs fondues, un seul liseré) ; une passe séchée se recouvre en glacis.
   */
  wash?: number;
  /** Outil Tampons : motif posé à chaque point, et dilution de l'encre (0 = encre pleine, 1 = très diluée). */
  stamp?: string;
  dilution?: number;
  /** Forme de la brosse (aquarelle, acrylique, rouleau) : ronde, plate, croix, triangle, râteau 2 à 5 dents, épis ; l'angle est porté par chaque point (Pt.r). */
  tip?: BrushTip;
  /** Tampon essuyé : après l'empreinte, le geste étire l'encre au lieu d'imprimer une traînée. */
  wipe?: boolean;
  /** Tampon semé : copies du motif éparpillées le long du geste, tournées dans son sens, mises en perspective au hasard. */
  sow?: { density: number; spread: number; persp: number };
  /** Motif rempli : ses formes prennent le dégradé du guide. */
  filled?: boolean;
  /** Pinceau Ramures : nombre de ramifications, convergence (0 = elles s'arrêtent au contact, 1 = elles se croisent), poussée (0..1). */
  branches?: number;
  converge?: number;
  grow?: number;
  /** Pinceau Ramures : taille du noyau de couleur au point de départ (0 = aucun, 1 = plein). */
  core?: number;
  /**
   * Moteur Ramification : trait parti d'une ramification déjà posée (même rendu, même couche). Son
   * premier point est sur la branche touchée ; il en reprend l'épaisseur (`w`, en unités du petit
   * côté) et la teinte (`f`, place dans le guide `g` de la branche touchée) au lieu de repartir d'un cœur
   * neuf ; d'une autre couleur, il part de la sienne et la fond vers la nouvelle.
   */
  join?: { w: number; f: number; g?: number };
  /** Moteur Ramification : rendu autre que les Ramures (électricité, givre). */
  ramify?: import('./ramify').Ramify;
  /**
   * Pinceau Particules (ancien Paillettes) : matière des grains, resserrage (0 = nuage, 1 = traînées),
   * courbure des trajectoires (−1..1), densité (0..1) et cumul (0 = grains séparés, 1 = ils fusionnent en se posant).
   * La poussée (`grow`) allonge les trajectoires tant que la pointe reste posée.
   */
  matter?: import('./particles').Matter;
  focus?: number;
  bend?: number;
  density?: number;
  pool?: number;
  /** Pinceau Poils : longueur des brins (0..1, 0.3 par défaut) et frisure (0 = raides, 0.5 = ondulés comme l'alpaga, 1 = bouclés comme le mouton). */
  hairLen?: number;
  curl?: number;
  /** Pinceau Brûlure : largeur de la marge roussie et carbonisée autour du trou (0..1). */
  char?: number;
  /** Pinceau Brûlure : false = la couche n'est pas percée, seule la marge la teinte. */
  hole?: boolean;
  /** Élément Feu : hauteur des flammes sur le front (0..1). Présent = la brûlure est un feu ; il brûle (braises, flammes) jusqu'à ce qu'on l'éteigne (`out`). */
  flame?: number;
  out?: boolean;
  /** Second moteur d'un feu (étincelles, fumée) : peint au-dessus de la couche avec les flammes, tant que le feu brûle. */
  over?: boolean;
}

export type BorderStyle = 'round' | 'straight' | 'torn' | 'stamp' | 'burst' | 'double';
export type GlowStyle = 'neon' | 'laser' | 'electric' | 'particles' | 'smoke' | 'halo' | 'aura' | 'fire' | EdgeElementStyle;
/** Lueurs tirées des éléments : le moteur de l'élément suit le contour de l'objet (voir EDGE_ELEMENTS). */
export type EdgeElementStyle = 'bolt' | 'frost' | 'sparks' | 'dust' | 'glitter' | 'drops' | 'veins' | 'fur';
export type LayerKind = 'surface' | 'support' | 'photo' | 'shape' | 'text';
export type ShapeKind = 'star' | 'circle' | 'arch' | 'blob' | 'rounded' | 'triangle' | import('./silhouettes').SilhouetteKind;

export type Pin = boolean | 'margin' | 'zone';
export type LayerBlend = PartBlend;
/** Fusions proposées, dans l'ordre de l'onglet Support : [mode, nom, aide]. */
export const LAYER_BLENDS: Array<[LayerBlend | undefined, string, string]> = [
  [undefined, 'Normal', 'L’objet couvre ce qui est dessous'],
  ['screen', 'Lumière', 'Le noir disparaît : l’objet éclaire ce qui est dessous'],
  ['lighter', 'Addition', 'Les clartés s’additionnent, comme des néons qui se croisent'],
  ['multiply', 'Produit', 'Le blanc disparaît : l’objet assombrit ce qui est dessous'],
  ['overlay', 'Incrustation', 'Renforce les contrastes de ce qui est dessous'],
];

/** Une vue d'un personnage en plusieurs angles. */
export interface CharView {
  /** face, trois-quarts, profil ou dos. */
  view: string;
  /** Image de la vue (vide pour la vue montrée : elle est dans `src`). */
  src: string;
  /** Proportions de l'image (largeur / hauteur). */
  ratio: number;
  /** Articulations calées sur cette vue (voir anim.j). */
  j?: string;
  cut?: string;
  molded?: Layer['molded'];
  /** Vue tirée d'une autre en miroir (refaite si l'autre change). */
  mirror?: number;
}

export interface Layer {
  id: string;
  name: string;
  kind: LayerKind;
  /** Surface de premier plan : transparente, toujours au-dessus de tout, elle porte les éléments qui flottent (fumée, particules…). Une seule par page, kind 'surface'. */
  front?: boolean;
  /** Ancrage dans les repères : la couche suit ce point d'un format à l'autre. */
  anchor: { frame: AnchorFrame; point: string };
  /** Décalage du centre par rapport à l'ancrage, en fraction du format. */
  dx: number;
  dy: number;
  /** Point de l'objet posé sur l'ancrage (un sommet ou un milieu de côté) : décalage depuis le centre, en fraction de la largeur et de la hauteur de la boîte. Absent = le centre. */
  grip?: { x: number; y: number };
  /** Taille de la boîte en fraction du petit côté (ignorée pour la surface de fond). */
  w: number;
  h: number;
  /** Découpe : tracé SVG (pair-impair) en coordonnées de la couche ; absente = la forme, sinon la boîte entière. */
  cut?: string;
  /** Ancienne découpe polygonale (documents antérieurs), convertie au chargement. */
  mask?: Pt[];
  shape?: ShapeKind;
  /** Rayon des coins (rectangle arrondi, polygone généré), en fraction du petit côté de la boîte ; absent = celui d'origine (18 % pour le rectangle arrondi, coins vifs pour le polygone). */
  radius?: number;
  /** Champs liés à un jeton de la charte ; la valeur du champ reste l'instantané. */
  tokens?: Partial<Record<CharteField, CharteLink>>;
  /**
   * Modelé (outil Modeler) : la découpe a été tirée ou repoussée, elle est dans `cut`.
   * On garde la découpe d'avant (absente = celle de la forme ou du texte) et le cadre actuel
   * dans le repère de la boîte d'origine, pour pouvoir revenir à la forme ou au texte.
   * `mesh` : la surface (teinte, dégradé, image) suit le modelage : les nœuds d'une grille régulière posée sur la boîte d'origine
   * (MOLD_GRID + 1 nœuds de côté, rangée par rangée, x puis y), déplacés comme le contour, dans le repère de la boîte d'origine.
   */
  molded?: { cut?: string; frame: [number, number, number, number]; mesh?: number[] };
  /** Texte : contenu et typographie ; la découpe suit les lettres. */
  text?: import('./text').TextStyle;
  /** Guide de couleur du support ou de la forme. */
  guide: number;
  /** Où se pose le dégradé de son guide sur cet objet (centre, angle, étendue) : propre à l'objet. */
  grad?: GradPlace;
  /** Photo (URL ou data URI). */
  src?: string;
  /**
   * Personnage en plusieurs angles : une image par vue (face, trois-quarts, profil, dos), chacune avec ses proportions,
   * son squelette calé (`j`) et sa découpe. La vue montrée est `view` : son image est `src`, sa place dans la liste reste vide.
   */
  views?: CharView[];
  /** Vue montrée d'un personnage en plusieurs angles. */
  view?: string;
  /** Sens où regarde un objet à plusieurs vues : « gauche », sinon la droite de l'image. */
  facing?: string;
  /** Élément de bibliothèque d'origine (« image/<id> ») : l'instance n'en garde que les écarts. */
  ref?: string;
  /** Hauteur au-dessus de la page (0..1) : l'ombre portée en découle. En dessous de 0, c'est `inner` (creux). */
  height: number;
  /** Opacité de la couche entière (0..1, 1 par défaut). */
  opacity?: number;
  /**
   * Fusion avec ce qui est dessous : 'screen' (Lumière : le noir disparaît, une illustration sur fond noir
   * ou une fumée s'ajoute à la lumière), 'lighter' (Addition : les clartés s'additionnent, comme des néons),
   * 'multiply' (Produit : le blanc disparaît), 'overlay' (Incrustation). Absent = normal.
   */
  blend?: LayerBlend;
  /** Relief sculpté (outil Modeler, mode Relief) : carte de hauteurs éclairée par la lampe. */
  bump?: import('./bump').Bump;
  /** Biseau (0..1) : largeur du relief au bord, éclairé par la lampe (scene.ts drawBevel). */
  bevel?: number;
  /** Extrusion (0..1) : l'objet prend de l'épaisseur, comme un bloc découpé ; toutes ses pièces solidaires la partagent. */
  extrude?: number;
  /** Volume de la forme, tiré de son contour (indépendant du matériau). */
  volume?: Volume;
  /** Profil du biseau : arrondi (par défaut) ou chanfrein. Remplacé par `bevelSoft`, lu quand celui-ci manque. */
  bevelProfile?: 'round' | 'chamfer';
  /** Douceur du biseau (0 = chanfrein, 0,5 = arrondi, 1 = très doux). */
  bevelSoft?: number;
  /** Orientation du biseau : 'vertical' = arêtes verticales (pentes à gauche et à droite, comme une colonne),
   *  'horizontal' = pentes en haut et en bas ; absent = tout autour. */
  bevelAxis?: 'vertical' | 'horizontal';
  /** Hauteur du biseau (-1..1, absent = 0) : à 0 la pente monte d'autant qu'elle est large ; à 1 quatre fois plus haut, à -1 quatre fois plus bas. */
  bevelHeight?: number;
  /** Le biseau commence au bord ajouté (et non à la découpe). */
  bevelBorder?: boolean;
  /** Rotation autour du centre de la boîte, en radians. */
  rot?: number;
  /** Centre de rotation en coordonnées de la couche ; absent = centre du cadre des poignées. */
  pivot?: { u: number; v: number };
  /** Bord : style, guide de la palette, largeur (fraction du petit côté). */
  border?: { style: BorderStyle; guide: number; width: number; /** Seconde couleur (double bord). */ guide2?: number; /** Double bord : écart entre les deux bandes, en largeurs de bande (0..3, absent = collées). */ gap?: number };
  /** Rognage de la découpe (0..1 chacun) : bords flous, flottants arrondis, dents en zigzag. */
  trim?: { blur: number; float: number; zigzag: number; /** Aléa des dents (0 = régulières, 1 = déchiquetées). */ chaos?: number };
  /** Générateur de forme : polygone régulier de `sides` côtés ; `depth` (0..0.95) creuse le milieu de chaque côté vers le centre (étoile). */
  gen?: { sides: number; depth: number };
  /** Forme animée : la découpe suit le temps (compte à rebours, oiseau, hélice…). Ignorée une fois la découpe modelée. */
  anim?: import('./anim').Anim;
  /** Mouvement général : consignes posées sur la frise (déplacement, rotation, taille, hauteur), ajoutées à celle du sticker. */
  motion?: import('./anim').Move[];
  /** Proportions libres : les poignées étirent la largeur et la hauteur séparément. */
  free?: boolean;
  /**
   * Sans surface : seuls le bord et la lueur se dessinent, le long de la découpe. La teinte, le vernis,
   * la matière, la peinture et le volume restent sur l'objet, gardés de côté.
   */
  hollow?: boolean;
  /**
   * Surface inversée (masque) : la surface couvre toute la page sauf la découpe, qui devient une fenêtre
   * sur ce qui est dessous. Teinte, matière, vernis, volume, bord et lueur se posent sur cette plaque.
   */
  invert?: boolean;
  /**
   * Masque de découpe : l'objet découpe les autres pièces de son ensemble, qui ne se voient plus que dans sa
   * découpe (hors de sa fenêtre pour une surface inversée). Sa surface reste dessous ; son bord et sa lueur passent par-dessus.
   * 'hole' (Percer) : l'inverse, la découpe troue les autres pièces et l'objet lui-même ne se dessine pas (bord et lueur gardés).
   */
  clipMask?: boolean | 'hole';
  /** Peinture posée sur le cache d'une surface inversée : points dans le repère de la plaque (la page et son débord), elle reste en place quand la fenêtre bouge. */
  platePaint?: Stroke[];
  /** Place du dégradé (ou de l'image) sur le cache d'une surface inversée, dans le repère de la plaque ; absente = celle de l'objet, reportée sur la plaque. */
  plateGrad?: GradPlace;
  /** Ombre intérieure (0..1). */
  inner?: number;
  /** Lueur autour de la découpe : style, guide, distance au bord et largeur (0..1). */
  glow?: { style: GlowStyle; guide: number; distance: number; width: number };
  /** Bords de la découpe aimantés sur les bords de la page : tenus au changement de format. */
  /** Bords tenus : true = bord de la page, 'margin' = ligne de la marge, 'zone' = ligne de la zone d'intérêt. */
  pins?: { left?: Pin; right?: Pin; top?: Pin; bottom?: Pin };
  /** Style photographique (outil Transformer). */
  look?: LookSettings;
  /** Matière de la forme ou de l'image (outil Matière), une seule. */
  material?: Fx;
  /** Effets cumulés (outil Transformer). */
  fx?: Fx[];
  /** Emplacement du gabarit : un rôle (titre, infos, image, signature), null = libre (le rangement n'y touche pas), absent = deviné. */
  role?: import('@ftd/core').ZoneRole | null;
  /** Objets solidaires : même identifiant de groupe, déplacés, tournés et agrandis ensemble. */
  link?: string;
  visible: boolean;
  /** Verrouillé : plus de déplacement, de peinture ni de réglage (le verrou, la visibilité et le nom restent libres). */
  locked?: boolean;
  strokes: Stroke[];
}

/** Ce que l'appareil photo fait de la page : transformation globale et déformation de l'objectif. */
export interface SceneLook {
  /** Transformation (groupe « effet ») posée sur toute la scène. */
  fx?: Fx;
  /** Objectif : distorsion −1 (coussinet) … +1 (barillet), vignettage et franges colorées 0..1. */
  lens?: { warp: number; vignette: number; fringe: number };
  /** Appareil : mise au point sur un objet (absent = sur la feuille) et ouverture 0 (tout net) … 1 (f/1.4, flou fort). */
  camera?: {
    focus?: string;
    /** Hauteur mise au point quand la bague est tournée entre deux objets (sans objet visé). */
    at?: number;
    aperture: number;
    /** Mise au point automatique : l'objet sélectionné devient l'objet net. */
    follow?: boolean;
  };
}

export interface Lamp {
  x: number;
  y: number;
  z: number;
  color: string;
  /** Teinte de la palette d'où vient la couleur (absente = lumière blanche ou couleur libre). */
  guide?: number;
}

export interface Target {
  channel?: string;
  format: string;
  palette?: string;
  /** Marges de la publication, côté par côté (zones mortes de certains réseaux) ; sinon celle du média. */
  margins?: Margins;
  /** Zone d'intérêt de la publication, depuis le bord de la page et dans la marge ; sinon celle du média. */
  zone?: Margins;
  /** Résolution d'export : largeur en pixels (la hauteur suit le format) ; sinon celle du format. */
  width?: number;
  /** Titre donné à la publication ; sinon « réseau · format ». */
  name?: string;
  /** Mode sombre de la charte : seuls le fond et le premier plan changent ; absent = clair. */
  mode?: import('@ftd/core').CharteMode;
  /** Gabarit de mise en page de la publication (et sa version, ses réglages). */
  layout?: import('@ftd/core').LayoutRef;
}

/** Les objets propres à une publication qui n'est pas affichée, et sa scène (la mise au point vise un de ses objets). */
export interface PubPage {
  layers: Layer[];
  scene?: SceneLook;
}

/** Marges côté par côté, en fraction du petit côté du format (positives vers l'intérieur). */
export interface Margins {
  top: number;
  right: number;
  bottom: number;
  left: number;
}
export const uniformMargins = (m = 0): Margins => ({ top: m, right: m, bottom: m, left: m });
export const hasMargins = (m: Margins) => !!(m.top || m.right || m.bottom || m.left);
/** Marges du document : côté par côté si réglées, sinon la marge unique d'avant. */
export const docMargins = (d: { margin?: number; margins?: Margins }): Margins => d.margins ?? uniformMargins(d.margin ?? 0);

export interface Doc {
  formatId: string;
  frame: AnchorFrame;
  /** Densité des points d'ancrage de la répartition (1 = demis … 6 = vingt-quatrièmes), 3 par défaut. */
  density?: number;
  /** Marge des repères autour du bord du format, en fraction du petit côté (-0.25..0.25) : positive vers l'intérieur. */
  margin?: number;
  /** Marges côté par côté (remplacent `margin` quand elles sont là). */
  margins?: Margins;
  /** Zone d'intérêt : cadre de l'essentiel, depuis le bord de la page, toujours dans la marge. */
  zone?: Margins;
  /** Points d'ancrage ajoutables (cases à cocher), tous présents par défaut : sommets et milieux des côtés de la page et de la marge, points des bords en répartition. */
  points?: AnchorExtras;
  guides: Guide[];
  /** Animation : période de référence (s) et nombre de périodes ; la page animée dure leur produit, puis boucle. */
  timing?: import('./anim').Timing;
  /** Cibles du document (média, format, variante) ; `target` est celle affichée. */
  targets?: Target[];
  target?: number;
  /**
   * Les objets de chaque publication, alignés sur `targets` : chaque publication a sa propre disposition.
   * Celle affichée vit dans `layers` et `scene` (sa case vaut null) ; absent dans un document d'avant, où elles partageaient leurs objets.
   */
  pubs?: (PubPage | null)[];
  /** Occasion dont part le document. */
  operation?: string;
  /** Campagne à laquelle il contribue. */
  campaign?: string;
  /** Texte qui accompagne la publication (légende du post). */
  caption?: string;
  /** Lumière unique : direction d'où elle vient (degrés, 0 = haut, sens horaire). */
  light: number;
  /** Lampe au-dessus de la feuille : position (fractions de la page, peut sortir de la page), hauteur 0..1 et couleur. */
  lamp?: Lamp;
  /** Rendu de la scène entière, après la lumière : une transformation et l'objectif. */
  scene?: SceneLook;
  layers: Layer[];
  /** Palette de matières (« Mes matières ») : des supports nommés, liés aux objets qui les portent. */
  materials?: PaletteMatter[];
  /** Palette de vernis (« Mes vernis »). */
  varnishes?: PaletteMatter[];
  /** Palette de bords (« Mes bords ») : un bord, une lueur ou un rognage nommé, à déposer sur un objet. */
  edges?: PaletteEdge[];
  /** Charte du document : ses seuls ajouts et surcharges (la campagne puis la marque donnent le reste). */
  charte?: import('@ftd/core').Charte;
  /** Gabarit de mise en page d'un document sans liste de publications (sinon il est sur la publication). */
  layout?: import('@ftd/core').LayoutRef;
  /** Gelé (date) : le document ne suit plus la charte, seuls ses instantanés comptent ; une mise à jour se propose, jamais d'office. */
  frozen?: string;
}

/** Une entrée de la palette de bords : un seul des trois emplacements (bord, lueur ou rognage), avec tous ses réglages. */
export interface PaletteEdge {
  id: string;
  name: string;
  border?: Layer['border'];
  glow?: Layer['glow'];
  trim?: Layer['trim'];
}

/** Une entrée des palettes de matières ou de vernis : un réglage nommé, partagé par les objets qui y sont liés (Fx.ref). */
export interface PaletteMatter {
  id: string;
  name: string;
  fx: import('./fx').Fx;
}

/** Formats de l'atelier : ceux d'origine, puis ceux du catalogue du site une fois chargé (setCatalog). */
export const FORMATS: Format[] = [...DEFAULT_FORMATS];
export const formatOf = (id: string) => FORMATS.find((f) => f.id === id) ?? FORMATS[0]!;

/** Bords perdus de la surface de fond, en fraction du petit côté. */
export const BLEED = 0.03;

/** Boîte d'une couche en unités du format : centre, largeur, hauteur. */
export function layerBox(l: Layer, f: Format): { cx: number; cy: number; w: number; h: number } {
  const m = Math.min(f.width, f.height);
  if (l.kind === 'surface') return { cx: f.width / 2, cy: f.height / 2, w: f.width + 2 * BLEED * m, h: f.height + 2 * BLEED * m };
  let a = { x: 0.5, y: 0.5 };
  try {
    a = resolvePoint(l.anchor.frame, l.anchor.point, f);
  } catch {
    /* ancrage absent de ce format : centre */
  }
  const gx = (l.grip?.x ?? 0) * l.w * m;
  const gy = (l.grip?.y ?? 0) * l.h * m;
  return { cx: (a.x + l.dx) * f.width - gx, cy: (a.y + l.dy) * f.height - gy, w: l.w * m, h: l.h * m };
}

/** Point d'ancrage d'une couche sur la page : son centre décalé de dx, dy, ou le sommet / milieu de côté qui s'y accroche. */
export function anchorPointOf(l: Layer, f: Format) {
  const b = layerBox(l, f);
  const m = Math.min(f.width, f.height);
  return { x: b.cx + (l.grip?.x ?? 0) * l.w * m - l.dx * f.width, y: b.cy + (l.grip?.y ?? 0) * l.h * m - l.dy * f.height };
}

/** La même couche sans point d'accroche : le décalage dx, dy garde la boîte en place. */
export function ungrip(l: Layer, f: Format): Layer {
  if (!l.grip) return l;
  const m = Math.min(f.width, f.height);
  return { ...l, grip: undefined, dx: l.dx - (l.grip.x * l.w * m) / f.width, dy: l.dy - (l.grip.y * l.h * m) / f.height };
}

/** Dénominateurs de la répartition selon la densité choisie. */
export const DENSITY_STEPS: number[][] = [[2], [2, 3], [2, 3, 4], [2, 3, 4, 6], [12], [24]];
// densité du document ouvert : réglée par l'atelier, lue par tous les calculs d'ancrage
export const DEFAULT_DENSITY = 4;
let density = DEFAULT_DENSITY;
/** Repères de placement : un réglage global (Préférences), les mêmes pour tous les documents, pour passer d'un format à l'autre. */
let guideFrame: AnchorFrame = 'repartition';
export const setGuideFrame = (fr: AnchorFrame | undefined) => (guideFrame = fr ?? 'repartition');
export const guideFrameNow = (): AnchorFrame => guideFrame;
export const setAnchorDensity = (d: number | undefined) => (density = Math.max(1, Math.min(DENSITY_STEPS.length, d ?? DEFAULT_DENSITY)));
/** Marge des repères d'une page neuve : 5 % du petit côté. */
export const DEFAULT_MARGIN = 0.05;
// marges des repères du document ouvert : les points se répartissent dans le format rentré (ou agrandi) de ces marges
let margins: Margins = uniformMargins(0);
// zone d'intérêt du document ouvert, toujours dans la marge (null : pas de zone)
let zone: Margins | null = null;
const clampM = (v: number) => Math.max(-0.25, Math.min(MAX_MARGIN, v || 0));
/** Marge et zone d'intérêt montent jusqu'à 45 % du petit côté depuis chaque bord. */
export { MAX_MARGIN, MAX_ZONE };
const SIDES4 = ['top', 'right', 'bottom', 'left'] as const;
/** Zone ramenée dans la marge, côté par côté ; null quand elle se confond avec la marge. */
export function zoneWithin(m: Margins, z: Margins | undefined | null): Margins | null {
  if (!z) return null;
  const out = { ...m };
  let wider = false;
  for (const k of SIDES4) {
    out[k] = Math.max(m[k], Math.min(MAX_ZONE, z[k] || 0));
    if (out[k] > m[k] + 1e-4) wider = true;
  }
  return wider ? out : null;
}
export const setAnchorMargin = (m: number | Margins | undefined, z?: Margins | null) => {
  const x = typeof m === 'object' ? m : uniformMargins(m ?? 0);
  margins = { top: clampM(x.top), right: clampM(x.right), bottom: clampM(x.bottom), left: clampM(x.left) };
  zone = zoneWithin(margins, z);
};
/** Cadres des repères d'un document : sa marge et sa zone d'intérêt. */
export const setAnchorFrames = (d: { margin?: number; margins?: Margins; zone?: Margins }) => setAnchorMargin(docMargins(d), d.zone);
const fracOf = (x: Margins, f: Format) => {
  const m = Math.min(f.width, f.height);
  return { l: (x.left * m) / f.width, r: (x.right * m) / f.width, t: (x.top * m) / f.height, b: (x.bottom * m) / f.height };
};
/** Marges en fraction de la largeur (gauche, droite) et de la hauteur (haut, bas) du format. */
export const marginOf = (f: Format) => fracOf(margins, f);
/** Zone d'intérêt, de même ; la marge quand il n'y en a pas. */
export const zoneOf = (f: Format) => fracOf(zone ?? margins, f);
export const hasZone = () => !!zone;
const linesOf = (x: Margins, f: Format) => {
  const { l, r, t, b } = fracOf(x, f);
  return { left: l * f.width, right: f.width - r * f.width, top: t * f.height, bottom: f.height - b * f.height };
};
/** Lignes où un bord d'objet peut se tenir, en unités du format : la page, la marge si elle existe, la zone d'intérêt si elle existe. */
export function edgeLines(f: Format) {
  const page = { left: 0, right: f.width, top: 0, bottom: f.height };
  return { page, margin: hasMargins(margins) ? linesOf(margins, f) : null, zone: zone ? linesOf(zone, f) : null };
}
/** Coordonnée de la ligne tenue par un bord (la zone absente se replie sur la marge, la marge absente sur la page). */
export const pinLine = (f: Format, side: 'left' | 'right' | 'top' | 'bottom', p: Pin | undefined) => {
  const e = edgeLines(f);
  if (p === 'zone' && e.zone) return e.zone[side];
  return (p === 'margin' || p === 'zone') && e.margin ? e.margin[side] : e.page[side];
};
/** Point du référentiel (0..1) ramené dans la zone des repères. */
function inset<T extends { x: number; y: number }>(a: T, f: Format, by: Margins = margins): T {
  if (!hasMargins(by)) return a;
  const { l, r, t, b } = fracOf(by, f);
  return { ...a, x: l + a.x * (1 - l - r), y: t + a.y * (1 - t - b) };
}

/** Familles de points qu'on coche en plus de ceux du référentiel. */
export interface AnchorExtras {
  /** Sommets : les coins de la page, de la marge et de la zone d'intérêt. */
  corners?: boolean;
  /** Milieux des côtés de la page, et ceux de la marge. */
  sides?: boolean;
  /** Répartition : les lignes de partage prolongées jusqu'aux bords extérieurs. */
  edges?: boolean;
  /** L'objet s'accroche aussi par ses sommets… */
  objCorners?: boolean;
  /** … et par le milieu de ses côtés (le centre s'accroche toujours). */
  objSides?: boolean;
}
export const ANCHOR_EXTRAS: Array<{ key: keyof AnchorExtras; label: string; hint: string; frame?: AnchorFrame; obj?: boolean }> = [
  { key: 'objCorners', label: 'Sommets de l’objet', hint: 'Un coin de l’objet s’accroche aux repères', obj: true },
  { key: 'objSides', label: 'Milieux des côtés de l’objet', hint: 'Le milieu d’un côté de l’objet s’accroche aux repères', obj: true },
  { key: 'corners', label: 'Sommets', hint: 'Les coins de la page, de la marge et de la zone d’intérêt' },
  { key: 'sides', label: 'Milieux des côtés', hint: 'Le milieu de chaque côté de la page, de la marge et de la zone d’intérêt' },
  { key: 'edges', label: 'Points des bords', hint: 'Les lignes de partage (½, ⅓…) touchent les bords extérieurs', frame: 'repartition' },
];
// familles cochées du document ouvert (absentes = cochées)
let extras: AnchorExtras = {};
export const setAnchorExtras = (e: AnchorExtras | undefined) => (extras = e ?? {});
export const extraOn = (e: AnchorExtras | undefined, k: keyof AnchorExtras) => e?.[k] !== false;

/** Points de l'objet qui peuvent s'accrocher, en fraction de sa boîte depuis le centre : le centre, puis les familles cochées. */
export function objectGrips(e: AnchorExtras | undefined): Array<{ x: number; y: number }> {
  const out = [{ x: 0, y: 0 }];
  if (extraOn(e, 'objSides')) out.push({ x: 0, y: -0.5 }, { x: 0.5, y: 0 }, { x: 0, y: 0.5 }, { x: -0.5, y: 0 });
  if (extraOn(e, 'objCorners')) out.push({ x: -0.5, y: -0.5 }, { x: 0.5, y: -0.5 }, { x: 0.5, y: 0.5 }, { x: -0.5, y: 0.5 });
  return out;
}

// sommets et milieux posés sur la page (« page h0 v1/2 ») ou sur le cadre des marges (« marge h1 v0 »)
const FRAME_PT = /^(page|marge|zone)\s+h(\S+)\s+v(\S+)$/;

/** Position (0..1) d'un point d'ancrage nommé, marge comprise. */
export function resolvePoint(frame: AnchorFrame, id: string, f: Format): { x: number; y: number } {
  const m = FRAME_PT.exec(id.trim());
  if (m) {
    const p = { x: parseFraction(m[2]!), y: parseFraction(m[3]!) };
    return m[1] === 'marge' ? inset(p, f) : m[1] === 'zone' ? inset(p, f, zone ?? margins) : p;
  }
  return inset(resolveAnchor(frame, id, f), f);
}

/** Points d'ancrage du référentiel ; la répartition suit la densité (les fractions y sont libres). Puis les familles cochées. */
export function anchorsOf(frame: AnchorFrame, f: Format) {
  let pts: AnchorPoint[];
  if (frame !== 'repartition') pts = anchorsFor(frame, f).map((a) => inset(a, f));
  else {
    const fr = [...new Set(DENSITY_STEPS[density - 1]!.flatMap((n) => Array.from({ length: n - 1 }, (_, i) => (i + 1) / n)))].sort((a, b) => a - b);
    const id = (x: number, y: number) => `h${formatFraction(x, 24)} v${formatFraction(y, 24)}`;
    pts = fr.flatMap((x) => fr.map((y) => inset({ id: id(x, y), frame, x, y }, f)));
    // les lignes de partage prolongées jusqu'au cadre extérieur (la marge, sinon la page)
    if (extraOn(extras, 'edges'))
      for (const t of fr) for (const e of [0, 1]) pts.push(inset({ id: id(t, e), frame, x: t, y: e }, f), inset({ id: id(e, t), frame, x: e, y: t }, f));
  }
  const frames: Array<'page' | 'marge' | 'zone'> = [...(hasMargins(margins) ? (['marge'] as const) : []), ...(zone ? (['zone'] as const) : []), 'page'];
  const add = (u: number[][]) => {
    for (const box of frames)
      for (const [x, y] of u) {
        const a = { id: `${box} h${formatFraction(x!)} v${formatFraction(y!)}`, frame, x: x!, y: y! };
        pts.push(box === 'marge' ? inset(a, f) : box === 'zone' ? inset(a, f, zone!) : a);
      }
  };
  if (extraOn(extras, 'sides')) add([[0.5, 0], [1, 0.5], [0.5, 1], [0, 0.5]]);
  if (extraOn(extras, 'corners')) add([[0, 0], [1, 0], [1, 1], [0, 1]]);
  // un même endroit ne garde que son premier nom (le point du référentiel avant le sommet ajouté)
  const seen = new Set<string>();
  return pts.filter((a) => {
    const k = `${Math.round(a.x * 1e6)},${Math.round(a.y * 1e6)}`;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

/** Ancrage le plus proche d'un point du format, avec le décalage qui garde la position exacte. */
export function anchorFor(frame: AnchorFrame, f: Format, x: number, y: number) {
  const a = nearestAnchor(anchorsOf(frame, f), x / f.width, y / f.height, f);
  return { anchor: { frame, point: a.id }, dx: x / f.width - a.x, dy: y / f.height - a.y, at: a };
}

/** Formes que le générateur sait refaire, avec leurs réglages d'origine. */
export const GEN_DEFAULTS: Partial<Record<string, { sides: number; depth: number }>> = {
  star: { sides: 5, depth: 0.55 },
  triangle: { sides: 3, depth: 0 },
  pentagon: { sides: 5, depth: 0 },
  hexagon: { sides: 6, depth: 0 },
  octagon: { sides: 8, depth: 0 },
};
/** Polygone ou étoile générés, inscrits dans le cercle de la boîte. */
export function genPath(g: { sides: number; depth: number }): Pt[] {
  const n = Math.max(3, Math.min(48, Math.round(g.sides)));
  const pts: Pt[] = [];
  const inner = 0.5 * Math.cos(Math.PI / n) * (1 - Math.max(0, Math.min(0.95, g.depth)));
  for (let i = 0; i < n; i++) {
    const a = -Math.PI / 2 + (i * 2 * Math.PI) / n;
    pts.push({ x: 0.5 + Math.cos(a) * 0.5, y: 0.5 + Math.sin(a) * 0.5 });
    if (g.depth > 0.001) {
      const b = a + Math.PI / n;
      pts.push({ x: 0.5 + Math.cos(b) * inner, y: 0.5 + Math.sin(b) * inner });
    }
  }
  return pts;
}

/** Rayon d'origine du rectangle arrondi. */
export const ROUNDED_RADIUS = 0.18;
/** Coins arrondis d'un contour fermé : chaque sommet devient un arc de rayon r (réduit si les côtés sont trop courts). */
export function roundCorners(pts: Pt[], r: number, steps = 8): Pt[] {
  if (r <= 1e-4 || pts.length < 3) return pts;
  const out: Pt[] = [];
  const n = pts.length;
  for (let i = 0; i < n; i++) {
    const p = pts[(i + n - 1) % n]!;
    const c = pts[i]!;
    const q = pts[(i + 1) % n]!;
    const [ax, ay, bx, by] = [p.x - c.x, p.y - c.y, q.x - c.x, q.y - c.y];
    const [la, lb] = [Math.hypot(ax, ay), Math.hypot(bx, by)];
    const ang = Math.acos(Math.max(-1, Math.min(1, (ax * bx + ay * by) / (la * lb || 1))));
    if (la < 1e-9 || lb < 1e-9 || ang > Math.PI - 1e-3) {
      out.push(c);
      continue;
    }
    // distance du sommet au point de contact, bornée à la moitié des côtés
    const t = Math.min(r / Math.tan(ang / 2), la / 2, lb / 2);
    const rr = t * Math.tan(ang / 2);
    const [ux, uy, vx, vy] = [ax / la, ay / la, bx / lb, by / lb];
    const [s0x, s0y, s1x, s1y] = [c.x + ux * t, c.y + uy * t, c.x + vx * t, c.y + vy * t];
    const [mx, my] = [ux + vx, uy + vy];
    const ml = Math.hypot(mx, my) || 1;
    const d = Math.hypot(t, rr);
    const [ox, oy] = [c.x + (mx / ml) * d, c.y + (my / ml) * d];
    let a0 = Math.atan2(s0y - oy, s0x - ox);
    let a1 = Math.atan2(s1y - oy, s1x - ox);
    let da = a1 - a0;
    while (da > Math.PI) da -= 2 * Math.PI;
    while (da < -Math.PI) da += 2 * Math.PI;
    for (let k = 0; k <= steps; k++) {
      const a = a0 + (da * k) / steps;
      out.push({ x: ox + Math.cos(a) * rr, y: oy + Math.sin(a) * rr });
    }
  }
  return out;
}
/** Rectangle aux coins arrondis de rayon r (fraction de la boîte). */
export function roundedRect(r = ROUNDED_RADIUS): Pt[] {
  const k = Math.max(0, Math.min(0.5, r));
  if (k < 1e-4) return [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }, { x: 0, y: 1 }];
  const pts: Pt[] = [];
  const corners: Array<[number, number, number]> = [
    [1 - k, k, -Math.PI / 2],
    [1 - k, 1 - k, 0],
    [k, 1 - k, Math.PI / 2],
    [k, k, Math.PI],
  ];
  for (const [cx, cy, a0] of corners)
    for (let i = 0; i <= 8; i++) {
      const a = a0 + (i / 8) * (Math.PI / 2);
      pts.push({ x: cx + Math.cos(a) * k, y: cy + Math.sin(a) * k });
    }
  return pts;
}

/** Contour d'une forme, en coordonnées de la couche. */
export function shapePath(s: ShapeKind): Pt[] {
  const pts: Pt[] = [];
  if (s === 'star') {
    for (let i = 0; i < 10; i++) {
      const a = -Math.PI / 2 + (i * Math.PI) / 5;
      const r = i % 2 ? 0.2 : 0.5;
      pts.push({ x: 0.5 + Math.cos(a) * r, y: 0.52 + Math.sin(a) * r });
    }
  } else if (s === 'circle') {
    for (let i = 0; i < 64; i++) {
      const a = (i / 64) * Math.PI * 2;
      pts.push({ x: 0.5 + Math.cos(a) * 0.5, y: 0.5 + Math.sin(a) * 0.5 });
    }
  } else if (s === 'rounded') {
    // rectangle aux coins arrondis (rayon 18 % du petit côté de la boîte)
    const r = 0.18;
    const corners: Array<[number, number, number]> = [
      [1 - r, r, -Math.PI / 2],
      [1 - r, 1 - r, 0],
      [r, 1 - r, Math.PI / 2],
      [r, r, Math.PI],
    ];
    for (const [cx, cy, a0] of corners)
      for (let i = 0; i <= 8; i++) {
        const a = a0 + (i / 8) * (Math.PI / 2);
        pts.push({ x: cx + Math.cos(a) * r, y: cy + Math.sin(a) * r });
      }
  } else if (s === 'triangle') {
    pts.push({ x: 0.5, y: 0 }, { x: 1, y: 1 }, { x: 0, y: 1 });
  } else if (s === 'arch') {
    pts.push({ x: 0, y: 1 });
    for (let i = 0; i <= 32; i++) {
      const a = Math.PI + (i / 32) * Math.PI;
      pts.push({ x: 0.5 + Math.cos(a) * 0.5, y: 0.5 + Math.sin(a) * 0.5 });
    }
    pts.push({ x: 1, y: 1 });
  } else {
    // tache organique
    for (let i = 0; i < 48; i++) {
      const a = (i / 48) * Math.PI * 2;
      const r = 0.42 + 0.06 * Math.sin(a * 3 + 0.6) + 0.04 * Math.cos(a * 5 + 1.3);
      pts.push({ x: 0.5 + Math.cos(a) * r, y: 0.5 + Math.sin(a) * r });
    }
  }
  return pts;
}

/** Couleur d'un guide à la position t (0..1) : unie, ou prise le long du dégradé. */
export function guideColor(g: Guide | undefined, t = 0): string {
  if (!g) return '#888888';
  if (g.type === 'color') return g.color;
  if (g.type === 'image') return g.tone ?? imageTones.get(g.src) ?? '#8a8278';
  const s = blendStops(g.stops, g.blend);
  if (s.length === 1) return s[0]![1];
  const x = Math.max(0, Math.min(1, t));
  for (let i = 0; i < s.length - 1; i++) {
    const [p, a] = s[i]!;
    const [q, b] = s[i + 1]!;
    if (x <= q) return q - p < 1e-9 ? b : mix(a, b, (x - p) / (q - p));
  }
  return s[s.length - 1]![1];
}

function mix(a: string, b: string, t: number): string {
  const pa = parseInt(a.slice(1), 16);
  const pb = parseInt(b.slice(1), 16);
  const ch = (p: number, sh: number) => (p >> sh) & 255;
  const c = (sh: number) => Math.round(ch(pa, sh) + (ch(pb, sh) - ch(pa, sh)) * t);
  return `#${((c(16) << 16) | (c(8) << 8) | c(0)).toString(16).padStart(6, '0')}`;
}

export const uid = () => Math.random().toString(36).slice(2, 9);

/** Simplifie un tracé : garde un point tous les `min` (coordonnées quelconques). */
export function simplify<T extends { x: number; y: number }>(pts: T[], min: number): T[] {
  const out: T[] = [];
  for (const p of pts) {
    const q = out[out.length - 1];
    if (!q || Math.hypot(p.x - q.x, p.y - q.y) >= min) out.push(p);
  }
  return out;
}

export const DEFAULT_GUIDES: Guide[] = [
  { name: 'Papier', type: 'color', color: '#f4ede0' },
  { name: 'Nuit', type: 'color', color: '#1c1b3a' },
  { name: 'Corail', type: 'color', color: '#ee6b5b' },
  { name: 'Lagon', type: 'color', color: '#2aa79b' },
  { name: 'Or', type: 'color', color: '#e3a83c' },
  { name: 'Crépuscule', type: 'gradient', stops: ['#ee6b5b', '#9b4f9e', '#2b3a8c'] },
  { name: 'Craie', type: 'color', color: '#fffcf6' },
];

/**
 * Pour enregistrer : les nombres gardent 5 décimales (un cent-millième de la couche ou de la page).
 * Les traits de peinture comptent des milliers de points : le document pèse ainsi plusieurs fois moins.
 */
export const compact = (_k: string, v: unknown) => (typeof v === 'number' && !Number.isInteger(v) ? Math.round(v * 1e5) / 1e5 : v);

export type VolumeKind = 'flat' | 'dome' | 'cylinder' | 'cone' | 'cushion';
/** Peau du volume : des plis ou des fissures posés sur la forme (ou sur l'objet à plat). */
export type SkinKind = 'drape' | 'crumple' | 'crack';
export interface Skin {
  kind: SkinKind;
  /** Profondeur des plis ou des fissures (0..1). */
  depth: number;
  /** Densité (0..1) : peu de grands plis → beaucoup de petits. */
  density: number;
  /** Draperie : orientation des plis (radians, 0 = plis qui tombent, comme un rideau de scène). */
  angle?: number;
}
export interface Volume {
  kind: VolumeKind;
  /** Force (0..1) : 1 = demi-sphère pour le dôme, pente à 45° pour le cône. */
  amount: number;
  /** Cylindre : direction de l'axe dans la forme (radians, 0 = debout). */
  axis?: number;
  skin?: Skin;
}
export const VOLUMES: Array<[VolumeKind, string]> = [
  ['flat', 'À plat'],
  ['dome', 'Dôme'],
  ['cylinder', 'Cylindre'],
  ['cone', 'Cône'],
  ['cushion', 'Coussin'],
];
export const SKINS: Array<[SkinKind, string]> = [
  ['drape', 'Draperie'],
  ['crumple', 'Froissure'],
  ['crack', 'Craquelure'],
];
/** Le volume soulève-t-il quelque chose (une forme ou une peau) ? */
export const volumeOn = (v: Volume | undefined): boolean => !!v && ((v.kind !== 'flat' && v.amount > 0.001) || (!!v.skin && v.skin.depth > 0.001));
/** Nom du volume dans la liste des attributs : « Dôme », « Draperie », « Dôme froissé »… */
export function volumeName(v: Volume): string {
  const shape = VOLUMES.find((x) => x[0] === v.kind)?.[1] ?? 'Volume';
  if (!v.skin) return shape;
  const skin = SKINS.find((x) => x[0] === v.skin!.kind)![1];
  return v.kind === 'flat' ? skin : `${shape} · ${skin.toLowerCase()}`;
}

/** Taille de l'image exportée : 300 dpi pour l'imprimé, la taille native pour les écrans. */
export function exportSize(f: Format, width?: number): { w: number; h: number } {
  if (width) return { w: Math.round(width), h: Math.round((width * f.height) / f.width) };
  if (f.unit === 'mm') {
    const dpi = f.dpi ?? 300;
    return { w: Math.round((f.width / 25.4) * dpi), h: Math.round((f.height / 25.4) * dpi) };
  }
  return { w: Math.round(f.width), h: Math.round(f.height) };
}

/** Douceur du biseau, avec l'ancien profil pour les compositions d'avant. */
export const bevelSoftOf = (l: { bevelSoft?: number; bevelProfile?: 'round' | 'chamfer' }) => l.bevelSoft ?? (l.bevelProfile === 'chamfer' ? 0 : 0.5);
/** Nom du profil du biseau : « Chanfrein », « Arrondi », « Très doux ». */
/** Multiplicateur de la hauteur du biseau (0,25 à 4, 1 par défaut). */
export const bevelLift = (l: { bevelHeight?: number }) => Math.pow(4, Math.max(-1, Math.min(1, l.bevelHeight ?? 0)));
export const bevelSoftName = (s: number) => (s < 0.2 ? 'Chanfrein' : s < 0.75 ? 'Arrondi' : 'Très doux');
