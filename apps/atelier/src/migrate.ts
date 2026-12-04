import { ringsToPath } from '@falcoer/shape-kit/cut';
import { fxOf, isMaterial } from './fx';
import type { Doc } from './model';
import { unpackDoc } from './pubs';

/** Remet à jour un document enregistré par une version plus ancienne de l'atelier. */
export function migrate(d: Doc): Doc {
  // images rangées une seule fois à l'enregistrement (publications autonomes) : remises dans leurs objets
  d = unpackDoc(d);
  {
    {
      // anciens documents : découpe polygonale → tracé
      for (const l of d.layers) {
        // biseau séparé de la hauteur : les anciens documents gardent leur relief
        if (l.bevel === undefined) l.bevel = l.kind === 'surface' ? 0 : Math.round(l.height * 60) / 100;
        // effets de cadre passés dans l'outil Bords
        const old = (l.fx ?? []) as Array<{ id: string; guides: number[]; amount: number }>;
        for (const e of old) {
          if (e.id === 'inner') l.inner = e.amount;
          if (e.id === 'neon') l.glow = { style: 'neon', guide: e.guides[0] ?? 3, distance: 0, width: e.amount };
          if (e.id === 'sticker' && !l.border) l.border = { style: 'double', guide: e.guides[0] ?? 6, guide2: e.guides[1] ?? 1, width: 0.004 + e.amount * 0.03 };
        }
        if (l.fx) l.fx = l.fx.filter((e) => fxOf(e.id));
        // filtres dessin passés dans les transformations
        if (l.look?.draw) {
          l.fx = [l.look.draw, ...(l.fx ?? [])];
          l.look = l.look.style ? { ...l.look, draw: undefined } : undefined;
        }
        // grain, papiers, carton : devenus des matières (une seule par couche)
        if (l.fx?.some((e) => isMaterial(e.id))) {
          if (!l.material) l.material = l.fx.filter((e) => isMaterial(e.id)).pop();
          l.fx = l.fx.filter((e) => !isMaterial(e.id));
          if (!l.fx.length) delete l.fx;
        }
        if ((l.border?.style as string) === 'zigzag') l.border!.style = 'stamp';
      }
      for (const l of d.layers)
        if (l.mask) {
          l.cut = ringsToPath([l.mask], 0.001);
          delete l.mask;
        }
    }
  }
  // charte (marque › campagne › document) : rien à reprendre. Un ancien document n'a ni lien ni charte propre ;
  // ses couleurs gardent leur rôle de variante et ses champs leurs valeurs libres : il s'ouvre et se rend à l'identique.
  return d;
}
