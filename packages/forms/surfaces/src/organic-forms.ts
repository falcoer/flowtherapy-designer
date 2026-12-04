import type { MultiPolygon } from 'polygon-clipping';
import type { Pt } from '@ftd/shape-kit/types';
import { mix, rng } from '@ftd/shape-kit/scatter';
import { fillet } from '@ftd/engine-surfaces/basic';
import { numOf, type Anim } from '@ftd/shape-kit/kit';
import { arc, centroid, clamp, clamp01, deg, disc, dropOutline, encPts, fitRatio, make, minus, r2, range, ring, scaleGeom, spans, steps, tangent, tiltFrom, tiltParam, turnGeom, uni, unit, wrapDeg, type Spec } from '@ftd/engine-surfaces/organic';

/*
 * Surfaces libres (famille « Surfaces simples ») : tache, cœur, goutte, feuille, lune, demi-cercle, parallélogramme,
 * chacune une description (Spec) posée sur le moteur d'organic.ts.
 */

// --- tache ---

/** Contour repris à pas égal (n points), lissé d'une moyenne glissante sur `win` points. */
function resampleClosed(pts: Pt[], n: number, win = 0): Pt[] {
  const R = [...pts, pts[0]!];
  const acc = [0];
  for (let i = 1; i < R.length; i++) acc.push(acc[i - 1]! + Math.hypot(R[i]!.x - R[i - 1]!.x, R[i]!.y - R[i - 1]!.y));
  const L = acc[acc.length - 1]!;
  const out: Pt[] = [];
  let j = 1;
  for (let k = 0; k < n; k++) {
    const d = (L * k) / n;
    while (j < R.length - 1 && acc[j]! < d) j++;
    const t = (d - acc[j - 1]!) / Math.max(1e-9, acc[j]! - acc[j - 1]!);
    out.push({ x: R[j - 1]!.x + (R[j]!.x - R[j - 1]!.x) * t, y: R[j - 1]!.y + (R[j]!.y - R[j - 1]!.y) * t });
  }
  if (win <= 0) return out;
  return out.map((_, i) => {
    let [x, y] = [0, 0];
    for (let d = -win; d <= win; d++) {
      const p = out[(i + d + n) % n]!;
      [x, y] = [x + p.x, y + p.y];
    }
    return { x: x / (2 * win + 1), y: y / (2 * win + 1) };
  });
}
function outlineOf(a: Anim): Pt[] {
  const s = typeof a.outline === 'string' ? a.outline : '';
  const pts = s
    ? s.split(';').map((xy) => {
        const [x, y] = xy.split(',').map(Number);
        return { x: x!, y: y! };
      })
    : [];
  return pts.length >= 8 && pts.every((p) => Number.isFinite(p.x) && Number.isFinite(p.y)) ? pts : disc(0.5, 0.5, 0.5, 64);
}

const blobSpec = (): Spec => ({
  kind: 'blob',
  name: 'Tache',
  hint: 'ondulation, nombre de vagues du bord et éclaboussures se règlent ensuite ; relief et bord dans les attributs',
  size: 0.45,
  params: [
    range('wobble', 'Ondulation', 'Bord lisse ou bien ondulé', 0.5),
    { key: 'lumps', name: 'Vagues du bord', title: 'Nombre d’ondulations sur le tour', type: 'steps', min: 3, max: 14, def: 7, reshape: true },
    { key: 'drops', name: 'Éclaboussures', title: 'Gouttelettes autour de la tache ; 0 = sans', type: 'steps', min: 0, max: 12, def: 0, reshape: true },
    { key: 'seed', name: 'Graine', title: 'Autre tirage', type: 'steps', min: 1, max: 30, def: 1, reshape: true },
  ],
  presets: [
    { id: 'ink', name: 'Encre', set: { wobble: 0.5, lumps: 7, drops: 5 } },
    { id: 'soft', name: 'Galet', set: { wobble: 0.2, lumps: 4, drops: 0 } },
    { id: 'splash', name: 'Éclaboussure', set: { wobble: 0.9, lumps: 11, drops: 9 } },
  ],
  moves: [{ id: 'quiver', name: 'Frémissement', note: 'le bord ondule', loop: true, cycle: 2, start: false }],
  geom: (a, mo) => {
    const wob = unit(a, 'wobble', 0.5);
    const L = clamp(Math.round(numOf(a, 'lumps', 7)), 3, 14);
    const drops = clamp(Math.round(numOf(a, 'drops', 0)), 0, 12);
    const seed = Math.max(1, Math.round(numOf(a, 'seed', 1)));
    const r = rng(mix(seed, 7));
    const ph = [r(), r(), r()].map((x) => x * 2 * Math.PI);
    const t = mo.quiver! >= 0 ? mo.quiver! * 2 * Math.PI : 0;
    const P = resampleClosed(outlineOf(a), 160, 3);
    const c = centroid(P);
    const R0 = P.reduce((s, p) => s + Math.hypot(p.x - c.x, p.y - c.y), 0) / P.length;
    const out = P.map((p, i) => {
      const th = (2 * Math.PI * i) / P.length;
      const n = 0.6 * Math.sin(L * th + ph[0]! + t) + 0.3 * Math.sin((L + 3) * th + ph[1]! - 1.3 * t) + 0.15 * Math.sin((2 * L + 1) * th + ph[2]!);
      const [dx, dy] = [p.x - c.x, p.y - c.y];
      const d = Math.hypot(dx, dy) || 1;
      const k = 1 + 0.14 * wob * n * (R0 / d);
      return { x: c.x + dx * k, y: c.y + dy * k };
    });
    const parts: MultiPolygon[] = [[ring(out)]];
    for (let i = 0; i < drops; i++) {
      const th = r() * 2 * Math.PI;
      const dist = R0 * (1.25 + 0.35 * r());
      const rr = R0 * (0.04 + 0.08 * r()) * (mo.quiver! >= 0 ? 1 + 0.15 * Math.sin(t + i) : 1);
      parts.push([ring(disc(c.x + dist * Math.cos(th), c.y + dist * Math.sin(th), rr, 24))]);
    }
    return uni(parts);
  },
  sig: { input: 'closed', extent: 'inside', rules: ['blobby'] },
  read: (_a, g, ext) => {
    // le contour tracé, repris à pas égal et ramené à la hauteur du trait
    const H = Math.max(1e-6, ext.y1 - ext.y0);
    const C = resampleClosed(g.pts, 64);
    const r3 = (x: number) => Math.round(x * 1000) / 1000;
    return { outline: C.map((p) => `${r3((p.x - ext.x0) / H)},${r3((p.y - ext.y0) / H)}`).join(';') };
  },
  guide: { read: outlineOf, write: (_a, P) => ({ outline: encPts(P) }), closed: true, dense: true },
});

// --- cœur ---

const heartSpec = (): Spec => ({
  kind: 'heart',
  name: 'Cœur',
  hint: 'creux, pointe et rotation se règlent ensuite ; relief et bord dans les attributs',
  size: 0.4,
  params: [range('cleft', 'Creux', 'Creux du haut, léger ou profond', 0.5), range('point', 'Pointe', 'Pointe courte (cœur rond) ou longue', 0.5), range('round', 'Arrondi', 'Pointe vive ou arrondie', 0.1), tiltParam()],
  presets: [
    { id: 'classic', name: 'Classique', set: { cleft: 0.5, point: 0.5, round: 0.1 } },
    { id: 'plump', name: 'Dodu', set: { cleft: 0.3, point: 0.15, round: 0.35 } },
    { id: 'slim', name: 'Élancé', set: { cleft: 0.7, point: 0.95, round: 0 } },
  ],
  moves: [{ id: 'beat', name: 'Cœur qui bat', note: 'deux battements rapprochés', loop: true, cycle: 1, start: false }],
  probes: [0],
  geom: (a, mo) => {
    const cleft = unit(a, 'cleft', 0.5);
    const point = unit(a, 'point', 0.5);
    const dx = 0.45 + 0.5 * cleft;
    const H = 1.3 + 1.5 * point;
    const T = { x: 0, y: H };
    const [Cl, Cr] = [{ x: -dx, y: 0 }, { x: dx, y: 0 }];
    const tr = tangent(T, Cr, 1, -1);
    const tl = tangent(T, Cl, 1, 1);
    const pick = (a1: Pt, a2: Pt, out: number) => (a1.x * out > a2.x * out ? a1 : a2);
    const pr = pick(tr, tangent(T, Cr, 1, 1), 1);
    const pl = pick(tl, tangent(T, Cl, 1, -1), -1);
    const wedge: MultiPolygon = [ring(fillet([T, pr, Cr, Cl, pl], 0))];
    let body = uni([[ring(disc(Cl.x, Cl.y, 1, 72))], [ring(disc(Cr.x, Cr.y, 1, 72))], wedge]);
    const rd = unit(a, 'round', 0.1);
    if (rd > 0.01) {
      // pointe arrondie : un disque tangent aux deux flancs remplace la pointe
      const side = Math.atan2(pr.y - T.y, pr.x - T.x);
      const half = Math.abs(Math.PI / 2 - Math.abs(side)) || 0.3;
      const rr = 0.6 * rd;
      const dist = rr / Math.sin(half);
      const O = { x: 0, y: H - dist };
      const cutY = O.y + rr * Math.sin(half);
      body = minus(body, [ring([{ x: -5, y: cutY }, { x: 5, y: cutY }, { x: 5, y: H + 1 }, { x: -5, y: H + 1 }])]);
      body = uni([body, [ring(disc(O.x, O.y, rr, 48))]]);
    }
    const t = mo.beat!;
    const k = t >= 0 ? 1 - 0.1 * (Math.exp(-(((t - 0.12) / 0.06) ** 2)) + 0.7 * Math.exp(-(((t - 0.32) / 0.06) ** 2))) : 1;
    const ctr = { x: 0, y: H / 2 - 0.3 };
    return turnGeom(scaleGeom(body, k, ctr), deg(numOf(a, 'tilt', 0)), ctr);
  },
  sig: { input: 'closed', extent: 'inside', rules: ['notched'] },
  read: (a, g) => {
    // l'axe du creux à la pointe, lu sur la silhouette ; à défaut, les coins
    const sure = g.heart.score >= 0.5;
    const tip = sure ? g.heart.tip : g.corners.filter((c) => c.convex).sort((x, y) => y.turn - x.turn)[0];
    const notch = sure ? g.heart.cleft : g.corners.filter((c) => !c.convex).sort((x, y) => y.turn - x.turn)[0];
    const c = centroid(g.pts);
    const from = notch ?? c;
    const set: Partial<Anim> = {};
    if (tip) set.tilt = wrapDeg(tiltFrom(tip.x - from.x, tip.y - from.y) + 180);
    const ang = deg((set.tilt as number) ?? 0);
    const sp = spans(g.pts, ang);
    set.point = fitRatio(heartSpec, a, 'point', steps(0, 1, 10), sp.across / Math.max(1e-9, sp.along));
    return set;
  },
});

// --- goutte ---

const dropSpec = (): Spec => ({
  kind: 'drop',
  name: 'Goutte',
  hint: 'longueur de la pointe, arrondi et rotation se règlent ensuite ; relief et bord dans les attributs',
  size: 0.35,
  params: [range('length', 'Pointe', 'Pointe courte ou longue', 0.45), range('round', 'Arrondi', 'Pointe vive ou arrondie', 0.05), tiltParam()],
  presets: [
    { id: 'water', name: 'Eau', set: { length: 0.45, round: 0.05 } },
    { id: 'tear', name: 'Larme', set: { length: 0.8, round: 0 } },
    { id: 'pearl', name: 'Perle', set: { length: 0.2, round: 0.4 } },
  ],
  moves: [{ id: 'drip', name: 'Suspension', note: 'la goutte s’étire et revient, prête à tomber', loop: true, cycle: 2, start: false }],
  geom: (a, mo) => {
    const t = mo.drip!;
    const s = t >= 0 ? 0.5 - 0.5 * Math.cos(2 * Math.PI * t) : 0;
    const L = (1.4 + 1.6 * unit(a, 'length', 0.45)) * (1 + 0.25 * s);
    const P = dropOutline({ x: 0, y: 0 }, 1 - 0.06 * s, { x: 0, y: -L });
    const rd = unit(a, 'round', 0.05);
    const V = rd > 0.01 ? roundTip(P, 0.5 * rd) : P;
    return turnGeom([ring(V)], deg(numOf(a, 'tilt', 0)), { x: 0, y: 0 });
  },
  sig: { input: 'closed', extent: 'inside', rules: ['tipped'] },
  read: (a, g) => {
    const tip = g.corners.filter((c) => c.convex).sort((x, y) => y.turn - x.turn)[0];
    const c = centroid(g.pts);
    const set: Partial<Anim> = {};
    if (tip) set.tilt = tiltFrom(tip.x - c.x, tip.y - c.y);
    const sp = spans(g.pts, deg(((set.tilt as number) ?? 0) - 90));
    set.length = fitRatio(dropSpec, a, 'length', steps(0, 1, 10), sp.along / Math.max(1e-9, sp.across));
    return set;
  },
});
/** Arrondit la pointe (premier point) d'un contour de goutte : un arc tangent aux deux flancs remplace la pointe. */
function roundTip(P: Pt[], r: number): Pt[] {
  const n = P.length;
  const [T, A, B] = [P[0]!, P[1]!, P[n - 1]!];
  const la = Math.hypot(A.x - T.x, A.y - T.y);
  const lb = Math.hypot(B.x - T.x, B.y - T.y);
  const ua = { x: (A.x - T.x) / la, y: (A.y - T.y) / la };
  const ub = { x: (B.x - T.x) / lb, y: (B.y - T.y) / lb };
  const half = Math.acos(clamp(ua.x * ub.x + ua.y * ub.y, -1, 1)) / 2;
  // le congé ne dépasse pas la moitié des flancs
  const d = Math.min(r / Math.tan(half), 0.5 * Math.min(la, lb));
  const rr = d * Math.tan(half);
  const bl = Math.hypot(ua.x + ub.x, ua.y + ub.y) || 1;
  const O = { x: T.x + ((ua.x + ub.x) / bl) * (rr / Math.sin(half)), y: T.y + ((ua.y + ub.y) / bl) * (rr / Math.sin(half)) };
  const Ta = { x: T.x + ua.x * d, y: T.y + ua.y * d };
  const Tb = { x: T.x + ub.x * d, y: T.y + ub.y * d };
  // de Tb à Ta par le côté de la pointe (le petit arc)
  const a0 = Math.atan2(Tb.y - O.y, Tb.x - O.x);
  let da = Math.atan2(Ta.y - O.y, Ta.x - O.x) - a0;
  while (da > Math.PI) da -= 2 * Math.PI;
  while (da < -Math.PI) da += 2 * Math.PI;
  const tip = Array.from({ length: 13 }, (_, k) => ({ x: O.x + rr * Math.cos(a0 + (da * k) / 12), y: O.y + rr * Math.sin(a0 + (da * k) / 12) }));
  // les flancs commencent aux points de tangence : on retire ce qui est plus près de la pointe
  const keep = P.slice(1).filter((p) => Math.hypot(p.x - T.x, p.y - T.y) > d + 1e-9);
  return [...tip, ...keep];
}

// --- feuille ---

const leafSpec = (): Spec => ({
  kind: 'leaf',
  name: 'Feuille',
  hint: 'largeur, pointes, nervure, tige et rotation se règlent ensuite ; relief et bord dans les attributs',
  size: 0.4,
  params: [
    range('width', 'Largeur', 'Feuille fine ou large', 0.45),
    range('pointy', 'Pointes', 'Bouts arrondis ou effilés', 0.5),
    range('belly', 'Ventre', 'Le plus large vers la tige ou vers la pointe', 0.4),
    { key: 'vein', name: 'Nervure', title: 'Nervure centrale percée', type: 'check', on: 1, off: 0, def: 0, reshape: true },
    { key: 'stem', name: 'Tige', title: 'Une petite tige au bout', type: 'check', on: 1, off: 0, def: 1, reshape: true },
    tiltParam(),
  ],
  presets: [
    { id: 'laurel', name: 'Laurier', set: { width: 0.35, pointy: 0.6, belly: 0.5, vein: 0, stem: 1 } },
    { id: 'beech', name: 'Hêtre', set: { width: 0.6, pointy: 0.35, belly: 0.4, vein: 1, stem: 1 } },
    { id: 'willow', name: 'Saule', set: { width: 0.18, pointy: 0.8, belly: 0.45, vein: 0, stem: 0 } },
    { id: 'petal', name: 'Pétale', set: { width: 0.55, pointy: 0.2, belly: 0.75, vein: 0, stem: 0 } },
  ],
  moves: [{ id: 'sway', name: 'Balancement', note: 'la feuille se balance depuis sa tige', loop: true, cycle: 2, start: false }],
  geom: (a, mo) => {
    const w = 0.12 + 0.75 * unit(a, 'width', 0.45);
    const k = 0.45 + 0.9 * unit(a, 'pointy', 0.5);
    const belly = unit(a, 'belly', 0.4);
    // abscisse le long de la feuille (y : 1 à la tige, -1 à la pointe), largeur en chaque point
    const n = 60;
    const half = (s: number) => {
      // le ventre déplace le plus large : s' = s décalé puis remis dans [-1, 1]
      const b = (belly - 0.5) * 0.9;
      const u = (s - b) / (1 - b * Math.sign(s - b));
      return w * Math.pow(Math.max(0, 1 - u * u), k);
    };
    const right: Pt[] = [];
    const left: Pt[] = [];
    for (let i = 0; i <= n; i++) {
      const s = -1 + (2 * i) / n;
      const h = half(s);
      right.push({ x: h, y: s });
      left.push({ x: -h, y: s });
    }
    let body: MultiPolygon = [ring([...right, ...left.reverse().slice(1, -1)])];
    if (numOf(a, 'stem', 1)) body = uni([body, [ring([{ x: -0.025, y: 0.9 }, { x: 0.025, y: 0.9 }, { x: 0.04, y: 1.35 }, { x: -0.01, y: 1.35 }])]]);
    if (numOf(a, 'vein', 0)) body = minus(body, [ring([{ x: -0.012, y: -0.75 }, { x: 0.012, y: -0.75 }, { x: 0.02, y: 0.85 }, { x: -0.02, y: 0.85 }])]);
    const t = mo.sway!;
    const sway = t >= 0 ? deg(9) * Math.sin(2 * Math.PI * t) : 0;
    return turnGeom(turnGeom(body, sway, { x: 0, y: 1 }), deg(numOf(a, 'tilt', 0)), { x: 0, y: 0 });
  },
  sig: { input: 'closed', extent: 'inside', rules: ['twotips'] },
  read: (a, g) => {
    const tips = g.corners.filter((c) => c.convex).sort((x, y) => y.turn - x.turn).slice(0, 2);
    const set: Partial<Anim> = { stem: 0 };
    if (tips.length === 2) {
      // la tige : le bout le plus bas
      const [base, top] = tips[0]!.y > tips[1]!.y ? [tips[0]!, tips[1]!] : [tips[1]!, tips[0]!];
      set.tilt = tiltFrom(top.x - base.x, top.y - base.y);
    }
    const sp = spans(g.pts, deg(((set.tilt as number) ?? 0) - 90));
    set.width = fitRatio(leafSpec, a, 'width', steps(0, 1, 20), sp.along / Math.max(1e-9, sp.across), { stem: 0 });
    return set;
  },
});

// --- lune ---

const moonSpec = (): Spec => ({
  kind: 'moon',
  name: 'Lune',
  hint: 'épaisseur du croissant et rotation se règlent ensuite ; relief et bord dans les attributs',
  size: 0.4,
  params: [range('thick', 'Épaisseur', 'Croissant fin ou presque plein', 0.4), tiltParam(0)],
  presets: [
    { id: 'thin', name: 'Fine', set: { thick: 0.2 } },
    { id: 'quarter', name: 'Quartier', set: { thick: 0.45 } },
    { id: 'gibbous', name: 'Gibbeuse', set: { thick: 0.75 } },
  ],
  moves: [{ id: 'phase', name: 'Phases', note: 'le croissant s’épaissit et s’affine', loop: true, cycle: 4, start: false }],
  geom: (a, mo) => {
    let th = unit(a, 'thick', 0.4);
    const t = mo.phase!;
    if (t >= 0) th = clamp01(th * (0.55 + 0.45 * Math.cos(2 * Math.PI * t)) + 0.05);
    // l'ombre : un disque de même rayon décalé vers l'ouverture (à droite avant rotation)
    // plus l'ombre s'éloigne, plus le croissant est épais
    const o = 0.25 + 1.45 * th;
    const body = minus([ring(disc(0, 0, 1, 96))], [ring(disc(o, 0, 1.04, 96))]);
    return turnGeom(body, deg(numOf(a, 'tilt', 0)), { x: 0, y: 0 });
  },
  probes: [0],
  sig: { input: 'closed', extent: 'inside', rules: ['crescent'] },
  read: (a, g) => {
    const tips = g.corners.filter((c) => c.convex).sort((x, y) => y.turn - x.turn).slice(0, 2);
    const c = centroid(g.pts);
    const set: Partial<Anim> = {};
    if (tips.length === 2) {
      const m = { x: (tips[0]!.x + tips[1]!.x) / 2, y: (tips[0]!.y + tips[1]!.y) / 2 };
      // l'ouverture : du centre du croissant vers le milieu de ses pointes ; rotation 0 = ouvert à droite
      set.tilt = wrapDeg(tiltFrom(m.x - c.x, m.y - c.y) - 90);
      // épaisseur : les proportions du croissant, le long de l'ouverture et en travers
      const sp = spans(g.pts, deg(set.tilt as number));
      set.thick = fitRatio(moonSpec, a, 'thick', steps(0, 1, 20), sp.across / Math.max(1e-9, sp.along));
    } else set.thick = 0.4;
    return set;
  },
});

// --- demi-cercle ---

const halfSpec = (): Spec => ({
  kind: 'semicircle',
  name: 'Demi-cercle',
  hint: 'ouverture, anneau et rotation se règlent ensuite ; relief et bord dans les attributs',
  size: 0.4,
  params: [
    range('sweep', 'Ouverture', 'Part du cercle (en degrés) : quart, demi, trois quarts…', 180, 30, 330),
    range('hole', 'Anneau', 'Plein, ou creusé en arc', 0),
    tiltParam(),
  ],
  presets: [
    { id: 'half', name: 'Demi', set: { sweep: 180, hole: 0 } },
    { id: 'rainbow', name: 'Arc-en-ciel', set: { sweep: 180, hole: 0.6 } },
    { id: 'quarter', name: 'Quart', set: { sweep: 90, hole: 0 } },
    { id: 'pac', name: 'Trois quarts', set: { sweep: 300, hole: 0 } },
  ],
  moves: [{ id: 'open', name: 'Éventail', note: 'la part s’ouvre et se referme', loop: true, cycle: 2, start: false }],
  probes: [0],
  geom: (a, mo) => {
    let sw = clamp(numOf(a, 'sweep', 180), 30, 330);
    const t = mo.open!;
    if (t >= 0) sw *= 0.15 + 0.85 * (0.5 + 0.5 * Math.cos(2 * Math.PI * t));
    const hole = unit(a, 'hole', 0);
    const a0 = -Math.PI / 2 - deg(sw) / 2;
    const a1 = -Math.PI / 2 + deg(sw) / 2;
    const n = Math.max(8, Math.round(sw / 3));
    const outer = arc({ x: 0, y: 0 }, 1, a0, a1, n);
    const inner = hole > 0.01 ? arc({ x: 0, y: 0 }, 0.95 * hole, a1, a0, n) : [{ x: 0, y: 0 }];
    return turnGeom([ring([...outer, ...inner])], deg(numOf(a, 'tilt', 0)), { x: 0, y: 0 });
  },
  sig: { input: 'closed', extent: 'inside', rules: ['halfround'] },
  read: (_a, g) => {
    const tips = g.corners.filter((c) => c.convex).sort((x, y) => y.turn - x.turn).slice(0, 2);
    const c = centroid(g.pts);
    const set: Partial<Anim> = { sweep: 180, hole: 0 };
    if (tips.length === 2) {
      const m = { x: (tips[0]!.x + tips[1]!.x) / 2, y: (tips[0]!.y + tips[1]!.y) / 2 };
      // l'arc bombe du côté du centre du tracé ; rotation 0 = bombé vers le haut
      set.tilt = tiltFrom(c.x - m.x, c.y - m.y);
    }
    return set;
  },
});

// --- parallélogramme ---

const paraSpec = (): Spec => ({
  kind: 'parallelogram',
  name: 'Parallélogramme',
  hint: 'biais, proportions et arrondi se règlent ensuite ; relief et bord dans les attributs',
  size: 0.45,
  params: [
    range('slant', 'Biais', 'Penché à gauche ou à droite', 0.35, -0.8, 0.8),
    range('stretch', 'Proportions', 'Plus large ou plus haut (de ¼ à 4 fois)', 0.35, -1, 1),
    range('round', 'Arrondi', 'Coins vifs ou arrondis', 0.05),
  ],
  presets: [
    { id: 'banner', name: 'Bandeau', set: { slant: 0.35, stretch: 0.6, round: 0.05 } },
    { id: 'tile', name: 'Carreau', set: { slant: 0.5, stretch: 0, round: 0 } },
    { id: 'speed', name: 'Vitesse', set: { slant: 0.8, stretch: 0.8, round: 0.15 } },
  ],
  moves: [{ id: 'lean', name: 'Balancier', note: 'le biais va et vient', loop: true, cycle: 2, start: false }],
  geom: (a, mo) => {
    const asp = Math.pow(2, 2 * clamp(numOf(a, 'stretch', 0.35), -1, 1));
    const [w, h] = [Math.sqrt(asp), 1 / Math.sqrt(asp)];
    let sl = clamp(numOf(a, 'slant', 0.35), -0.8, 0.8);
    const t = mo.lean!;
    if (t >= 0) sl *= Math.cos(2 * Math.PI * t);
    const k = sl * h;
    const V = [
      { x: -w + k, y: -h },
      { x: w + k, y: -h },
      { x: w - k, y: h },
      { x: -w - k, y: h },
    ];
    const minEdge = Math.min(2 * w, 2 * Math.hypot(k, h));
    return [ring(fillet(V, unit(a, 'round', 0.05) * 0.5 * minEdge))];
  },
  sig: { input: 'closed', extent: 'inside', rules: ['slanted'] },
  read: (_a, g) => {
    const C = g.corners.filter((c) => c.convex);
    const set: Partial<Anim> = { round: 0.05 };
    if (C.length === 4) {
      // les deux côtés presque horizontaux, et le biais des deux autres
      const sides = C.map((p, i) => [p, C[(i + 1) % 4]!] as const);
      const flat = sides.filter(([p, q]) => Math.abs(q.y - p.y) < 0.35 * Math.abs(q.x - p.x));
      const lean = sides.filter(([p, q]) => !(Math.abs(q.y - p.y) < 0.35 * Math.abs(q.x - p.x)));
      if (flat.length === 2 && lean.length === 2) {
        const sl = lean.map(([p, q]) => {
          const [top, bot] = p.y < q.y ? [p, q] : [q, p];
          return (top.x - bot.x) / Math.max(1e-9, bot.y - top.y);
        });
        const avg = (sl[0]! + sl[1]!) / 2;
        const W = flat.reduce((s, [p, q]) => s + Math.abs(q.x - p.x), 0) / 2;
        const H = lean.reduce((s, [p, q]) => s + Math.abs(q.y - p.y), 0) / 2;
        // biais rapporté à la hauteur : k = slant × h (demi-hauteur), décalage d'un bord à l'autre = 2k = avg × 2h
        set.slant = r2(clamp(avg, -0.8, 0.8));
        set.stretch = r2(clamp(Math.log2(W / Math.max(1e-9, H)) / 2, -1, 1));
      }
    }
    return set;
  },
});

export const blob = make(blobSpec());
export const heart = make(heartSpec());
export const drop = make(dropSpec());
export const leaf = make(leafSpec());
export const moon = make(moonSpec());
export const half = make(halfSpec());
export const parallelogram = make(paraSpec());
/** Pour les essais : les silhouettes à plat (unités de la forme). */
