import type { MultiPolygon } from 'polygon-clipping';
import type { GestureRead } from '../gesture-match';
import type { Pt } from '../shape-kit/types';
import { numOf, type Anim } from './kit';
import { clamp, clamp01, deg, make, minus, r2, range, ring, tiltParam, uni, unit, wrapDeg, type Spec } from './organic';
import { fillet } from './basic';

/*
 * Formes composées (lot 6) : anneau, croix, bulle, ballon, fanion, sceau. Une seule pièce chacune : relief et bord viennent
 * des attributs de l'atelier. Unité : la forme tient dans un rayon de l'ordre de 1 ; y vers le bas.
 */

const oval = (cx: number, cy: number, rx: number, ry: number, a = 0, n = 64): MultiPolygon => [
  ring(
    Array.from({ length: n }, (_, i) => {
      const t = (2 * Math.PI * i) / n;
      const [x, y] = [rx * Math.cos(t), ry * Math.sin(t)];
      return { x: cx + x * Math.cos(a) - y * Math.sin(a), y: cy + x * Math.sin(a) + y * Math.cos(a) };
    }),
  ),
];
const rot = (g: MultiPolygon, a: number, o: Pt = { x: 0, y: 0 }): MultiPolygon =>
  a ? g.map((pg) => pg.map((R) => R.map(([x, y]) => [o.x + (x - o.x) * Math.cos(a) - (y - o.y) * Math.sin(a), o.y + (x - o.x) * Math.sin(a) + (y - o.y) * Math.cos(a)] as [number, number]))) : g;
/** Trait épais le long d'un chemin (contour d'un seul tenant), épaisseur `wOf(u)`. */
function strand(P: Pt[], wOf: (u: number) => number): MultiPolygon {
  const n = P.length;
  const L: Pt[] = [];
  const R: Pt[] = [];
  for (let i = 0; i < n; i++) {
    const [a, b] = [P[Math.max(0, i - 1)]!, P[Math.min(n - 1, i + 1)]!];
    const l = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    const [nx, ny] = [-(b.y - a.y) / l, (b.x - a.x) / l];
    const w = Math.max(1e-4, wOf(i / (n - 1))) / 2;
    L.push({ x: P[i]!.x + nx * w, y: P[i]!.y + ny * w });
    R.push({ x: P[i]!.x - nx * w, y: P[i]!.y - ny * w });
  }
  return [ring([...L, ...R.reverse()])];
}
const centroid = (pts: Pt[]) => {
  let [x, y] = [0, 0];
  for (const p of pts) [x, y] = [x + p.x / pts.length, y + p.y / pts.length];
  return { x, y };
};
const SPIN = { id: 'spin', name: 'Tourne', note: 'la forme tourne sur elle-même', loop: true, cycle: 4, start: false } as const;

// --- anneau ---

const ringSpec = (): Spec => ({
  kind: 'ring',
  name: 'Anneau',
  hint: 'deux tours l’un dans l’autre : l’épaisseur suit leur écart. Segments et proportions se règlent ensuite',
  size: 0.4,
  params: [
    range('thick', 'Épaisseur', 'Anneau fin ou épais', 0.35),
    { key: 'segs', name: 'Segments', title: 'Anneau plein (0) ou coupé en segments', type: 'steps', min: 0, max: 12, def: 0, reshape: true },
    range('stretch', 'Proportions', 'Rond ou ovale', 0),
    tiltParam(),
  ],
  presets: [
    { id: 'ring', name: 'Anneau', set: { thick: 0.35, segs: 0, stretch: 0 } },
    { id: 'thin', name: 'Cercle', set: { thick: 0.1, segs: 0, stretch: 0 } },
    { id: 'dashed', name: 'Pointillé', set: { thick: 0.3, segs: 8, stretch: 0 } },
    { id: 'halo', name: 'Halo', set: { thick: 0.2, segs: 0, stretch: 0.6 } },
  ],
  moves: [{ ...SPIN, note: 'les segments tournent' }],
  probes: [0, 0.25],
  geom: (a, mo) => {
    const th = 0.06 + 0.8 * unit(a, 'thick', 0.35);
    const st = unit(a, 'stretch', 0);
    const [rx, ry] = [1, 1 - 0.55 * st];
    const t = deg(numOf(a, 'tilt', 0));
    let body = minus(oval(0, 0, rx, ry, 0, 96), oval(0, 0, rx - th, ry - th * ry, 0, 96));
    const n = clamp(Math.round(numOf(a, 'segs', 0)), 0, 12);
    if (n >= 2) {
      const sp = mo.spin! >= 0 ? (2 * Math.PI * mo.spin!) / n : 0;
      const cuts: MultiPolygon[] = [];
      for (let i = 0; i < n; i++) {
        const ang = sp + (2 * Math.PI * (i + 0.5)) / n;
        const w = 0.09 + 0.06 * th;
        const [c, s] = [Math.cos(ang), Math.sin(ang)];
        cuts.push([ring([{ x: -s * w, y: c * w }, { x: 2 * c - s * w, y: 2 * s + c * w }, { x: 2 * c + s * w, y: 2 * s - c * w }, { x: s * w, y: -c * w }])]);
      }
      body = minus(body, uni(cuts));
    }
    return rot(body, t);
  },
  sig: { input: 'any', extent: 'inside', rules: ['twoloops'] },
  read: (_a, g) => {
    const [l1, l2] = g.loops;
    const [o, i] = l1!.r >= l2!.r ? [l1!, l2!] : [l2!, l1!];
    return { thick: r2(clamp01((1 - i.r / o.r) / 0.8 - 0.06 / 0.8)), segs: 0, stretch: 0, cx: o.cx, cy: o.cy, R: o.r * 1.08 };
  },
  // l'anneau sur le tour extérieur
  place: (f, _g, _ext, set) => {
    const [cx, cy, R] = [Number(set.cx), Number(set.cy), Number(set.R)];
    delete set.cx;
    delete set.cy;
    delete set.R;
    return { x: cx + f.x0 * R, y: cy + f.y0 * R, w: f.w * R, h: f.h * R };
  },
});

// --- croix ---

const crossSpec = (): Spec => ({
  kind: 'cross',
  name: 'Croix',
  hint: 'largeur des bras et rotation lues dans le contour ; croix latine et arrondi se règlent ensuite',
  size: 0.4,
  params: [
    range('arm', 'Bras', 'Bras fins ou épais', 0.4),
    range('latin', 'Latine', 'Bras égaux ou traverse haute (croix latine)', 0),
    range('round', 'Arrondi', 'Bouts vifs ou arrondis', 0.1),
    tiltParam(),
  ],
  presets: [
    { id: 'plus', name: 'Plus', set: { arm: 0.4, latin: 0, round: 0.1, tilt: 0 } },
    { id: 'x', name: 'Croix de Saint-André', set: { arm: 0.35, latin: 0, round: 0, tilt: 45 } },
    { id: 'latin', name: 'Latine', set: { arm: 0.3, latin: 1, round: 0, tilt: 0 } },
    { id: 'soft', name: 'Douce', set: { arm: 0.5, latin: 0, round: 0.8, tilt: 0 } },
  ],
  moves: [SPIN],
  probes: [0, 0.125],
  geom: (a, mo) => {
    const w = (0.18 + 0.5 * unit(a, 'arm', 0.4)) / 2;
    const lat = unit(a, 'latin', 0);
    const cy = -0.35 * lat;
    const rd = unit(a, 'round', 0.1) * w;
    const bar = (x0: number, y0: number, x1: number, y1: number): MultiPolygon => [ring(fillet([{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }], rd))];
    const L = 1 - 0.2 * lat;
    const body = uni([bar(-w, -1, w, 1), bar(-L, cy - w, L, cy + w)]);
    return rot(body, deg(numOf(a, 'tilt', 0)) + (mo.spin! >= 0 ? (Math.PI / 2) * mo.spin! : 0));
  },
  sig: { input: 'closed', extent: 'inside', rules: ['plus'] },
  read: (_a, g) => {
    // les creux : leur écart donne la largeur des bras, leur orientation la rotation (0 ou 45°)
    const cc = g.corners.filter((c) => !c.convex);
    const e = g.ellipse;
    const R = Math.max(...g.pts.map((p) => Math.hypot(p.x - e.cx, p.y - e.cy)));
    const k = cc.reduce((s, c) => s + Math.hypot(c.x - e.cx, c.y - e.cy), 0) / Math.max(1, cc.length);
    // un creux est à √2 × la demi-largeur du centre
    const arm = r2(clamp01(((2 * k) / Math.SQRT2 / R - 0.18) / 0.5));
    const ang = cc.length ? cc.reduce((s, c) => s + ((((Math.atan2(c.y - e.cy, c.x - e.cx) * 180) / Math.PI) % 90) + 90) % 90, 0) / cc.length : 45;
    // creux en diagonale (45°) : une croix droite ; creux sur les axes : une croix en X
    const tilt = Math.abs(ang - 45) < 22 ? 0 : 45;
    return { arm, tilt, latin: 0 };
  },
});

// --- bulle ---

const bubbleSpec = (): Spec => ({
  kind: 'speech',
  name: 'Bulle',
  hint: 'la pointe va là où le trait la dessine ; arrondi, proportions et bulle de pensée se règlent ensuite',
  size: 0.45,
  params: [
    range('round', 'Arrondi', 'Bulle carrée ou ronde', 0.85),
    range('stretch', 'Proportions', 'Plus large ou plus haute', 0.4, -1, 1),
    range('tail', 'Pointe', 'Pointe courte ou longue', 0.5),
    range('aim', 'Direction', 'Où part la pointe, autour de la bulle (en degrés)', 120, -180, 180),
    { key: 'think', name: 'Pensée', title: 'Bulle de pensée : des petits ronds au lieu de la pointe', type: 'check', on: 1, off: 0, def: 0, reshape: true },
  ],
  presets: [
    { id: 'say', name: 'Parole', set: { round: 0.85, stretch: 0.4, tail: 0.5, think: 0 } },
    { id: 'box', name: 'Encadré', set: { round: 0.2, stretch: 0.5, tail: 0.4, think: 0 } },
    { id: 'think', name: 'Pensée', set: { round: 1, stretch: 0.35, tail: 0.6, think: 1 } },
  ],
  moves: [{ id: 'talk', name: 'Parle', note: 'la bulle se gonfle par à-coups, comme une voix', loop: true, cycle: 1, start: false }],
  probes: [0, 0.25],
  geom: (a, mo) => {
    const asp = Math.pow(2, 1.2 * clamp(numOf(a, 'stretch', 0.4), -1, 1));
    const [rx, ry] = [Math.sqrt(asp), 1 / Math.sqrt(asp)];
    const k = mo.talk! >= 0 ? 1 + 0.06 * Math.abs(Math.sin(2 * Math.PI * mo.talk! * 2)) : 1;
    const rd = unit(a, 'round', 0.85);
    // corps : un rectangle aux coins arrondis jusqu'à l'ellipse
    const body: MultiPolygon =
      rd > 0.97
        ? oval(0, 0, rx * k, ry * k)
        : [ring(fillet([{ x: -rx * k, y: -ry * k }, { x: rx * k, y: -ry * k }, { x: rx * k, y: ry * k }, { x: -rx * k, y: ry * k }], rd * Math.min(rx, ry) * k))];
    const aim = deg(numOf(a, 'aim', 120) - 90);
    const len = 0.35 + 0.9 * unit(a, 'tail', 0.5);
    const [c, s] = [Math.cos(aim), Math.sin(aim)];
    // le bord dans la direction visée (ellipse), puis la pointe au-delà
    const edge = 1 / Math.sqrt((c / rx) ** 2 + (s / ry) ** 2);
    const tip = { x: c * (edge + len), y: s * (edge + len) };
    if (numOf(a, 'think', 0) > 0) {
      const dots: MultiPolygon[] = [];
      for (let i = 0; i < 3; i++) {
        const u = (i + 1) / 3.2;
        const d = edge * 0.95 + len * u;
        dots.push(oval(c * d, s * d, 0.17 * (1 - 0.55 * u), 0.17 * (1 - 0.55 * u), 0, 24));
      }
      return uni([body, ...dots]);
    }
    const base = edge * 0.7;
    const half = 0.22;
    const w = { x: -s * half, y: c * half };
    // la pointe se courbe un peu, comme une virgule
    const mid = { x: c * (base + len * 0.6) + w.x * 0.4, y: s * (base + len * 0.6) + w.y * 0.4 };
    return uni([body, [ring([{ x: c * base + w.x, y: s * base + w.y }, mid, tip, { x: c * base - w.x, y: s * base - w.y }])]]);
  },
  sig: { input: 'closed', extent: 'inside', rules: ['tailed'] },
  read: (_a, g) => {
    const t = g.corners.find((c) => c.convex)!;
    // le corps sans sa pointe : les points loin de la pointe
    const e = g.ellipse;
    const R = Math.sqrt(e.a * e.b);
    const body = g.pts.filter((p) => Math.hypot(p.x - t.x, p.y - t.y) > 0.8 * R);
    const c = centroid(body.length > 8 ? body : g.pts);
    let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
    for (const p of body) [x0, y0, x1, y1] = [Math.min(x0, p.x), Math.min(y0, p.y), Math.max(x1, p.x), Math.max(y1, p.y)];
    const stretch = r2(clamp(Math.log2((x1 - x0) / Math.max(1e-9, y1 - y0)) / 1.2, -1, 1));
    const aim = wrapDeg((Math.atan2(t.y - c.y, t.x - c.x) * 180) / Math.PI + 90);
    const edge = Math.hypot(t.x - c.x, t.y - c.y) / Math.max(1e-9, Math.sqrt(((x1 - x0) / 2) * ((y1 - y0) / 2)));
    return { aim, stretch, round: 1, tail: r2(clamp01((edge - 1 - 0.35) / 0.9)), think: 0 };
  },
});

// --- ballon ---

const balloonSpec = (): Spec => ({
  kind: 'balloon',
  name: 'Ballon',
  hint: 'un tour puis le fil : la longueur du fil suit le trait. Forme, nœud et ondulation du fil se règlent ensuite',
  size: 0.4,
  params: [
    range('stretch', 'Forme', 'Ballon rond ou en œuf', 0.35),
    range('string', 'Fil', 'Fil court ou long', 0.5),
    range('wave', 'Ondulation', 'Fil droit ou ondulé', 0.5),
    { key: 'knot', name: 'Nœud', title: 'Le petit nœud sous le ballon', type: 'check', on: 1, off: 0, def: 1, reshape: true },
  ],
  presets: [
    { id: 'party', name: 'Fête', set: { stretch: 0.35, string: 0.5, wave: 0.5, knot: 1 } },
    { id: 'round', name: 'Rond', set: { stretch: 0, string: 0.35, wave: 0.2, knot: 1 } },
    { id: 'long', name: 'Long fil', set: { stretch: 0.45, string: 1, wave: 0.8, knot: 1 } },
  ],
  moves: [{ id: 'float', name: 'Flotte', note: 'le ballon monte et descend, le fil ondule', loop: true, cycle: 2, start: false }],
  probes: [0, 0.25, 0.5, 0.75],
  geom: (a, mo) => {
    const st = unit(a, 'stretch', 0.35);
    const [rx, ry] = [0.6, 0.6 * (1 + 0.45 * st)];
    const t = mo.float! >= 0 ? mo.float! : -1;
    const bob = t >= 0 ? 0.06 * Math.sin(2 * Math.PI * t) : 0;
    const cy = -ry + bob;
    // le ballon un peu en poire : plus étroit vers le nœud
    const shell: MultiPolygon = [
      ring(
        Array.from({ length: 72 }, (_, i) => {
          const th = (2 * Math.PI * i) / 72;
          const y = Math.sin(th);
          return { x: rx * Math.cos(th) * (1 - 0.12 * Math.max(0, y)), y: cy + ry * y };
        }),
      ),
    ];
    const parts: MultiPolygon[] = [shell];
    const knotY = cy + ry;
    if (numOf(a, 'knot', 1) > 0) parts.push([ring([{ x: -0.07, y: knotY + 0.09 }, { x: 0, y: knotY - 0.03 }, { x: 0.07, y: knotY + 0.09 }])]);
    const L = 0.4 + 1.6 * unit(a, 'string', 0.5);
    const wv = unit(a, 'wave', 0.5);
    const P = Array.from({ length: 40 }, (_, i) => {
      const u = i / 39;
      const ph = t >= 0 ? 2 * Math.PI * t : 0;
      return { x: 0.12 * wv * Math.sin(2 * Math.PI * (1.5 * u) - ph) * u, y: knotY + 0.07 + L * u };
    });
    parts.push(strand(P, () => 0.035));
    return uni(parts);
  },
  sig: { input: 'open', extent: 'inside', rules: ['balloon'] },
  read: (_a, g) => {
    // la boucle : le début du trait (jusqu'à un tour) ; le fil : le reste
    const raw = g.reversed ? [...g.pts].reverse() : g.pts;
    const b = g.bounds;
    const k = Math.max(3, Math.round(raw.length * Math.min(0.85, g.loopMid * 2)));
    const loop = raw.slice(0, k);
    let [y0, y1, x0, x1] = [Infinity, -Infinity, Infinity, -Infinity];
    for (const p of loop) [x0, x1, y0, y1] = [Math.min(x0, p.x), Math.max(x1, p.x), Math.min(y0, p.y), Math.max(y1, p.y)];
    const ballH = Math.max(1e-6, y1 - y0);
    const strLen = Math.max(0, b.y1 - y1);
    // ballon (hauteur 1,2 × (1 + 0,45 × forme)) puis le fil (0,4 à 2) : la longueur du fil suit le trait
    const stretch = r2(clamp01(((y1 - y0) / Math.max(1e-6, x1 - x0) - 1) / 0.45));
    const unitH = ballH / (1.2 * (1 + 0.45 * stretch));
    return { stretch, string: r2(clamp01((strLen / unitH - 0.4) / 1.6)) };
  },
});

// --- fanion ---

const pennantSpec = (): Spec => ({
  kind: 'pennant',
  name: 'Fanion',
  hint: 'la pointe va du côté où le trait l’a dessinée ; longueur, hampe et queue d’aronde se règlent ensuite',
  size: 0.4,
  params: [
    range('length', 'Longueur', 'Fanion court ou long', 0.5),
    { key: 'pole', name: 'Hampe', title: 'Le fanion tenu par une hampe', type: 'check', on: 1, off: 0, def: 1, reshape: true },
    range('notch', 'Queue d’aronde', 'Bout pointu (0) ou fendu', 0),
    { key: 'left', name: 'Vers la gauche', title: 'La pointe à gauche', type: 'check', on: 1, off: 0, def: 0, reshape: true },
  ],
  presets: [
    { id: 'pennant', name: 'Fanion', set: { length: 0.5, pole: 1, notch: 0 } },
    { id: 'swallow', name: 'Guidon', set: { length: 0.45, pole: 1, notch: 0.6 } },
    { id: 'flag', name: 'Seul', set: { length: 0.6, pole: 0, notch: 0 } },
  ],
  moves: [{ id: 'flutter', name: 'Au vent', note: 'le fanion ondule', loop: true, cycle: 1, start: false }],
  probes: [0, 0.25, 0.5, 0.75],
  geom: (a, mo) => {
    const L = 0.9 + 1.2 * unit(a, 'length', 0.5);
    const pole = numOf(a, 'pole', 1) > 0;
    const notch = unit(a, 'notch', 0);
    const H = 0.62;
    const t = mo.flutter!;
    const n = 24;
    const wave = (u: number) => (t >= 0 ? 0.1 * u * Math.sin(2 * Math.PI * (u * 1.2 - t)) : 0);
    const top: Pt[] = [];
    const bot: Pt[] = [];
    for (let i = 0; i <= n; i++) {
      const u = i / n;
      const h = (H / 2) * (1 - u);
      top.push({ x: L * u, y: -h + wave(u) });
      bot.push({ x: L * u, y: h + wave(u) });
    }
    let flag: MultiPolygon;
    if (notch > 0.01) {
      // queue d'aronde : le bout fendu en V
      const cutAt = 1 - 0.5 * notch;
      const T = top.filter((p) => p.x <= L * cutAt + 1e-9);
      const B = bot.filter((p) => p.x <= L * cutAt + 1e-9);
      const tipT = { x: L, y: -(H / 2) * (1 - cutAt) * 0.9 + wave(1) };
      const tipB = { x: L, y: (H / 2) * (1 - cutAt) * 0.9 + wave(1) };
      flag = [ring([...T, tipT, { x: L * (cutAt + (1 - cutAt) * 0.35), y: wave(1) }, tipB, ...B.reverse()])];
    } else flag = [ring([...top, ...bot.reverse().slice(1)])];
    const parts = [flag];
    if (pole) parts.push([ring([{ x: -0.07, y: -H / 2 - 0.12 }, { x: 0.01, y: -H / 2 - 0.12 }, { x: 0.01, y: 1.4 }, { x: -0.07, y: 1.4 }])]);
    const body = uni(parts);
    return numOf(a, 'left', 0) > 0 ? body.map((pg) => pg.map((R) => R.map(([x, y]) => [-x, y] as [number, number]).reverse())) : body;
  },
  sig: { input: 'closed', extent: 'inside', rules: ['pennant'] },
  read: (_a, g) => {
    // la pointe : le coin le plus loin des deux autres
    const C = g.corners.filter((c) => c.convex);
    const far = (i: number) => C.reduce((s, c) => s + Math.hypot(c.x - C[i]!.x, c.y - C[i]!.y), 0);
    const tip = [0, 1, 2].sort((i, j) => far(j) - far(i))[0]!;
    const others = C.filter((_, i) => i !== tip);
    const base = { x: (others[0]!.x + others[1]!.x) / 2, y: (others[0]!.y + others[1]!.y) / 2 };
    const L = Math.hypot(C[tip]!.x - base.x, C[tip]!.y - base.y);
    const H = Math.hypot(others[0]!.x - others[1]!.x, others[0]!.y - others[1]!.y);
    return { left: C[tip]!.x < base.x ? 1 : 0, pole: 0, length: r2(clamp01(((L / Math.max(1e-9, H)) * 0.62 - 0.9) / 1.2)) };
  },
});

// --- sceau ---

const sealSpec = (): Spec => ({
  kind: 'seal',
  name: 'Sceau',
  hint: 'nombre de dents lu dans le contour ; profondeur, dents rondes et anneau se règlent ensuite',
  size: 0.4,
  params: [
    { key: 'teeth', name: 'Dents', title: 'Nombre de dents', type: 'steps', min: 12, max: 40, def: 24, reshape: true },
    range('depth', 'Profondeur', 'Dents à peine marquées ou profondes', 0.35),
    { key: 'soft', name: 'Festons', title: 'Dents arrondies en festons', type: 'check', on: 1, off: 0, def: 0, reshape: true },
    { key: 'inner', name: 'Anneau', title: 'Un anneau en creux à l’intérieur', type: 'check', on: 1, off: 0, def: 0, reshape: true },
  ],
  presets: [
    { id: 'seal', name: 'Sceau', set: { teeth: 24, depth: 0.35, soft: 0, inner: 0 } },
    { id: 'badge', name: 'Macaron', set: { teeth: 18, depth: 0.5, soft: 1, inner: 1 } },
    { id: 'stamp', name: 'Tampon', set: { teeth: 36, depth: 0.25, soft: 0, inner: 1 } },
  ],
  moves: [{ ...SPIN, note: 'le sceau tourne' }],
  probes: [0],
  geom: (a, mo) => {
    const n = clamp(Math.round(numOf(a, 'teeth', 24)), 12, 40);
    const d = 0.04 + 0.2 * unit(a, 'depth', 0.35);
    const soft = numOf(a, 'soft', 0) > 0;
    const sp = mo.spin! >= 0 ? (2 * Math.PI * mo.spin!) / n : 0;
    const m = n * 12;
    const P = Array.from({ length: m }, (_, i) => {
      const th = (2 * Math.PI * i) / m + sp;
      const u = ((i / 12) % 1 + 1) % 1;
      const k = soft ? Math.abs(Math.sin(Math.PI * u)) : 1 - Math.abs(2 * u - 1);
      const r = 1 - d + d * k;
      return { x: r * Math.cos(th), y: r * Math.sin(th) };
    });
    let body: MultiPolygon = [ring(P)];
    if (numOf(a, 'inner', 0) > 0) body = minus(body, minus(oval(0, 0, 0.78 - d, 0.78 - d, 0, 96), oval(0, 0, 0.72 - d, 0.72 - d, 0, 96)));
    return body;
  },
  sig: { input: 'closed', extent: 'inside', rules: ['serrated'] },
  read: (_a, g) => {
    const teeth = clamp(g.corners.filter((c) => c.convex).length, 12, 40);
    const c = { x: g.ellipse.cx, y: g.ellipse.cy };
    const ds = g.pts.map((p) => Math.hypot(p.x - c.x, p.y - c.y));
    const [lo, hi] = [Math.min(...ds), Math.max(...ds)];
    return { teeth, depth: r2(clamp01(((hi - lo) / Math.max(1e-9, hi) - 0.04) / 0.2)) };
  },
});

export const ring_ = make(ringSpec());
export const cross = make(crossSpec());
export const speech = make(bubbleSpec());
export const balloon = make(balloonSpec());
export const pennant = make(pennantSpec());
export const seal = make(sealSpec());

// --- oiseau (V) et œil (amande) : les générateurs animés existants reçoivent leur geste ---

/** Un V : l'envergure couvre le trait ; plus il est creusé, plus les ailes montent (la vue passe de dessous à de face). */
export function birdFromGesture(ratio: (a: Anim) => number) {
  return (a: Anim, g: GestureRead) => {
    const b = g.bounds;
    const [w, h] = [b.x1 - b.x0, b.y1 - b.y0];
    const set: Partial<Anim> = { view: r2(clamp01((h / Math.max(1e-9, w) - 0.15) / 0.6)) };
    const r = ratio({ ...a, ...set });
    const W = w * 1.05;
    return { set, box: { x: (b.x0 + b.x1) / 2 - W / 2, y: (b.y0 + b.y1) / 2 - W / r / 2, w: W, h: W / r } };
  };
}
/** Une amande couchée : l'œil couvre sa largeur, et s'ouvre selon sa hauteur. */
export function eyeFromGesture(ratio: (a: Anim) => number, eyeH: number) {
  return (a: Anim, g: GestureRead) => {
    const b = g.bounds;
    const [w, h] = [b.x1 - b.x0, b.y1 - b.y0];
    const set: Partial<Anim> = { open: r2(clamp((h / Math.max(1e-9, w)) / eyeH, 0.3, 1)) };
    const r = ratio({ ...a, ...set });
    return { set, box: { x: b.x0, y: (b.y0 + b.y1) / 2 - w / r / 2, w, h: w / r } };
  };
}
