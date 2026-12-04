import type { Pt } from './types';

/*
 * Types du geste partagés par le contrat des formes (Generator.gesture, fromGesture) et le moteur du geste.
 */

/** Ce qu'un générateur déclare pour naître d'un tracé. */
export interface GestureSig {
  /** Trait ouvert ou surface fermée (`any` : l'un ou l'autre, comme deux tours qui se referment ou non). */
  input: 'open' | 'closed' | 'any';
  /**
   * Règle d'étendue : `down` = du trait jusqu'à la marge basse (ou au bord de la page) ; `ground` = jusqu'aux pieds du trait,
   * accrochés à la marge basse quand ils en sont tout près ; `inside` = la surface fermée (ou la boîte du trait) ; `ends` = d'un bout
   * à l'autre du trait, chaque bout accroché à la marge de côté quand il en est tout près (trait presque horizontal) ; `plant` = du
   * pied du trait (son point le plus bas, posé sur la marge basse quand il en est tout près) jusqu'à son sommet.
   */
  extent: 'down' | 'ground' | 'inside' | 'ends' | 'plant';
  /** Poids de la note (1 par défaut) : une variante proposée après la forme habituelle pour le même tracé (la vague d'estampe après la vague). */
  weight?: number;
  /** Règles de pertinence (chacune note le tracé de 0 à 1 ; la note finale est leur produit). */
  rules: ReadonlyArray<
    'horizontal' | 'wavy' | 'peaky' | 'arched' | 'round' | 'puffy' | 'smooth' | 'even' | 'long' | 'square' | 'diagonal' | 'cornered' | 'blobby' | 'notched' | 'tipped' | 'twotips' | 'crescent' | 'halfround' | 'slanted' | 'straight' | 'pathy' | 'flat' | 'rising' | 'zigzag' | 'coiled' | 'crossed' | 'upright' | 'trunk' | 'bent' | 'tiered' | 'armed' | 'petaled' | 'rayed' | 'fanned' | 'twoloops' | 'plus' | 'tailed' | 'balloon' | 'pennant' | 'serrated' | 'chevron' | 'almond' | 'stepped' | 'crenel' | 'bushy'
  >;
}

/** Une bosse d'un trait ouvert : du creux de gauche (x0) au creux de droite (x1), crête en (xc, yc). */
export interface Bump {
  x0: number;
  x1: number;
  xc: number;
  yc: number;
  /** Vivacité de la pointe : 1 = pointe en V (flancs droits jusqu'au sommet), vers 0 = sommet arrondi. */
  sharp: number;
}

export interface GestureRead {
  /** Points du tracé, de gauche à droite pour un trait ouvert. */
  pts: Pt[];
  /** Le trait a été dessiné de droite à gauche (il est retourné dans `pts`). */
  reversed: boolean;
  closed: boolean;
  bounds: { x0: number; y0: number; x1: number; y1: number };
  /** Longueur du tracé. */
  length: number;
  /** Écart de la corde à l'horizontale (radians, 0 = horizontale). */
  tilt: number;
  /** Part de la longueur parcourue à rebours (de droite à gauche). */
  back: number;
  /** Bosses (trait ouvert), et niveau moyen des creux. */
  bumps: Bump[];
  base: number;
  /** Vivacité moyenne des pointes (0..1) : des bosses arrondies (vagues, collines) aux pointes vives (montagnes). */
  peaky: number;
  /** Bosses d'un contour fermé : nombre de renflements (nuage). */
  lobes: number;
  /** Rondeur d'un contour fermé : 4π·aire / périmètre² (1 = cercle). */
  roundness: number;
  /** Contour fermé : l'ellipse des moments (centre, demi-axes a ≥ b, angle du grand axe en radians, y vers le bas). */
  ellipse: { cx: number; cy: number; a: number; b: number; angle: number };
  /** Écart moyen du contour à cette ellipse (0 = une ellipse ; un carré ≈ 0,1). */
  ellipseErr: number;
  /** Coins d'un contour fermé (là où il tourne d'un coup de plus de 40°) : saillants ou rentrants. */
  corners: Array<{ x: number; y: number; turn: number; convex: boolean }>;
  /** Part de la boîte du contour qu'il remplit (carré 1, rond π/4, losange 1/2). */
  fill: number;
  /**
   * Contour fermé : lecture d'un cœur, de 0 à 1 (un seul creux marqué, une pointe en face, un lobe de chaque côté du creux),
   * avec le fond du creux et la pointe. Ne dépend pas des coins : un creux adouci ou une pointe arrondie comptent.
   */
  heart: { score: number; cleft: Pt; tip: Pt };
  /** Corde / longueur (1 = tout droit) ; les quatre lectures suivantes valent pour tout trait, ouvert ou fermé. */
  straight: number;
  /** Trait ouvert : tours faits en tournant (signé, + dans le sens des aiguilles d'une montre, y vers le bas). */
  winding: number;
  /** Trait ouvert : brisures (là où il change de direction d'un coup), dans l'ordre du tracé, angle signé en radians. */
  bends: Array<{ x: number; y: number; turn: number }>;
  /** Contour fermé qui se croise une fois en deux boucles tournant en sens contraires (un 8) : 0 à 1. */
  eight: number;
  /** Trait ouvert : part du virage faite dans le sens minoritaire (0 : courbe d'un seul côté, 1 : en S équilibré). */
  swing: number;
  /** Trait ouvert qui fait une boucle : où se trouve le milieu de ses tours, en part de la longueur (0 au début, 1 à la fin). */
  loopMid: number;
  /** Trait ouvert qui fait deux tours : chaque tour, son centre, son rayon moyen et l'écart de ses rayons (0 = un rond). */
  loops: Array<{ cx: number; cy: number; r: number; cv: number }>;
  /**
   * Trait ouvert en marches (une ligne de toits, des créneaux) : part de la longueur tracée à l'horizontale ou à la verticale
   * (`axis`), part à la verticale seule (`vert`), paliers couchés de gauche à droite (`flats`) et hauteur de chaque montée ou
   * descente debout (`risers`).
   */
  steps: { axis: number; vert: number; flats: Array<{ x0: number; x1: number; y: number }>; risers: number[] };
  /** Trait ouvert : crêtes comptées de près (peu lissé, petit seuil) ; les petites cimes d'une lisière que les bosses fondent ensemble. */
  crests: number;
}

/** Ligne tenue : bord de la page, de la marge ou de la zone d'intérêt (comme `Layer.pins`). */
export type PinKind = true | 'margin' | 'zone';
export interface EdgeSet {
  page: { left: number; right: number; top: number; bottom: number };
  margin: { left: number; right: number; top: number; bottom: number } | null;
  zone: { left: number; right: number; top: number; bottom: number } | null;
}

/** Zone que la forme doit couvrir et bords tenus. */
export interface Extent {
  x0: number;
  x1: number;
  y0: number;
  y1: number;
  pins: { left?: PinKind; right?: PinKind; top?: PinKind; bottom?: PinKind };
}
