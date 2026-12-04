import { alpaca } from '@ftd/forms-animaux/alpaca';
import { arch } from '@ftd/forms-paysages/arch';
import { circle, diamond, oval, polystar, rounded } from '@ftd/forms-surfaces/basic-forms';
import { blob, drop, half, heart, leaf, moon, parallelogram } from '@ftd/forms-surfaces/organic-forms';
import { arrow, banner, infinity, lightning, road, rule, spiral } from '@ftd/forms-surfaces/paths';
import { cactus, fir, flower, lotus, palm, sun, tree } from '@ftd/forms-plantes/plants';
import { balloon, cross, pennant, ring_, seal, speech } from '@ftd/forms-surfaces/badges';
import { bird } from '@ftd/forms-animaux/bird';
import { car } from '@ftd/forms-vehicules/car';
import { alongPath } from '@ftd/engine-surfaces/along';
import { city, lineOf as cityLine } from '@ftd/forms-paysages/city';
import { cloud } from '@ftd/forms-paysages/cloud';
import { countdown } from '@ftd/forms-textes/countdown';
import { eye } from '@ftd/forms-animaux/eye';
import { forest, lineOf as forestLine } from '@ftd/forms-paysages/forest';
import { plume, vagueEstampe } from '@ftd/forms-estampes/generated';
import { humanoid } from '@ftd/forms-humanoide/humanoid';
import type { Anim, Generator } from '@ftd/shape-kit/kit';
import { letters } from '@ftd/forms-textes/letters';
import { mountain as mountainStraight, lineOf as mountainLine } from '@ftd/forms-paysages/mountain';
import { propeller } from '@ftd/forms-stickers/propeller';
import { puddle } from '@ftd/forms-stickers/puddle';
import { rampart, lineOf as rampartLine } from '@ftd/forms-paysages/rampart';
import { rig } from '@ftd/forms-humanoide/rig';
import { withSections } from './sections';
import { views } from '@ftd/forms-humanoide/turn';
import { wave as waveStraight, lineOf as waveLine } from '@ftd/forms-paysages/wave';

export * from '@ftd/shape-kit/kit';
export * from '@ftd/engine-rig/bones';

/** Le catalogue des stickers, dans l'ordre du rayon « Animées ». */
export const GENERATORS: Generator[] = [countdown, bird, propeller, eye, humanoid, alpaca];
/** Les générateurs qui animent un objet existant (Generator.on) : leurs gestes s'offrent sur la frise de cet objet. */
export const ANIMATORS: Generator[] = [letters, puddle, views];

/** Le squelette qu'on pose dans un objet existant (photo, forme) pour l'habiller : ni sticker du rayon, ni animateur d'une sorte d'objet. */
export const RIG = rig;

/**
 * Formes réglables posées depuis le rayon Formes (à la place d'une silhouette fixe), rangées sous l'identifiant de leur
 * bouton : la vague, la montagne, la ville, le rempart, la forêt lointaine, le nuage, l'arche, et les surfaces simples (rond, ovale, rectangle arrondi, losange, polygone).
 */
// les formes nées d'un trait couché se posent sur un chemin (pente, colline) repris au squelette
const wave = alongPath(waveStraight, waveLine);
const mountain = alongPath(mountainStraight, mountainLine);
export const SHAPE_GENERATORS: Record<string, Generator> = { wave, mountain, city: alongPath(city, cityLine, 'ends'), rampart: alongPath(rampart, rampartLine, 'ends'), forest: alongPath(forest, forestLine), cloud, arch, circle, oval, rounded, diamond, polystar, blob, heart, drop, leaf, moon, semicircle: half, parallelogram, rule, arrow, spiral, banner, road, lightning, infinity, tree, fir, palm, cactus, flower, sun, lotus, ring: ring_, cross, speech, balloon, pennant, seal };

/** Formes décrites en patterns (stickers/forms.ts, posées par l'adaptateur generated.ts) : leur propre rangée du rayon Formes. */
export const FORM_GENERATORS: Generator[] = [vagueEstampe, plume];
for (const g of FORM_GENERATORS) SHAPE_GENERATORS[g.kind] = g;

/** Objets décrits en volumes, vus sous l'angle choisi (moteur solid/) : leur rangée du rayon Formes, « Sous tout angle ». */
export const SOLID_GENERATORS: Generator[] = [car];
for (const g of SOLID_GENERATORS) SHAPE_GENERATORS[g.kind] = g;

const byKind = new Map([...GENERATORS, ...ANIMATORS, ...Object.values(SHAPE_GENERATORS), rig].map((g) => [g.kind, g]));
// les formes riches en réglages : une section par partie réglable dans l'onglet Forme
for (const g of byKind.values()) withSections(g);
/** Générateur qui anime une sorte d'objet (« text », ou une forme : « shape:drop »), s'il y en a un. */
export const animatorFor = (kind: string): Generator | undefined => ANIMATORS.find((g) => g.on === kind);
/** Générateur d'un sticker ; absent si la composition vient d'une version qui en connaît d'autres. */
export const generatorOf = (a: Anim | string): Generator | undefined => byKind.get(typeof a === 'string' ? a : a.kind);

/** Données d'un nouveau sticker : son cycle et ses paramètres de départ. */
export function newAnim(g: Generator, over: Partial<Anim> = {}): Anim {
  const a: Anim = { kind: g.kind, cycle: g.cycle };
  for (const p of g.params) if (!(p.type === 'check' && p.def === p.off)) a[p.key] = p.def;
  return { ...a, ...g.fresh, ...over };
}

/**
 * Squelette posé dans un objet de proportions `ratio` (largeur / hauteur de sa boîte) : ses articulations de départ,
 * à caler ensuite, et aucun geste posé. L'objet garde sa découpe (marque `carved`) : elle se plie avec les os.
 */
export function newRig(ratio: number): Anim {
  return { ...newAnim(rig, { acts: [] }), ratio: Math.round(ratio * 1e4) / 1e4, carved: 1 };
}
export { RIG_BONES, RIG_JOINTS, RIG_NAMES, TEMPLATE_WIDTH, defaultJoints, fitJoints, jointsText, rigJoints, templateJoints, templateOf, type RigJoint } from '@ftd/forms-humanoide/rig';
