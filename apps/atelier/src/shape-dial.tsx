import { type ReactNode } from 'react';
import { Barrel, useBarrel } from './barrel';

/** Taille d'un choix sur le barillet. */
const ITEM = 40;
/** Une forme se recalcule seulement quand le doigt s'arrête sur elle (ms) ou au lâcher : la passer ne ralentit pas. */
const LAZY = 380;

/**
 * Une forme dessinée par sa découpe (coordonnées 0..1 de sa boîte), à ses proportions, dans un carré.
 * `view` (coordonnées 0..1 de la boîte) : la partie à montrer en gros, celle que le réglage change.
 */
export function ShapeFace({ d, ratio, view }: { d: string; ratio: number; view?: { x: number; y: number; w: number; h: number } }) {
  // la boîte en unités : `ratio` de large, 1 de haut ; la vue se met au carré autour de son centre
  const v = view ?? { x: 0, y: 0, w: 1, h: 1 };
  const [cx, cy] = [(v.x + v.w / 2) * ratio, v.y + v.h / 2];
  const side = Math.max(v.w * ratio, v.h) * 1.08;
  return (
    <svg className="sd-face" viewBox={`${cx - side / 2} ${cy - side / 2} ${side} ${side}`} aria-hidden>
      <path d={d} transform={`scale(${ratio} 1)`} fill="currentColor" fillRule="evenodd" />
    </svg>
  );
}

/**
 * Choix d'un type (forme d'aile, de bec, une espèce toute prête) : une bulle de la taille d'un potard montre le choix en cours.
 * On la tient : les choix se déploient en barillet autour d'elle, du côté où il y a de la place, chacun dessiné tel qu'il rendrait ;
 * tourner le doigt autour de la bulle fait défiler. Toucher passe au suivant. `value` = −1 quand aucun choix ne correspond
 * (réglages faits à la main) : la bulle montre alors `current`.
 */
export function ChoiceDial({ label, items, value, current, none = 'Sur mesure', onPick, title }: {
  label: string;
  items: { name: string; face: ReactNode }[];
  value: number;
  current?: ReactNode;
  none?: string;
  onPick: (i: number) => void;
  title?: string;
}) {
  const n = items.length;
  const { bind, open, held } = useBarrel(n, value, onPick, ITEM, false, LAZY);
  // pendant le geste, le nom suit le choix sous la loupe (il ne s'applique qu'à l'arrêt du doigt)
  const under = open ? items[Math.max(0, Math.min(n - 1, Math.round(open.pos)))] : undefined;
  const it = value >= 0 ? items[value] : undefined;
  return (
    <div className="cp-dial cp-tint cp-shape" title={title ?? `${label} : tenir et tourner autour pour choisir, toucher pour le suivant`}>
      <button className={`tint-b ${held ? 'held' : ''}`} aria-label={`${label} : ${it?.name ?? none}`} {...bind}>
        <span className="sd-in">{it?.face ?? current}</span>
      </button>
      <span className="cp-dial-l">{label}</span>
      <output>{it?.name ?? none}</output>
      {open && <Barrel open={open} n={n} value={value} item={ITEM} className="br-shape" render={(i) => items[i]!.face} name={under?.name ?? it?.name ?? none} />}
    </div>
  );
}
