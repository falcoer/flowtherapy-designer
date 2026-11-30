/**
 * Empreintes de la vague : la découpe de chaque style × écume × graine, réduite à un condensé.
 * `GOLDEN=1 npx vitest run apps/atelier/test/scatter.test.ts` les réécrit (à ne faire qu'à partir
 * d'un rendu validé : c'est l'ancien rendu qui sert de référence).
 */
import { createHash } from "node:crypto";
import { newAnim, SHAPE_GENERATORS } from "../../src/anim";
import type { Anim } from "../../src/stickers/kit";

const wave = SHAPE_GENERATORS.wave!;
export const FOAMS = ["round", "diffuse", "volute", "claw", "froth"] as const;
export const SEEDS = [1, 2, 7];

const cut = (a: Anim, t: number, part?: string) =>
  wave.cut(part ? { ...a, part } : a, t, () => 0, { each: () => [] });
const h = (s: string) =>
  createHash("sha256").update(s).digest("hex").slice(0, 16);

/** clé « preset/écume/graine/part/t » → condensé de la découpe */
export function waveDigests(
  foams: readonly string[] = FOAMS,
): Record<string, string> {
  const out: Record<string, string> = {};
  for (const ps of wave.presets!) {
    for (const foam of foams) {
      for (const seed of SEEDS) {
        const a = newAnim(wave, { ...ps.set, foam, seed });
        for (const part of ["foam", "lines", ""])
          out[`${ps.name}/${foam}/${seed}/${part || "tout"}/0`] = h(
            cut(a, 0, part || undefined),
          );
        out[`${ps.name}/${foam}/${seed}/foam/0.4`] = h(cut(a, 0.4, "foam"));
      }
    }
  }
  return out;
}
