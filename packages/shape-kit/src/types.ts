/**
 * Types de base du socle des formes (moteurs et générateurs). Ils ne dépendent pas de l'atelier : un point de l'atelier
 * (avec pression, inclinaison…) s'y passe tel quel, le socle n'en lit que x et y.
 */

/** Point, en coordonnées de la boîte de la forme (0..1) ou de son repère de calcul. */
export interface Pt {
  x: number;
  y: number;
}

/** Fusion d'une pièce avec celles du dessous (Lumière, Ajout, Produit, Incrustation). */
export type PartBlend = 'screen' | 'lighter' | 'multiply' | 'overlay';
