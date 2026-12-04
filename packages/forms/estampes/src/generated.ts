import polygonClipping, { type MultiPolygon } from 'polygon-clipping';
import type { GestureRead } from '@ftd/shape-kit/gesture-types';
import type { Pt } from '@ftd/shape-kit/types';
import { strand } from '@ftd/engine-patterns/pattern';
import { grow, materialize, readGesture, render, type Anchor, type Materialized, type Start } from '@ftd/engine-patterns/shape-module';
import { FORM_MODULES, type FormModule } from './forms';
import { numOf, type Anim, type Generator, type Param } from '@ftd/shape-kit/kit';
import { encPts, make, NONE, ring, uni, type Motion, type Spec } from '@ftd/engine-surfaces/organic';

/*
 * Adaptateur : une forme décrite en patterns (stickers/forms.ts) devient un générateur de l'atelier (kit.ts), comme les autres
 * formes du rayon. Ses réglages deviennent des potards, ses pièces des couches solidaires (chacune sa teinte), le trait d'encre
 * du rendu assemblé une pièce de plus, posée dessus. Le tracé dont elle est née (une houle, un trait) est gardé dans `path`
 * (unités de la description), avec les ancres d'une houle (une vague par bosse dessinée), et reste éditable après la pose.
 */

/** Nom des pièces dans le panneau des couches, et décalage de teinte de chacune. */
const PIECES: Record<string, { name: string; tint?: number }> = {
  eau: { name: 'Eau' },
  bandes: { name: 'Bandes', tint: 1 },
  ecume: { name: 'Écume', tint: 2 },
  encre: { name: 'Encre', tint: 3 },
  barbes: { name: 'Barbes' },
  tige: { name: 'Tige', tint: 1 },
  stries: { name: 'Stries', tint: 2 },
};

/** Tracé gardé : « x,y;x,y… » puis, pour une houle, « | s,taille;… » (les ancres). */
function startOf(a: Anim): Start {
  const s = typeof a.path === 'string' ? a.path : '';
  if (!s) return {};
  const [pts, anc] = s.split('|');
  const nums = (t: string | undefined) => (t ? t.split(';').map((xy) => xy.split(',').map(Number) as [number, number]) : []);
  const base = nums(pts)
    .filter(([x, y]) => Number.isFinite(x) && Number.isFinite(y))
    .map(([x, y]) => ({ x, y }));
  const anchors: Anchor[] = nums(anc)
    .filter(([x, y]) => Number.isFinite(x) && Number.isFinite(y))
    .map(([s, size]) => ({ s, size }));
  return base.length > 1 ? { base, ...(anchors.length ? { anchors } : {}) } : {};
}
const r3 = (x: number) => Math.round(x * 1000) / 1000;
const encStart = (st: Start) => encPts(st.base ?? []) + (st.anchors?.length ? '|' + st.anchors.map((q) => `${r3(q.s)},${r3(q.size)}`).join(';') : '');

/** Les anneaux d'une pièce (rendus à plat, trous compris : règle pair-impair) en surface. */
function areaOf(rs: Pt[][]): MultiPolygon {
  const ok = rs.filter((R) => R.length > 2);
  if (!ok.length) return NONE;
  try {
    return polygonClipping.xor([ring(ok[0]!)], ...ok.slice(1).map((R) => [ring(R)]));
  } catch {
    return uni(ok.map((R) => [ring(R)]));
  }
}

/**
 * Générateur d'une forme en patterns. `traced` : la description à suivre quand la forme a un tracé (la plume sur un trait) ;
 * sans tracé, c'est `def` (la plume et sa tige courbée).
 */
export function generatorFor(def: FormModule, opts: { kind: string; hint: string; traced?: FormModule; size?: number } = { kind: def.id, hint: '' }): Generator {
  const pieces = [...new Set([...def.pieces, ...(opts.traced?.pieces ?? [])])];
  const params: Param[] = [
    ...def.params.map((p): Param => ({ key: p.key, name: p.name, ...(p.title ? { title: p.title } : {}), type: p.step ? 'steps' : 'range', min: p.min, max: p.max, def: p.def, ...(p.step ? { step: p.step } : {}), reshape: true })),
    { key: 'detail', name: 'Détail', title: 'Niveaux de détail : la forme, puis ses ornements, puis les plus fins', type: 'steps', min: 1, max: 4, step: 1, def: 3, reshape: true },
  ];
  const which = (a: Anim) => (opts.traced && startOf(a).base ? opts.traced : def);
  const valuesOf = (a: Anim, mo: Motion) => {
    const v: Record<string, number> = { detail: Math.round(numOf(a, 'detail', 3)), time: mo.flow !== undefined && mo.flow >= 0 ? mo.flow : 0 };
    for (const p of params) v[p.key] = numOf(a, p.key, Number(p.def));
    return v;
  };
  // une forme en patterns se calcule une fois pour toutes ses pièces : on garde le rendu, puis chaque pièce en surface
  const memo = new Map<string, Record<string, MultiPolygon>>();
  const piecesOf = (a: Anim, mo: Motion): Record<string, MultiPolygon> => {
    const values = valuesOf(a, mo);
    const key = JSON.stringify([values, typeof a.path === 'string' ? a.path : '']);
    let out = memo.get(key);
    if (out) return out;
    const d = which(a);
    const p = render(d, grow(d, values, startOf(a)));
    out = {};
    for (const [k, rs] of Object.entries(p.rings)) out[k] = areaOf(rs);
    // le trait d'encre : chaque ligne devient un trait plein, réuni à la pièce d'encre
    const inks = p.lines.map((l) => {
      const pts = l.closed ? [...l.pts, l.pts[0]!, l.pts[1] ?? l.pts[0]!] : l.pts;
      const R = strand(pts, () => l.width);
      return R.length > 2 ? ([ring(R)] as MultiPolygon) : NONE;
    });
    if (inks.length) {
      const ink = d.outline?.piece ?? 'encre';
      out[ink] = uni([out[ink] ?? NONE, ...inks]);
    }
    if (memo.size > 60) memo.clear();
    memo.set(key, out);
    return out;
  };
  const spec: Spec = {
    kind: opts.kind,
    name: def.name,
    hint: opts.hint,
    size: opts.size ?? 0.7,
    params,
    presets: [],
    moves: [{ id: 'flow', name: 'Ondulation', note: 'la forme ondule doucement, en boucle', loop: true, cycle: 1, start: false }],
    probes: [0.25, 0.75],
    parts: pieces.map((id) => ({ id, name: PIECES[id]?.name ?? id, ...(PIECES[id]?.tint ? { tint: PIECES[id]!.tint } : {}) })),
    geom: (a, mo, part) => {
      const all = piecesOf(a, mo);
      if (part) return all[part] ?? NONE;
      return uni(Object.values(all));
    },
    // proposées après les formes habituelles du même tracé (la vague, la flèche) : on les choisit dans le menu du geste
    sig: def.allure === 'houle' || !opts.traced ? { input: 'open', extent: 'inside', rules: ['horizontal', 'wavy'], weight: 0.4 } : { input: 'open', extent: 'inside', rules: ['pathy'], weight: 0.6 },
    read: (_a, g) => {
      const m = fromStroke(opts.traced ?? def, g);
      return m ? { path: encStart(m.start) } : {};
    },
    place: (f, g) => {
      const m = fromStroke(opts.traced ?? def, g);
      if (!m) return { x: g.bounds.x0, y: g.bounds.y0, w: g.bounds.x1 - g.bounds.x0, h: g.bounds.y1 - g.bounds.y0 };
      const [p0, p1] = [m.toPage({ x: f.x0, y: f.y0 }), m.toPage({ x: f.x0 + f.w, y: f.y0 + f.h })];
      return { x: p0.x, y: p0.y, w: p1.x - p0.x, h: p1.y - p0.y };
    },
    guide: {
      read: (a) => startOf(a).base ?? defaultLine(def, !!opts.traced),
      write: (a, P) => {
        const st = startOf(a);
        return { path: encStart({ base: P, ...(st.anchors ? { anchors: st.anchors } : {}) }) };
      },
      dense: true,
    },
  };
  return make(spec);
}

/** Le chemin de départ sans tracé : la ligne de base (la vague), ou une tige droite (la plume : le tracé la remplace). */
function defaultLine(def: FormModule, stem: boolean): Pt[] {
  if (stem) return [0, 0.5, 1].map((k) => ({ x: 0.5, y: -1.6 * k }));
  const g = grow(def, { detail: 1 });
  return g.base.length > 2 ? [g.base[0]!, g.base[Math.floor(g.base.length / 2)]!, g.base[g.base.length - 1]!] : g.base;
}

/** Le tracé lu par l'atelier, relu à la manière du langage de formes : sa houle et ses bosses, ou un trait simple. */
function fromStroke(def: FormModule, g: GestureRead): Materialized | null {
  const pts = g.reversed ? [...g.pts].reverse() : g.pts;
  if (pts.length < 3) return null;
  const read = readGesture(pts);
  if (def.allure === 'houle') return read.allure === 'houle' ? materialize(read, def) : null;
  // une forme posée sur un trait le suit tel quel, même s'il ondule comme une houle (une plume sur un trait arqué)
  return materialize({ ...read, allure: 'trait' }, def);
}

export const vagueEstampe = generatorFor(FORM_MODULES.vagueEstampe!, {
  kind: 'vagueEstampe',
  hint: 'vagues, hauteur, enroulement, écume, griffes, aléa et graine se règlent ensuite ; tracée en houle, une vague par bosse',
  size: 0.8,
});
export const plume = generatorFor(FORM_MODULES.plume!, {
  kind: 'plume',
  hint: 'barbes, largeur, courbure, ébouriffage se règlent ensuite ; tracée d’un trait, la tige suit le trait',
  traced: FORM_MODULES.plumeTrait!,
  size: 0.6,
});
