import type { ActivityProfile } from './server';
import { docMargins, formatOf, setAnchorFrames, type Doc } from './model';
import { holdPins, linkShapes } from './scene';
import { docForTarget } from './targets';

/** Le document affiché sur une de ses publications : format, marge du média, couleurs de la variante ; les bords tenus et les pièces solidaires suivent. */
export function docAtTarget(d: Doc, i: number, activity: ActivityProfile | null): Doc {
  const t = d.targets?.[i];
  if (!t) return d;
  const next = docForTarget(d, t, activity);
  if (d.formatId === t.format && JSON.stringify([docMargins(next), next.zone]) === JSON.stringify([docMargins(d), d.zone])) return { ...next, target: i };
  setAnchorFrames(d);
  const links = linkShapes(d, formatOf(d.formatId));
  setAnchorFrames(next);
  return { ...holdPins({ ...next, formatId: t.format }, formatOf(t.format), links), target: i };
}
