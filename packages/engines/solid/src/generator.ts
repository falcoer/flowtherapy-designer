import { cached, frac, numOf, type Anim, type Context, type Generator, type Gesture, type Param, type Preset, type Progress } from '@ftd/shape-kit/kit';
import { frameOf, render, type Frame, type Lighting, type Render, type Scene, type V3, type View } from './engine';

/*
 * Adaptateur : un objet décrit en volumes (`SolidSpec`) devient une forme de l'atelier (Generator), vue sous l'angle choisi.
 * L'adaptateur ajoute à chaque objet ce qui tient au point de vue et non à l'objet : l'angle autour (réglé à l'anneau
 * sous l'objet), la hauteur de vue, la perspective, et le geste « Tourner » (un tour complet sous les yeux).
 * L'objet, lui, ne décrit que ses volumes, ses pièces et ses gestes propres (les roues qui tournent).
 */

export interface SolidSpec {
  kind: string;
  name: string;
  hint?: string;
  /** Réglages propres à l'objet (proportions, types de pièces). */
  params: Param[];
  presets?: Preset[];
  presetName?: string;
  /** Pièces, de la plus basse à la plus haute ; chacune devient une couche (sa teinte, son bord, son relief). */
  parts: NonNullable<Generator['parts']>;
  /** Pièces laissées hors de la silhouette d'ensemble (vignettes) : une ombre au sol. */
  ground?: string[];
  /** Point de vue de départ. */
  view?: Partial<View>;
  /** Gestes propres à l'objet, et ce qu'ils valent à un instant (une avancée par geste, arrondie pour le cache). */
  gestures?: Gesture[];
  motion?: (g: Progress, ctx: Context) => Record<string, number>;
  /**
   * Les volumes de l'objet pour ces réglages et ces gestes. `draft` : volumes allégés pour l'aperçu rapide
   * (pendant un geste) ; ils servent aussi au cadre, qui doit rester le même dans les deux rendus.
   */
  scene: (a: Anim, motion: Record<string, number>, draft?: boolean) => Scene;
  /** Pièces de détail, laissées de côté dans l'aperçu rapide (phares, ombre au sol…). */
  details?: string[];
  /**
   * Pièces que dessine la lumière de la page (la lampe) : ombre portée et ombre de contact au sol, reflets et ombres
   * propres posés sur les pièces `on`. L'objet suit alors la lampe (générateur `lit`).
   */
  light?: { cast?: string; contact?: string; shine?: string; shade?: string; on?: string[] };
  /** Ce qui, dans les réglages, change les volumes (la clé du cache). */
  key: (a: Anim) => string;
  /** Données de tout nouvel objet, hors des réglages (Generator.fresh). */
  fresh?: Partial<Anim>;
}

/** Angle autour de l'objet, en degrés (0 de face, 90 de profil, 180 de dos) : la clé que règle l'anneau. */
export const YAW = 'yaw';

/** Réglages de vue, communs à tout objet en volumes : leur propre section « Vue » dans l'onglet Forme. */
const viewParams = (v: View): Param[] => [
  { key: YAW, name: 'Angle', title: 'Tourne l’objet sur lui-même (en degrés) : 0 de face, 90 de profil, 180 de dos ; aussi à l’anneau sous l’objet', type: 'steps', min: 0, max: 359, def: v.yaw, group: 'Vue' },
  { key: 'pitch', name: 'Hauteur de vue', title: 'Vu à hauteur d’yeux, de haut, ou d’en dessous (en degrés)', type: 'steps', min: -20, max: 80, def: v.pitch, reshape: true, group: 'Vue' },
  { key: 'persp', name: 'Perspective', title: 'Vue parallèle, ou de près comme avec un grand-angle', type: 'range', min: 0, max: 1, def: v.persp, reshape: true, group: 'Vue' },
];

const SPIN: Gesture = { id: 'spin', name: 'Tourner', note: 'un tour complet sur lui-même', loop: true, cycle: 2, start: false };

/** Pas de l'angle : au degré à l'arrêt, tous les 3° pendant un tour (120 images en cache). */
const wrap = (d: number) => ((Math.round(d) % 360) + 360) % 360;

export function solidGenerator(spec: SolidSpec): Generator {
  const def: View = { yaw: 35, pitch: 14, persp: 0.35, ...spec.view };
  const params = [...spec.params, ...viewParams(def)];
  const viewOf = (a: Anim, g?: Progress, ctx?: Context): View => {
    let yaw = numOf(a, YAW, def.yaw);
    if (g && ctx?.each('spin').length) yaw += Math.round((frac(g('spin')) * 360) / 3) * 3;
    return { yaw: wrap(yaw), pitch: Math.max(-20, Math.min(80, Math.round(numOf(a, 'pitch', def.pitch)))), persp: Math.round(Math.max(0, Math.min(1, numOf(a, 'persp', def.persp))) * 100) / 100 };
  };
  // les volumes ne dépendent que des réglages de l'objet et de ses gestes (pas du point de vue)
  const scenes = new Map<string, Scene>();
  const sceneOf = (a: Anim, mo: Record<string, number>, draft = false): Scene => {
    const k = `${spec.key(a)}|${JSON.stringify(mo)}|${draft ? 'd' : ''}`;
    let s = scenes.get(k);
    if (!s) {
      s = spec.scene(a, mo, draft);
      if (scenes.size > 40) scenes.clear();
      scenes.set(k, s);
    }
    return s;
  };
  const details = new Set((spec.details ?? []).map((id) => spec.parts.findIndex((p) => p.id === id)));
  const ground = (spec.ground ?? []).map((id) => spec.parts.findIndex((p) => p.id === id)).filter((i) => i >= 0);
  // le cadre ne dépend que des volumes au repos, de la hauteur de vue et de la perspective ; il se lit sur les volumes
  // allégés (24 angles à projeter), les mêmes pour l'aperçu rapide et le rendu complet : la boîte ne saute pas au lâcher
  const frames = new Map<string, Frame>();
  const frame = (a: Anim, v: View): Frame => {
    const k = `${spec.key(a)}|${v.pitch}|${v.persp}`;
    let f = frames.get(k);
    if (!f) {
      f = frameOf(sceneOf(a, {}, true), v);
      if (frames.size > 200) frames.clear();
      frames.set(k, f);
    }
    return f;
  };
  const idx = (id?: string) => (id ? spec.parts.findIndex((p) => p.id === id) : -1);
  const lightIds = spec.light ? { cast: idx(spec.light.cast), contact: idx(spec.light.contact), shine: idx(spec.light.shine), shade: idx(spec.light.shade), on: (spec.light.on ?? []).map(idx).filter((i) => i >= 0) } : null;
  const opt = (i: number) => (i >= 0 ? i : undefined);
  /**
   * Lumière dans le monde, depuis la direction de la lampe sur la page (vue depuis l'objet, y vers le bas) :
   * une lampe à droite éclaire depuis la droite de l'écran ; une lampe plus haut sur la page éclaire depuis le fond
   * (le haut de l'affiche, c'est le lointain : l'ombre vient vers nous). Hauteur fixe, à 55° au-dessus du sol.
   * Sans lampe (vignettes) : depuis l'avant gauche de l'œil.
   */
  const lightOf = (v: View, l?: { x: number; y: number }): V3 => {
    const t = (v.yaw * Math.PI) / 180;
    // horizontales : droite de l'écran, et vers l'œil
    const r: V3 = [Math.sin(t), Math.cos(t), 0];
    const c: V3 = [Math.cos(t), -Math.sin(t), 0];
    const [x, y] = l ? [l.x, l.y] : [-0.6, 0.8];
    const h: V3 = [x * r[0] + y * c[0], x * r[1] + y * c[1], 0];
    const n = Math.hypot(h[0], h[1]) || 1;
    const el = (55 * Math.PI) / 180;
    return [(h[0] / n) * Math.cos(el), (h[1] / n) * Math.cos(el), Math.sin(el)];
  };
  const renders = new Map<string, Render>();
  // aperçu rapide : volumes allégés, deux fois moins d'échantillons de côté
  const shot = (a: Anim, v: View, mo: Record<string, number>, draft: boolean, lamp?: { x: number; y: number }): Render => {
    const k = `${spec.key(a)}|${v.yaw}|${v.pitch}|${v.persp}|${Object.entries(mo).map(([x, y]) => `${x}${y}`).join(',')}|${draft ? 'd' : ''}|${lamp ? `${lamp.x},${lamp.y}` : ''}`;
    let r = renders.get(k);
    if (!r) {
      const L: Lighting | undefined = lightIds && !draft ? { dir: lightOf(v, lamp), cast: opt(lightIds.cast), contact: opt(lightIds.contact), shine: opt(lightIds.shine), shade: opt(lightIds.shade), on: lightIds.on } : undefined;
      r = render(sceneOf(a, mo, draft), v, frame(a, v), draft ? 400 : 800, ground, L);
      if (renders.size > 160) renders.clear();
      renders.set(k, r);
    }
    return r;
  };
  const cut = (a: Anim, _phase: number, g: Progress, ctx: Context): string => {
    const part = typeof a.part === 'string' ? a.part : '';
    const i = part ? spec.parts.findIndex((p) => p.id === part) : -1;
    if (part && i < 0) return '';
    // l'objet entier (vignettes des réglages, du rayon) : toujours sous l'angle de départ et en rendu rapide ;
    // les vignettes ne se refont pas à chaque degré quand on tourne l'objet (une dizaine de carrosseries à redessiner)
    const whole = !part;
    const v = whole ? { ...viewOf(a), yaw: def.yaw } : viewOf(a, g, ctx);
    const mo = whole ? {} : (spec.motion?.(g, ctx) ?? {});
    const draft = whole || !!ctx.draft;
    if (draft && details.has(i)) return '';
    const lamp = lightIds && !whole ? (ctx.light ?? undefined) : undefined;
    return cached(`solid|${spec.kind}|${part}|${spec.key(a)}|${v.yaw}|${v.pitch}|${v.persp}|${JSON.stringify(mo)}|${draft ? 'd' : ''}|${lamp ? `${lamp.x},${lamp.y}` : ''}`, () => {
      const r = shot(a, v, mo, draft, lamp);
      return i >= 0 ? r.parts[i]! : r.all;
    });
  };
  return {
    kind: spec.kind,
    name: spec.name,
    cycle: 2,
    cycleName: 'Tour',
    cycleWhat: 'Un tour',
    params,
    presets: spec.presets,
    presetName: spec.presetName,
    parts: spec.parts,
    gestures: () => [SPIN, ...(spec.gestures ?? [])],
    cut,
    ratio: (a) => {
      const f = frame(a, viewOf(a));
      return f.w / f.h;
    },
    spin: YAW,
    lit: !!spec.light,
    fresh: spec.fresh,
    hint: spec.hint,
    size: 0.6,
  };
}
