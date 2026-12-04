import type { Pt } from './types';

/**
 * Services que l'hôte (l'atelier) prête aux formes : ce que le socle ne sait pas faire seul et qu'il ne doit pas importer.
 * Les lettres et le compte à rebours dessinent un texte dans une police de la bibliothèque, la flaque part d'une silhouette fixe.
 * L'hôte les pose une fois au démarrage (setHost) ; sans hôte, ces formes se dessinent en repli (une boîte vide).
 */

/** Style d'un texte tel que l'hôte le connaît : le socle n'en lit que le contenu, le reste passe tel quel à l'hôte. */
export interface HostText {
  content: string;
}

/** Découpe d'un texte rendue par l'hôte (coordonnées 0..1 de la boîte, sauf mention). */
export interface HostTextCut {
  d: string;
  /** Largeur / hauteur des lettres. */
  ratio: number;
  /** Taille de l'encre au corps de rendu. */
  bw: number;
  bh: number;
  /** Coin de l'encre depuis le coin du bloc de lignes, au corps de rendu. */
  ox: number;
  oy: number;
  /** Bloc de lignes, au corps de rendu. */
  fw: number;
  fh: number;
  /** Contours de la découpe et la lettre à laquelle chacun appartient. */
  rings: Pt[][];
  owner: number[];
  /** Ligne de chaque lettre (sans les blancs, dans l'ordre de lecture). */
  lines: number[];
  /** Corps, en hauteur de boîte. */
  em: number;
}

export interface Host {
  /** Découpe d'un texte dans sa police. */
  textCut(t: HostText): HostTextCut;
  /** Les lettres d'un texte, sans les blancs, dans l'ordre de lecture. */
  lettersOf(content: string): string[];
  /** Change quand une police finit de charger : les découpes mises en cache sont à refaire. */
  textEpoch(): number;
  /** Contours d'une silhouette fixe de l'hôte, par son nom (coordonnées 0..1). */
  silhouette(name: string): Pt[][];
}

const EMPTY_CUT: HostTextCut = { d: 'M0 0H1V1H0Z', ratio: 1, bw: 1, bh: 1, ox: 0, oy: 0, fw: 1, fh: 1, rings: [], owner: [], lines: [], em: 1 };
const FALLBACK: Host = {
  textCut: () => EMPTY_CUT,
  lettersOf: (content) => Array.from(content).filter((c) => !/\s/.test(c)),
  textEpoch: () => 0,
  silhouette: () => [],
};

let current: Host = FALLBACK;
/** L'hôte pose ses services (une fois, au démarrage). */
export function setHost(h: Host) {
  current = h;
}
/** Services de l'hôte (ceux de repli tant qu'aucun hôte ne s'est déclaré). */
export const host = (): Host => current;
