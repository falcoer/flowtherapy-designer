import type { MultiPolygon } from 'polygon-clipping';
import { ringsToPath } from '@ftd/shape-kit/cut';
import { teethOf, type Extent, type GestureRead } from '@ftd/engine-gesture/gesture-match';
import type { Pt } from '@ftd/shape-kit/types';
import { cached, numOf, type Anim, type Context, type Generator, type Guide, type Param, type Preset, type Progress } from '@ftd/shape-kit/kit';
import { clamp01, diff, frameOfGeom, hash01, listOf, listText, NONE, rect, ring, rings, uni } from './skyline-kit';

/*
 * Rempart : un mur crénelé posé sur le sol, ponctué de tours. Les merlons (les dents) et les créneaux (les vides) se
 * répartissent régulièrement entre les tours ; une tour monte au-dessus du mur, coiffée de créneaux sur mâchicoulis, d'une
 * poivrière ou d'un toit plat. Meurtrières et porte sont percées dans la pierre ; les ruines font tomber des merlons et
 * ouvrent des brèches. Deux pièces solidaires : la pierre (mur et tours) et les toits des tours.
 * Unité : la longueur du rempart est de 10 ; y vers le bas, le pied du mur à y = 0.
 */

type RoofKind = 'crenel' | 'cone' | 'flat';
interface Morph {
  height: number;
  merlon: number;
  crenel: number;
  teeth: number;
  towers: number;
  towerW: number;
  towerH: number;
  roof: RoofKind;
  machi: number;
  slits: number;
  gate: number;
  ruin: number;
  depth: number;
  seed: number;
  /** Hauteur du mur lue dans un tracé (unités) ; 0 = réglage Hauteur. */
  wallH: number;
  /** Tours lues dans un tracé : centre, largeur, hauteur au-dessus du mur (unités) ; vide = réparties régulièrement. */
  crest: string;
  deep: number;
  span: number;
}

const DEF = { height: 0.4, merlon: 0.35, crenel: 0.45, teeth: 0.35, towers: 3, towerW: 0.35, towerH: 0.4, machi: 0.4, slits: 0.35, gate: 1, ruin: 0, depth: 0.1, seed: 1 } as const;

function morphOf(a: Anim): Morph {
  const u = (k: keyof typeof DEF) => clamp01(numOf(a, k, DEF[k]));
  const roof = a.roof === 'cone' || a.roof === 'flat' ? a.roof : 'crenel';
  return {
    height: u('height'),
    merlon: u('merlon'),
    crenel: u('crenel'),
    teeth: u('teeth'),
    towers: Math.max(0, Math.min(9, Math.round(numOf(a, 'towers', DEF.towers)))),
    towerW: u('towerW'),
    towerH: u('towerH'),
    roof,
    machi: u('machi'),
    slits: u('slits'),
    gate: numOf(a, 'gate', DEF.gate) ? 1 : 0,
    ruin: u('ruin'),
    depth: u('depth'),
    seed: Math.max(1, Math.round(numOf(a, 'seed', DEF.seed))),
    wallH: Math.max(0, numOf(a, 'wallH', 0)),
    crest: typeof a.crest === 'string' ? a.crest : '',
    deep: Math.max(0, numOf(a, 'deep', 0)),
    span: Math.max(0, numOf(a, 'span', 0)),
  };
}
const keyOf = (m: Morph) => Object.values(m).join('|');

const wallOf = (height: number) => 0.8 + 5 * height;
const merlonW = (m: Morph) => 0.12 + 0.6 * m.merlon;
const merlonH = (m: Morph) => 0.12 + 0.55 * m.teeth;
const towerWOf = (m: Morph) => 0.7 + 2 * m.towerW;
const towerHOf = (m: Morph) => 0.4 + 3.5 * m.towerH;

interface Tower {
  xc: number;
  w: number;
  /** Hauteur au-dessus du haut du mur. */
  h: number;
}

/** Hauteur du mur (la Hauteur grandit ou tasse celle d'un tracé), longueur, tours (leur tête et leur coiffe dans la longueur). */
function layoutOf(m: Morph): { W: number; H: number; towers: Tower[] } {
  const L = layoutRaw(m);
  const inside = (t: Tower) => {
    const edge = t.w / 2 + m.machi * 0.16 * t.w + (m.roof === 'cone' ? 0.05 * t.w : 0);
    return { ...t, xc: Math.max(edge, Math.min(L.W - edge, t.xc)) };
  };
  return { ...L, towers: L.towers.map(inside) };
}
function layoutRaw(m: Morph): { W: number; H: number; towers: Tower[] } {
  const W = m.span || 10;
  const H = m.wallH ? (m.wallH * wallOf(m.height)) / wallOf(DEF.height) : wallOf(m.height);
  const cr = listOf(m.crest, 3);
  if (cr.length && cr.length === m.towers) {
    const k = towerHOf(m) / towerHOf({ ...m, towerH: DEF.towerH });
    const kw = towerWOf(m) / towerWOf({ ...m, towerW: DEF.towerW });
    return { W, H, towers: cr.map(([xc, w, h]) => ({ xc: xc!, w: w! * kw, h: h! * k })) };
  }
  const tw = towerWOf(m);
  const th = towerHOf(m);
  const n = m.towers;
  // une tour : au milieu ; plusieurs : une à chaque bout, les autres régulièrement entre elles
  const towers = Array.from({ length: n }, (_, i) => ({ xc: n === 1 ? W / 2 : tw / 2 + ((W - tw) * i) / (n - 1), w: tw, h: th * (1 + 0.12 * (hash01(i + 40, m.seed) - 0.5)) }));
  return { W, H, towers };
}

/** Ligne de merlons sur [x0, x1] au niveau `top` (y < 0) : des dents régulières, centrées ; les ruines en font tomber. */
function merlons(m: Morph, x0: number, x1: number, top: number, salt: number, ruin: number): MultiPolygon {
  const mw = merlonW(m);
  const gap = mw * (0.35 + 1.3 * m.crenel);
  const mh = merlonH(m);
  const len = x1 - x0;
  const n = Math.floor((len + gap) / (mw + gap));
  if (n < 1) return NONE;
  const off = x0 + (len - (n * mw + (n - 1) * gap)) / 2;
  const out: MultiPolygon = [];
  for (let i = 0; i < n; i++) {
    if (ruin > 0 && hash01(salt * 131 + i, m.seed + 9) < 0.7 * ruin) continue;
    const a = off + i * (mw + gap);
    out.push(rect(a, top - mh, a + mw, top + 0.01));
  }
  return out;
}

/** Les pans de mur entre les tours, de gauche à droite. */
function spansOf(W: number, towers: Tower[]): Array<[number, number]> {
  const spans: Array<[number, number]> = [];
  let c = 0;
  for (const t of [...towers].sort((a, b) => a.xc - b.xc)) {
    if (t.xc - t.w / 2 > c) spans.push([c, t.xc - t.w / 2]);
    c = Math.max(c, t.xc + t.w / 2);
  }
  if (c < W) spans.push([c, W]);
  return spans;
}

interface Motion {
  rise: number;
}
const REST: Motion = { rise: 1 };

interface Built {
  stone: MultiPolygon;
  roofs: MultiPolygon;
  W: number;
  D: number;
}

function build(m: Morph, mo: Motion): Built {
  const { W, H, towers } = layoutOf(m);
  const D = m.deep > 0 ? m.deep : 0.05 + 0.6 * m.depth;
  const mh = merlonH(m);
  const parts: MultiPolygon[] = [[rect(0, -H, W, D)]];
  const holes: MultiPolygon[] = [];
  const roofs: MultiPolygon[] = [];
  // le mur entre les tours : ses merlons
  const spans = spansOf(W, towers);
  spans.forEach(([a, b], i) => parts.push(merlons(m, a, b, -H, i, m.ruin)));
  // les tours : le fût, puis la tête (élargie par les mâchicoulis) et sa coiffe
  towers.forEach((t, i) => {
    const top = -(H + t.h);
    const ov = m.machi * 0.16 * t.w;
    const xc = t.xc;
    const x0 = xc - t.w / 2;
    const x1 = xc + t.w / 2;
    const head = Math.min(0.35 * t.h + 0.2, 0.2 + 0.5 * mh);
    parts.push([rect(x0, top + head, x1, 0)]);
    if (ov > 0.005) {
      // consoles : la tête déborde, portée par un biais
      parts.push([ring([{ x: x0 - ov, y: top }, { x: x1 + ov, y: top }, { x: x1 + ov, y: top + head }, { x: x1, y: top + head + 1.6 * ov }, { x: x0, y: top + head + 1.6 * ov }, { x: x0 - ov, y: top + head }])]);
    } else parts.push([rect(x0, top, x1, top + head)]);
    if (m.roof === 'crenel') parts.push(merlons(m, x0 - ov, x1 + ov, top, 100 + i, m.ruin * 0.5));
    else if (m.roof === 'cone') {
      const rh = (1 + 0.5 * m.towerH) * (t.w + 2 * ov);
      const lip = 0.05 * t.w;
      roofs.push([ring([{ x: x0 - ov - lip, y: top + 0.02 }, { x: xc, y: top - rh }, { x: x1 + ov + lip, y: top + 0.02 }])]);
    }
    // meurtrières du fût
    if (m.slits > 0.01) {
      const n = Math.max(1, Math.round(((H + t.h) / 1.3) * (0.4 + m.slits)));
      for (let k = 0; k < n; k++) {
        const y = -(H + t.h) * ((k + 0.7) / (n + 0.6));
        if (y > -0.4) continue;
        holes.push([rect(xc - 0.035, y - 0.18, xc + 0.035, y + 0.18)]);
      }
    }
  });
  // meurtrières du mur, à mi-hauteur, entre les tours
  if (m.slits > 0.01 && H > 0.9)
    for (const [a, b] of spans) {
      const n = Math.floor((b - a) * m.slits * 0.9);
      for (let k = 0; k < n; k++) {
        const x = a + ((b - a) * (k + 0.5)) / n;
        const y = -H * 0.62;
        holes.push([rect(x - 0.03, y - 0.15, x + 0.03, y + 0.15)]);
      }
    }
  // la porte : en arc, au milieu du plus long pan de mur
  if (m.gate && spans.length) {
    const [a, b] = spans.reduce((p, q) => (q[1] - q[0] > p[1] - p[0] ? q : p));
    const gw = Math.min(1.3, 0.45 * (b - a), 0.6 * H);
    if (gw > 0.2) {
      const gh = Math.min(0.72 * H, 1.5 * gw);
      const cx = (a + b) / 2;
      const r = gw / 2;
      const arc: Pt[] = Array.from({ length: 17 }, (_, k) => ({ x: cx + r * Math.cos(Math.PI * (1 - k / 16)), y: -(gh - r) - r * Math.sin(Math.PI * (k / 16)) }));
      holes.push([ring([{ x: cx - r, y: 0 }, ...arc, { x: cx + r, y: 0 }])]);
    }
  }
  // ruines : des brèches en V dans le haut du mur
  if (m.ruin > 0.01)
    spans.forEach(([a, b], i) => {
      if (b - a < 1) return;
      const n = Math.round(m.ruin * (b - a) * 0.25 + (hash01(i + 7, m.seed + 3) < m.ruin ? 1 : 0));
      for (let k = 0; k < n; k++) {
        const x = a + (b - a) * (0.15 + 0.7 * hash01(i * 17 + k, m.seed + 4));
        const w = (0.4 + 1.2 * hash01(i * 17 + k, m.seed + 5)) * (0.5 + m.ruin);
        const d = Math.min(0.75 * H, (0.25 + 0.6 * hash01(i * 17 + k, m.seed + 6)) * m.ruin * H + mh);
        holes.push([ring([{ x: x - w / 2, y: -H - mh - 0.1 }, { x: x + w / 2, y: -H - mh - 0.1 }, { x: x + 0.15 * w, y: -H + d }, { x: x - 0.2 * w, y: -H + d * 0.85 }])]);
      }
    });
  let stone = diff(uni(parts), holes);
  let roof = uni(roofs);
  // surgissement : tout sort du sol
  if (mo.rise < 1) {
    const k = mo.rise;
    const squash = (g: MultiPolygon): MultiPolygon => g.map((pg) => pg.map((R) => R.map(([x, y]) => [x, y < 0 ? y * k : y] as [number, number])));
    stone = squash(stone);
    roof = squash(roof);
  }
  return { stone, roofs: roof, W, D };
}

const builds = new Map<string, Built>();
function built(m: Morph, mo: Motion): Built {
  const key = `${keyOf(m)}|${mo.rise}`;
  let b = builds.get(key);
  if (!b) {
    b = build(m, mo);
    if (builds.size > 200) builds.clear();
    builds.set(key, b);
  }
  return b;
}

const frames = new Map<string, { y0: number; w: number; h: number }>();
function frameOf(m: Morph) {
  const key = keyOf(m);
  let f = frames.get(key);
  if (!f) {
    const b = built(m, REST);
    f = frameOfGeom([b.stone, b.roofs], b.W, b.D);
    if (frames.size > 300) frames.clear();
    frames.set(key, f);
  }
  return f;
}

function motionOf(g: Progress, ctx: Context): Motion {
  const t = ctx.each('rise').length ? Math.round(clamp01(g('rise')) * 30) / 30 : 1;
  return { rise: 1 - Math.pow(1 - t, 3) };
}

function cut(a: Anim, _phase: number, g: Progress, ctx: Context): string {
  const m = morphOf(a);
  const mo = motionOf(g, ctx);
  const part = typeof a.part === 'string' ? a.part : '';
  return cached(`rampart|${part}|${keyOf(m)}|${mo.rise}`, () => {
    const f = frameOf(m);
    const b = built(m, mo);
    const geom = part === 'roofs' ? b.roofs : b.stone;
    const rs = rings(geom).map((R) => R.map((p) => ({ x: p.x / f.w, y: (p.y - f.y0) / f.h })));
    return ringsToPath(rs, 0.0002, 30, false);
  });
}

const shape = (key: keyof typeof DEF, name: string, title: string): Param => ({ key, name, title, type: 'range', min: 0, max: 1, def: DEF[key], reshape: true });

const PRESETS: Preset[] = [
  { id: 'castle', name: 'Château fort', set: { height: 0.4, merlon: 0.35, crenel: 0.45, teeth: 0.35, towers: 3, towerW: 0.35, towerH: 0.4, roof: 'crenel', machi: 0.4, slits: 0.35, gate: 1, ruin: 0 } },
  { id: 'fairy', name: 'Poivrières', set: { height: 0.35, merlon: 0.3, crenel: 0.5, teeth: 0.3, towers: 4, towerW: 0.25, towerH: 0.65, roof: 'cone', machi: 0.2, slits: 0.4, gate: 1, ruin: 0 } },
  { id: 'citywall', name: 'Enceinte', set: { height: 0.55, merlon: 0.2, crenel: 0.4, teeth: 0.25, towers: 5, towerW: 0.3, towerH: 0.25, roof: 'crenel', machi: 0.6, slits: 0.5, gate: 1, ruin: 0 } },
  { id: 'great', name: 'Muraille', set: { height: 0.25, merlon: 0.15, crenel: 0.35, teeth: 0.3, towers: 2, towerW: 0.45, towerH: 0.3, roof: 'flat', machi: 0, slits: 0.2, gate: 0, ruin: 0 } },
  { id: 'fort', name: 'Fortin', set: { height: 0.3, merlon: 0.55, crenel: 0.3, teeth: 0.5, towers: 2, towerW: 0.6, towerH: 0.15, roof: 'crenel', machi: 0, slits: 0.6, gate: 1, ruin: 0 } },
  { id: 'ruins', name: 'Ruines', set: { height: 0.4, merlon: 0.35, crenel: 0.45, teeth: 0.35, towers: 3, towerW: 0.35, towerH: 0.4, roof: 'crenel', machi: 0.3, slits: 0.35, gate: 1, ruin: 0.6 } },
];

/**
 * Rempart tiré d'un tracé : les paliers bien au-dessus des dents sont des tours (paliers proches réunis), les dents
 * donnent la largeur et la hauteur des merlons, le bas des créneaux le haut du mur ; le mur descend jusqu'au bas de la zone.
 */
function fromGesture(a: Anim, g: GestureRead, ext: Extent) {
  const Wp = Math.max(1e-6, ext.x1 - ext.x0);
  const U = Wp / 10;
  const flats = [...g.steps.flats].sort((p, q) => p.x0 - q.x0);
  const t = teethOf(g);
  const set: Partial<Anim> = { span: 10, deep: 0 };
  let wallTop = g.base;
  const towers: number[][] = [];
  if (flats.length >= 2) {
    const ys = flats.map((f) => f.y).sort((p, q) => p - q);
    const yMid = ys[Math.floor(ys.length / 2)]!;
    const tooth = t.n >= 4 ? t.size : 0.06 * Math.max(1e-6, g.bounds.y1 - g.bounds.y0);
    // tours : les paliers nettement au-dessus de la ligne des dents, réunis quand ils se touchent presque
    const ws = flats.map((f) => f.x1 - f.x0).sort((p, q) => p - q);
    const medW = ws[Math.floor(ws.length / 2)]!;
    const high = flats.filter((f) => f.y < yMid - 1.6 * tooth);
    const low = flats.filter((f) => !high.includes(f));
    const groups: Array<{ x0: number; x1: number; y: number }> = [];
    for (const f of high) {
      const last = groups[groups.length - 1];
      if (last && f.x0 - last.x1 < 2.5 * medW) [last.x1, last.y] = [Math.max(last.x1, f.x1), Math.min(last.y, f.y)];
      else groups.push({ ...f });
    }
    const lowYs = low.map((f) => f.y).sort((p, q) => p - q);
    const mer = lowYs.length ? lowYs[Math.floor(lowYs.length * 0.2)]! : yMid;
    const cren = lowYs.length ? lowYs[Math.floor(lowYs.length * 0.8)]! : yMid;
    wallTop = t.n >= 4 && cren - mer > 0.3 * tooth ? cren : mer;
    if (t.n >= 4 && cren - mer > 0.3 * tooth) {
      const lowW = low.map((f) => f.x1 - f.x0).sort((p, q) => p - q);
      const mw = lowW[Math.floor(lowW.length / 2)]! / U;
      set.merlon = Math.round(clamp01((mw - 0.12) / 0.6) * 100) / 100;
      set.teeth = Math.round(clamp01(((cren - mer) / U - 0.12) / 0.55) * 100) / 100;
    }
    for (const gr of groups) {
      // la tour s'élargit jusqu'aux montées qui l'encadrent : son palier est sa tête
      const w = Math.max(0.4, (gr.x1 - gr.x0) / U);
      // le palier dessiné est le haut des créneaux de la tour
      towers.push([((gr.x0 + gr.x1) / 2 - ext.x0) / U, w, Math.max(0.2, (wallTop - gr.y) / U - merlonH(morphOf({ ...a, ...set })))]);
    }
  } else {
    // sans marches : chaque bosse est une tour, le niveau des creux le haut du mur
    for (const b of g.bumps) towers.push([(b.xc - ext.x0) / U, Math.max(0.5, (0.45 * (b.x1 - b.x0)) / U), Math.max(0.2, (g.base - b.yc) / U)]);
  }
  set.wallH = Math.max(0.3, (ext.y1 - wallTop) / U);
  set.towers = Math.min(9, towers.length);
  set.crest = listText(towers.slice(0, 9));
  const f = frameOf(morphOf({ ...a, ...set }));
  return { set, box: { x: ext.x0, y: ext.y1 + f.y0 * U, w: f.w * U, h: f.h * U } };
}

/** Poignées : le haut de chaque tour (la monter, la baisser, la déplacer), puis le haut du mur (sa hauteur). */
const guide: Guide = {
  spots: true,
  points: (a) => {
    const m = morphOf(a);
    const f = frameOf(m);
    const { W, H, towers } = layoutOf(m);
    // le mur : au milieu du plus long pan entre deux tours
    const spans = spansOf(W, towers);
    const best = spans.length ? spans.reduce((p, q) => (q[1] - q[0] > p[1] - p[0] ? q : p)) : [W / 2, W / 2];
    return [...towers.map((t) => ({ x: t.xc / f.w, y: (-(H + t.h) - f.y0) / f.h })), { x: (best[0] + best[1]) / 2 / f.w, y: (-H - f.y0) / f.h }];
  },
  set: (a, pts) => {
    const m = morphOf(a);
    const f = frameOf(m);
    const { W, H, towers } = layoutOf(m);
    const wallPt = pts[towers.length];
    const H2 = wallPt ? Math.max(0.3, -(f.y0 + wallPt.y * f.h)) : H;
    const k = towerHOf(m) / towerHOf({ ...m, towerH: DEF.towerH });
    const kw = towerWOf(m) / towerWOf({ ...m, towerW: DEF.towerW });
    const crest = listText(
      towers.map((t, i) => {
        const p = pts[i]!;
        const xc = Math.max(t.w / 2, Math.min(W - t.w / 2, p.x * f.w));
        return [xc, t.w / kw, Math.max(0.15, -(f.y0 + p.y * f.h) - H2) / k];
      }),
    );
    return { crest, towers: towers.length, wallH: (H2 * wallOf(DEF.height)) / wallOf(m.height), span: W };
  },
  units: (a) => {
    const f = frameOf(morphOf(a));
    return { w: f.w, h: f.h };
  },
  anchor: (a) => {
    const f = frameOf(morphOf(a));
    return { x: 0, y: -f.y0 / f.h };
  },
};

export const rampart: Generator = {
  guide,
  kind: 'rampart',
  name: 'Rempart',
  cycle: 2,
  cycleName: 'Cycle',
  cycleWhat: 'Le rempart sort de terre',
  presetName: 'Style',
  presets: PRESETS,
  params: [
    shape('height', 'Hauteur du mur', 'Hauteur du mur, du sol au pied des merlons'),
    shape('merlon', 'Merlons', 'Largeur des dents du crénelage'),
    shape('crenel', 'Créneaux', 'Largeur des vides entre les dents'),
    shape('teeth', 'Dents', 'Hauteur des merlons'),
    { key: 'towers', name: 'Tours', title: 'Nombre de tours (un autre nombre que celui du tracé les répartit régulièrement)', type: 'steps', min: 0, max: 9, def: DEF.towers, reshape: true },
    shape('towerW', 'Largeur des tours', 'Largeur des tours'),
    shape('towerH', 'Hauteur des tours', 'Hauteur des tours au-dessus du mur'),
    {
      key: 'roof',
      name: 'Coiffe',
      title: 'Ce qui coiffe les tours : des créneaux, une poivrière (pièce « Toits ») ou un toit plat',
      type: 'choice',
      def: 'crenel',
      options: [
        { id: 'crenel', name: 'Créneaux' },
        { id: 'cone', name: 'Poivrière' },
        { id: 'flat', name: 'Plat' },
      ],
    },
    shape('machi', 'Mâchicoulis', 'Tête des tours qui déborde sur des consoles'),
    shape('slits', 'Meurtrières', 'Fentes percées dans le mur et les tours'),
    { key: 'gate', name: 'Porte', title: 'Une porte en arc au milieu du plus long pan de mur', type: 'check', def: DEF.gate, on: 1, off: 0 },
    shape('ruin', 'Ruines', 'Merlons tombés et brèches dans le mur'),
    shape('depth', 'Sol', 'Épaisseur du sol sous le mur'),
    { key: 'seed', name: 'Graine', title: 'Autre tirage des ruines et des tours', type: 'steps', min: 1, max: 30, def: DEF.seed, reshape: true },
  ],
  gestures: () => [{ id: 'rise', name: 'Surgissement', note: 'le rempart sort de terre', len: 0.5, start: false }],
  parts: [
    { id: 'stone', name: 'Pierre', tint: 0 },
    { id: 'roofs', name: 'Toits', tint: 2 },
  ],
  cut,
  ratio: (a) => {
    const f = frameOf(morphOf(a));
    return f.w / f.h;
  },
  // un trait ouvert, couché, en dents régulières (des créneaux), avec ou sans tours ; le mur va jusqu'à la marge basse
  gesture: { input: 'open', extent: 'down', rules: ['horizontal', 'crenel'] },
  fromGesture,
  hint: 'hauteur du mur, merlons, tours et leur coiffe, meurtrières, porte et ruines se règlent ensuite',
  size: 0.8,
};

/** Cadre droit (unités) : largeur, haut, bas du sol ; le pied à y = 0 (forme posée sur un chemin, along.ts). */
export function lineOf(a: Anim) {
  const f = frameOf(morphOf(a));
  return { w: f.w, y0: f.y0, D: f.h + f.y0 };
}
