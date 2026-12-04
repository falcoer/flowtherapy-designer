import polygonClipping, { type MultiPolygon, type Polygon } from 'polygon-clipping';
import { ringsToPath } from '@ftd/shape-kit/cut';
import type { Pt } from '@ftd/shape-kit/types';
import { cached, numOf, type Anim, type Generator, type Param, type Preset, type Progress } from '@ftd/shape-kit/kit';

/*
 * Buste d'alpaga paramétrique, sans accessoire : une seule silhouette, faite pour servir de masque (Surface inversée)
 * ou de forme pleine. Il se décrit par des types de pièces (vue, oreilles, museau, toison, coupe du bas) et par des réglages
 * continus (longueur des poils, toupet, laine des joues, tête, cou, encolure, poitrail, oreilles, museau).
 * Les espèces (Huacaya, Suri, lama, vigogne…) sont des jeux de ces réglages (Generator.presets).
 * Construction : chaque pièce (crâne, museau, oreilles, toupet, cou) est un contour simple ; la toison s'ajoute en repoussant
 * le contour des pièces laineuses (festons, boucles ou mèches qui tombent), puis tout est réuni en un seul contour.
 * De face, la moitié droite est faite puis reflétée : le buste est symétrique.
 * Unité : la tête mesure environ 1,6 de large ; y vers le bas, le crâne centré en (0, 0).
 */

type View = 'face' | 'profile';
type Ear = 'spear' | 'banana' | 'round' | 'droop';
type Muzzle = 'short' | 'long' | 'square' | 'fine';
type Fur = 'shorn' | 'wool' | 'curl' | 'locks';
type Base = 'flat' | 'round' | 'point';

const VIEWS = ['face', 'profile'] as const;
const EARS = ['spear', 'banana', 'round', 'droop'] as const;
const MUZZLES = ['short', 'long', 'square', 'fine'] as const;
const FURS = ['shorn', 'wool', 'curl', 'locks'] as const;
const BASES = ['flat', 'round', 'point'] as const;

interface Morph {
  view: View;
  ear: Ear;
  muzzle: Muzzle;
  fur: Fur;
  base: Base;
  furL: number;
  top: number;
  cheeks: number;
  head: number;
  neckL: number;
  neckW: number;
  chest: number;
  earL: number;
  earS: number;
  muzL: number;
  muzW: number;
  seed: number;
}

/** Réglages de départ : un alpaga Huacaya de face. */
const DEF = {
  view: 'face',
  ear: 'spear',
  muzzle: 'short',
  fur: 'wool',
  base: 'flat',
  furL: 0.55,
  top: 0.7,
  cheeks: 0.6,
  head: 0.5,
  neckL: 0.4,
  neckW: 0.55,
  chest: 0.5,
  earL: 0.4,
  earS: 0.35,
  muzL: 0.35,
  muzW: 0.5,
  seed: 1,
} as const;

const unit = (a: Anim, k: string, d: number) => Math.max(0, Math.min(1, numOf(a, k, d)));
const pick = <T extends string>(a: Anim, k: string, ok: readonly T[], d: T): T => (ok.includes(a[k] as T) ? (a[k] as T) : d);

function morphOf(a: Anim): Morph {
  return {
    view: pick(a, 'view', VIEWS, DEF.view),
    ear: pick(a, 'ear', EARS, DEF.ear),
    muzzle: pick(a, 'muzzle', MUZZLES, DEF.muzzle),
    fur: pick(a, 'fur', FURS, DEF.fur),
    base: pick(a, 'base', BASES, DEF.base),
    furL: unit(a, 'furL', DEF.furL),
    top: unit(a, 'top', DEF.top),
    cheeks: unit(a, 'cheeks', DEF.cheeks),
    head: unit(a, 'head', DEF.head),
    neckL: unit(a, 'neckL', DEF.neckL),
    neckW: unit(a, 'neckW', DEF.neckW),
    chest: unit(a, 'chest', DEF.chest),
    earL: unit(a, 'earL', DEF.earL),
    earS: unit(a, 'earS', DEF.earS),
    muzL: unit(a, 'muzL', DEF.muzL),
    muzW: unit(a, 'muzW', DEF.muzW),
    seed: Math.max(1, Math.min(9, Math.round(numOf(a, 'seed', DEF.seed)))),
  };
}
const keyOf = (m: Morph) => Object.values(m).join('|');

// --- outils de contour ---

const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
const smooth = (x: number) => {
  const t = clamp01(x);
  return t * t * (3 - 2 * t);
};
const hash = (j: number) => {
  const s = Math.sin(j * 12.9898 + 78.233) * 43758.5453;
  return s - Math.floor(s);
};

function ellipse(cx: number, cy: number, rx: number, ry: number, n = 56): Pt[] {
  return Array.from({ length: n }, (_, i) => {
    const th = (2 * Math.PI * i) / n;
    return { x: cx + rx * Math.cos(th), y: cy + ry * Math.sin(th) };
  });
}
/** Enveloppe convexe (pour une capsule entre deux disques). */
function hull(pts: Pt[]): Pt[] {
  const P = [...pts].sort((p, q) => p.x - q.x || p.y - q.y);
  const cross = (o: Pt, p: Pt, q: Pt) => (p.x - o.x) * (q.y - o.y) - (p.y - o.y) * (q.x - o.x);
  const half = (list: Pt[]) => {
    const h: Pt[] = [];
    for (const p of list) {
      while (h.length >= 2 && cross(h[h.length - 2]!, h[h.length - 1]!, p) <= 0) h.pop();
      h.push(p);
    }
    h.pop();
    return h;
  };
  return [...half(P), ...half([...P].reverse())];
}
/** Bout carré aux coins arrondis (superellipse), pour un museau carré. */
function squircle(cx: number, cy: number, r: number, n = 40): Pt[] {
  return Array.from({ length: n }, (_, i) => {
    const th = (2 * Math.PI * i) / n;
    const [c, s] = [Math.cos(th), Math.sin(th)];
    const k = Math.pow(Math.abs(c) ** 5 + Math.abs(s) ** 5, -1 / 5);
    return { x: cx + r * k * c, y: cy + r * k * s };
  });
}
const signedArea = (R: Pt[]) => {
  let s = 0;
  for (let i = 0; i < R.length; i++) {
    const [p, q] = [R[i]!, R[(i + 1) % R.length]!];
    s += p.x * q.y - q.x * p.y;
  }
  return s / 2;
};
/** Le contour repris à pas réguliers (le long de sa longueur), et sa longueur. */
function resample(R: Pt[], step: number): { pts: Pt[]; len: number } {
  const seg: number[] = [];
  let len = 0;
  for (let i = 0; i < R.length; i++) {
    const [p, q] = [R[i]!, R[(i + 1) % R.length]!];
    const d = Math.hypot(q.x - p.x, q.y - p.y);
    seg.push(d);
    len += d;
  }
  const n = Math.max(12, Math.round(len / step));
  const out: Pt[] = [];
  let i = 0;
  let acc = 0;
  for (let k = 0; k < n; k++) {
    const s = (k / n) * len;
    while (i < R.length - 1 && acc + seg[i]! < s) acc += seg[i++]!;
    const [p, q] = [R[i]!, R[(i + 1) % R.length]!];
    const t = seg[i]! > 0 ? (s - acc) / seg[i]! : 0;
    out.push({ x: p.x + (q.x - p.x) * t, y: p.y + (q.y - p.y) * t });
  }
  return { pts: out, len };
}

/**
 * La toison sur un contour : chaque point est repoussé vers l'extérieur de `L` au plus, selon le type de poil,
 * pondéré par `w` (0 = peau nue : museau, base du buste). Les festons tombent juste sur la longueur du contour (pas de saut à la couture).
 * Laineuse : festons ronds ; bouclée : petites boucles serrées ; mèches : pointes qui tombent (la pesanteur tire vers le bas) ; rase : à peine gonflée.
 */
function fluff(R: Pt[], fur: Fur, L: number, w: (p: Pt) => number, salt: number): Pt[] {
  if (L < 1e-3) return R;
  const lam0 = fur === 'wool' ? 0.12 + 0.35 * L : fur === 'curl' ? 0.07 + 0.12 * L : fur === 'locks' ? 0.09 + 0.2 * L : 0.3;
  const { pts, len } = resample(R, lam0 / 12);
  const bumps = Math.max(3, Math.round(len / lam0));
  const lam = len / bumps;
  const S = Math.sign(signedArea(pts)) || 1;
  const n = pts.length;
  return pts.map((p, i) => {
    const ww = clamp01(w(p));
    if (ww <= 0) return p;
    const [a, b] = [pts[(i - 1 + n) % n]!, pts[(i + 1) % n]!];
    const tl = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    let [nx, ny] = [(S * (b.y - a.y)) / tl, (-S * (b.x - a.x)) / tl];
    const s = (i / n) * len;
    const f = (s / lam) % 1;
    const h = hash(Math.floor(s / lam) + salt * 97);
    let d: number;
    if (fur === 'shorn') d = 0.3 * L;
    else if (fur === 'wool') d = L * (0.3 + 0.7 * Math.sqrt(Math.max(0, 1 - (2 * f - 1) ** 2)) * (0.75 + 0.5 * h));
    else if (fur === 'curl') d = L * (0.45 + 0.55 * Math.sqrt(Math.max(0, 1 - (2 * f - 1) ** 2)) * (0.6 + 0.8 * h));
    else {
      d = L * (0.15 + 1.2 * Math.pow(1 - Math.abs(2 * f - 1), 1.6) * (0.55 + 0.9 * h));
      // les mèches penchent vers le bas
      const [gx, gy] = [nx, ny + 0.9];
      const gl = Math.hypot(gx, gy);
      if (gl > 0.35) [nx, ny] = [gx / gl, gy / gl];
    }
    return { x: p.x + nx * d * ww, y: p.y + ny * d * ww };
  });
}

/**
 * Une oreille : partant de `base` dans la direction `ang` (radians depuis la verticale, vers la droite positif), longueur `len`, demi-largeur `wid`.
 * `side` = 1 à droite, -1 à gauche (de profil : -1, la pointe d'une oreille en banane revient vers l'avant).
 */
function earShape(t: Ear, base: Pt, ang: number, side: number, len: number, wid: number): Pt[] {
  const d = { x: Math.sin(ang), y: -Math.cos(ang) };
  const l = { x: Math.cos(ang), y: Math.sin(ang) };
  const hw = (u0: number) => {
    const u = Math.min(1, u0);
    const root = Math.pow(clamp01((u + 0.15) / 0.4), 0.5);
    if (t === 'banana') return wid * 0.85 * Math.pow(1 - u, 0.35) * root;
    if (t === 'round') return wid * 1.15 * Math.sqrt(Math.max(0, 1 - (2 * clamp01((u + 0.15) / 1.15) - 1) ** 2));
    if (t === 'droop') return wid * Math.pow(1 - u, 0.45) * root;
    return wid * Math.pow(1 - u, 0.75) * root;
  };
  // courbure : vers l'intérieur pour la banane, vers le bas pour l'oreille tombante
  const bend = (u0: number) => {
    const u = Math.max(0, u0);
    return t === 'banana' ? -0.3 * Math.pow(u, 2.2) : t === 'droop' ? 0.22 * u * u : t === 'spear' ? -0.04 * u * u : 0;
  };
  const at = (u: number, v: number): Pt => {
    const off = v + side * bend(u) * len;
    return { x: base.x + d.x * u * len + l.x * off * side, y: base.y + d.y * u * len + l.y * off * side };
  };
  const N = 26;
  const us = Array.from({ length: N + 1 }, (_, i) => -0.15 + (1.15 * i) / N);
  return [...us.map((u) => at(u, hw(u))), ...us.slice(0, -1).reverse().map((u) => at(u, -hw(u)))];
}

interface Built {
  /** Contours, unités du modèle. */
  rings: Pt[][];
  /** Boîte de chaque pièce (unités du modèle), pour viser une pièce dans les bulles. */
  parts: Record<string, [number, number, number, number]>;
  /** Bas du buste (y), où la boîte s'arrête. */
  yb: number;
}

const poly = (R: Pt[]): Polygon => [R.map((p) => [p.x, p.y] as [number, number])];
const ringsOf = (g: MultiPolygon): Pt[][] => g.map((pg) => pg[0]!.slice(0, -1).map(([x, y]) => ({ x, y })));
function boxOf(rs: Pt[][]): [number, number, number, number] {
  let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const R of rs)
    for (const p of R) {
      x0 = Math.min(x0, p.x);
      x1 = Math.max(x1, p.x);
      y0 = Math.min(y0, p.y);
      y1 = Math.max(y1, p.y);
    }
  return [x0, y0, x1, y1];
}

const EAR_LEN: Record<Ear, number> = { spear: 1, banana: 1.3, round: 0.5, droop: 0.85 };
const EAR_WID: Record<Ear, number> = { spear: 1, banana: 0.8, round: 1.1, droop: 1 };
const MUZ_LEN: Record<Muzzle, number> = { short: 0.75, long: 1.1, square: 0.95, fine: 1 };
const MUZ_WID: Record<Muzzle, number> = { short: 1.15, long: 0.9, square: 1.1, fine: 0.65 };

/** Le buste, l'oreille levée de `flick` (0 au repos, 1 au plus fort du geste). */
function build(m: Morph, flick: number): Built {
  const hs = 0.75 + 0.55 * m.head;
  const furL = m.fur === 'shorn' ? 0.04 + 0.12 * m.furL : 0.05 + 0.42 * m.furL;
  // le toupet garde sa laine même sur un alpaga tondu
  const topFur: Fur = m.fur === 'shorn' ? 'wool' : m.fur;
  const topL = hs * (0.06 + 0.22 * m.top) * (m.fur === 'shorn' ? 1 : 0.6 + 0.6 * m.furL);
  const neckH = 0.55 + 2.4 * m.neckL;
  const nw = 0.26 + 0.42 * m.neckW;
  const salt = m.seed * 31;
  const pieces: Array<{ id: string; R: Pt[] }> = [];
  const add = (id: string, R: Pt[]) => pieces.push({ id, R });
  const earLen = hs * (0.5 + 1.05 * m.earL) * EAR_LEN[m.ear];
  const earWid = hs * 0.17 * EAR_WID[m.ear];
  const lift = 0.5 * flick;
  let yb: number;

  if (m.view === 'face') {
    const [rx, ry] = [0.78 * hs, 0.7 * hs];
    // crâne : sa laine (les joues) s'efface vers le bas, où le museau le recouvre
    add('head', fluff(ellipse(0, 0, rx, ry), m.fur, furL * 0.7 * m.cheeks, (p) => smooth((0.55 * hs - p.y) / (0.4 * hs)), salt + 1));
    // museau, du front au bout du nez
    const Lm = hs * (0.55 + 0.85 * m.muzL) * MUZ_LEN[m.muzzle];
    const wt = 0.5 * hs;
    const wb = hs * (0.2 + 0.28 * m.muzW) * MUZ_WID[m.muzzle];
    const cd = wb * (m.muzzle === 'square' ? 0.3 : m.muzzle === 'fine' ? 1.1 : m.muzzle === 'long' ? 0.75 : 0.85);
    const y0 = 0.05 * hs;
    const half = (t: number) => wt + (wb - wt) * Math.pow(t, 0.8) + (m.muzzle === 'long' ? 0.07 * hs * Math.exp(-(((t - 0.88) / 0.1) ** 2)) : 0);
    const side: Pt[] = Array.from({ length: 13 }, (_, i) => ({ x: half(i / 12), y: y0 + (Lm * i) / 12 }));
    const cap: Pt[] = Array.from({ length: 17 }, (_, i) => {
      const th = (Math.PI * (i + 1)) / 18;
      const [c, s] = [Math.cos(th), Math.sin(th)];
      if (m.muzzle === 'square') {
        const k = Math.pow(Math.abs(c) ** 4 + Math.abs(s) ** 4, -1 / 4);
        return { x: wb * k * c, y: y0 + Lm + cd * k * s };
      }
      return { x: wb * c, y: y0 + Lm + cd * s };
    });
    add('muzzle', [...side, ...cap, ...side.map((p) => ({ x: -p.x, y: p.y })).reverse()]);
    // oreilles
    const th = 0.5 + 0.45 * m.earS;
    const base = { x: rx * Math.sin(th) * 0.88, y: -ry * Math.cos(th) * 0.88 };
    const ang = 0.12 + 0.75 * m.earS + (m.ear === 'droop' ? 1.35 : 0) + lift;
    add('ears', earShape(m.ear, base, ang, 1, earLen, earWid));
    // toupet
    if (m.top > 0.02) {
      const trx = hs * (0.22 + 0.36 * m.top);
      const try_ = hs * (0.16 + 0.26 * m.top);
      add('top', fluff(ellipse(0, -ry * 0.62 - 0.15 * try_, trx, try_), topFur, topL, () => 1, salt + 2));
    }
    // cou et poitrail
    const yt = 0.25 * hs;
    yb = 0.35 * hs + neckH;
    // de face, le cou est plus étroit que la tête : c'est ce qui la détache
    const fw = 0.16 + 0.3 * m.neckW;
    const sw = fw + 0.12 + 1.0 * m.chest;
    const rd = m.base === 'flat' ? 0 : m.base === 'round' ? 0.55 * sw : 0.75 * sw;
    const ye = yb - rd;
    const xs = (t: number) => fw + (sw - fw) * Math.pow(smooth((t - 0.4) / 0.6), 1.2);
    const right: Pt[] = Array.from({ length: 17 }, (_, i) => ({ x: xs(i / 16), y: yt + ((ye - yt) * i) / 16 }));
    const bottom: Pt[] = [];
    if (m.base === 'flat') bottom.push({ x: sw, y: yb }, { x: -sw, y: yb });
    else
      for (let i = 1; i < 24; i++) {
        const t = i / 24;
        const x = sw * Math.cos(Math.PI * t);
        const k = m.base === 'round' ? Math.sin(Math.PI * t) : 1 - Math.abs(2 * t - 1);
        bottom.push({ x, y: ye + rd * k });
      }
    const neck = [{ x: -fw * 0.9, y: 0 }, { x: fw * 0.9, y: 0 }, ...right, ...bottom, ...right.map((p) => ({ x: -p.x, y: p.y })).reverse()];
    const fade = m.base === 'flat' ? (p: Pt) => smooth((yb - p.y) / 0.14) : () => 1;
    add('neck', fluff(neck, m.fur, furL * 0.75, (p) => (p.y < yt ? 0 : fade(p)), salt + 3));
  } else {
    const [rx, ry] = [0.8 * hs, 0.66 * hs];
    // crâne : laineux à l'arrière, lisse vers la face
    add('head', fluff(ellipse(0, 0, rx, ry), m.fur, furL * 0.7 * m.cheeks, (p) => smooth((0.25 * hs - p.x) / (0.35 * hs)), salt + 1));
    // museau : de la joue au bout du nez, la face descend vers l'avant
    const Lm = hs * (0.4 + 0.65 * m.muzL) * MUZ_LEN[m.muzzle];
    const c0 = { x: 0.3 * hs, y: 0.16 * hs };
    const c1 = { x: c0.x + Lm, y: c0.y + 0.38 * Lm };
    const r0 = 0.48 * hs;
    const r1 = hs * (0.24 + 0.2 * m.muzW) * MUZ_WID[m.muzzle];
    const tip = m.muzzle === 'square' ? squircle(c1.x, c1.y, r1) : ellipse(c1.x, c1.y, r1, r1 * (m.muzzle === 'long' ? 1.1 : 1), 32);
    add('muzzle', hull([...ellipse(c0.x, c0.y, r0, r0, 32), ...tip]));
    // oreilles : l'une derrière l'autre, à l'arrière du crâne
    const ang = -(0.15 + 0.6 * m.earS) - (m.ear === 'droop' ? 1.35 : 0) - lift;
    add('ears', earShape(m.ear, { x: -0.22 * hs, y: -0.5 * hs }, ang, -1, earLen, earWid));
    add('ears2', earShape(m.ear, { x: 0.02 * hs, y: -0.56 * hs }, ang + 0.28, -1, earLen * 0.93, earWid * 0.95));
    // toupet, sur le front et le sommet du crâne
    if (m.top > 0.02) {
      const trx = hs * (0.32 + 0.42 * m.top);
      const try_ = hs * (0.18 + 0.28 * m.top);
      add('top', fluff(ellipse(0.02 * hs, -ry * 0.62 - 0.15 * try_, trx, try_), topFur, topL, () => 1, salt + 2));
    }
    // cou : de la nuque et de la gorge au poitrail, qui avance
    const yt = 0.05 * hs;
    yb = 0.35 * hs + neckH;
    const cx = (t: number) => -0.28 * hs + 0.12 * t;
    const front = (t: number) => cx(t) + nw + (0.1 + 0.95 * m.chest) * Math.pow(smooth((t - 0.4) / 0.6), 1.3);
    const back = (t: number) => cx(t) - nw * 1.05 - 0.35 * m.chest * smooth((t - 0.55) / 0.45);
    const width = front(1) - back(1);
    const rd = m.base === 'flat' ? 0 : m.base === 'round' ? 0.3 * width : 0.42 * width;
    const ye = yb - rd;
    const N = 18;
    const F: Pt[] = Array.from({ length: N + 1 }, (_, i) => ({ x: front(i / N), y: yt + ((ye - yt) * i) / N }));
    const B: Pt[] = Array.from({ length: N + 1 }, (_, i) => ({ x: back(i / N), y: yt - 0.1 * hs + ((ye - yt + 0.1 * hs) * i) / N }));
    const bottom: Pt[] = [];
    if (m.base === 'flat') bottom.push({ x: front(1), y: yb }, { x: back(1), y: yb });
    else
      for (let i = 1; i < 24; i++) {
        const t = i / 24;
        const k = m.base === 'round' ? Math.sin(Math.PI * t) : 1 - Math.abs(2 * t - 1);
        bottom.push({ x: front(1) + (back(1) - front(1)) * t, y: ye + rd * k });
      }
    const neck = [...F, ...bottom, ...B.reverse()];
    const fade = m.base === 'flat' ? (p: Pt) => smooth((yb - p.y) / 0.14) : () => 1;
    add('neck', fluff(neck, m.fur, furL, (p) => (p.y < yt - 0.12 * hs ? 0 : fade(p)), salt + 3));
  }

  let u = polygonClipping.union(poly(pieces[0]!.R), ...pieces.slice(1).map((p) => poly(p.R)));
  if (m.view === 'face') {
    // moitié droite, puis son reflet : un buste symétrique
    const right = polygonClipping.intersection(u, [[[0, -50], [50, -50], [50, 50], [0, 50]]]);
    const left: MultiPolygon = right.map((pg) => pg.map((r) => r.map(([x, y]) => [-x, y] as [number, number]).reverse()));
    u = polygonClipping.union(right, left);
  }
  // le bas droit ne dépasse pas : la boîte s'y arrête
  if (m.base === 'flat') u = polygonClipping.intersection(u, [[[-50, -50], [50, -50], [50, yb], [-50, yb]]]);
  // trous laissés entre deux pièces : comblés (un masque d'un seul tenant)
  const rings = ringsOf(u).filter((R) => Math.abs(signedArea(R)) > 1e-3);
  const parts: Built['parts'] = {};
  for (const p of pieces) {
    const id = p.id === 'ears2' ? 'ears' : p.id;
    const b = boxOf([p.R]);
    const o = parts[id];
    parts[id] = o ? [Math.min(o[0], b[0]), Math.min(o[1], b[1]), Math.max(o[2], b[2]), Math.max(o[3], b[3])] : b;
    if (m.view === 'face') {
      const q = parts[id]!;
      parts[id] = [Math.min(q[0], -q[2]), q[1], Math.max(q[2], -q[0]), q[3]];
    }
  }
  return { rings, parts, yb };
}

/** Cadre du buste : celui du repos et de l'oreille levée réunis, pour que la boîte ne bouge pas pendant le geste. */
const frames = new Map<string, { x0: number; y0: number; w: number; h: number }>();
function frameOf(m: Morph) {
  const key = keyOf(m);
  let f = frames.get(key);
  if (!f) {
    const a = boxOf(built(m, 0).rings);
    const b = boxOf(built(m, 1).rings);
    const pad = 0.03;
    const [x0, y0, x1] = [Math.min(a[0], b[0]) - pad, Math.min(a[1], b[1]) - pad, Math.max(a[2], b[2]) + pad];
    const y1 = m.base === 'flat' ? built(m, 0).yb : Math.max(a[3], b[3]) + pad;
    f = m.view === 'face' ? { x0: -Math.max(-x0, x1), y0, w: 2 * Math.max(-x0, x1), h: y1 - y0 } : { x0, y0, w: x1 - x0, h: y1 - y0 };
    if (frames.size > 300) frames.clear();
    frames.set(key, f);
  }
  return f;
}
const builds = new Map<string, Built>();
function built(m: Morph, flick: number): Built {
  const key = `${keyOf(m)}|${flick}`;
  let b = builds.get(key);
  if (!b) {
    b = build(m, flick);
    if (builds.size > 300) builds.clear();
    builds.set(key, b);
  }
  return b;
}

const FLICK_FRAMES = 16;
/** Le geste des oreilles : elles se couchent puis se relèvent, deux fois. */
const flickOf = (u: number) => {
  const k = Math.round(Math.max(0, Math.min(1, u)) * FLICK_FRAMES) / FLICK_FRAMES;
  return Math.round(Math.pow(Math.sin(2 * Math.PI * k), 2) * 20) / 20;
};

function cut(a: Anim, _phase: number, g: Progress): string {
  const m = morphOf(a);
  const fl = flickOf(g('ears'));
  return cached(`alp|${keyOf(m)}|${fl}`, () => {
    const f = frameOf(m);
    const rings = built(m, fl).rings.map((R) => R.map((p) => ({ x: (p.x - f.x0) / f.w, y: (p.y - f.y0) / f.h })));
    return ringsToPath(rings, 0.0004, 30, false);
  });
}

/** Partie que change un réglage : les bulles des oreilles zooment sur les oreilles, celles du museau sur le museau… */
const FOCUS: Record<string, string> = { ear: 'ears', earL: 'ears', earS: 'ears', muzzle: 'muzzle', muzL: 'muzzle', muzW: 'muzzle', top: 'top', base: 'neck', fur: 'neck' };
function focus(a: Anim, key: string) {
  const id = FOCUS[key];
  if (!id) return undefined;
  const m = morphOf(a);
  const b = built(m, 0);
  const f = frameOf(m);
  let q = b.parts[id];
  if (!q) return undefined;
  // la coupe : le bas du buste ; la toison : un côté du cou
  if (key === 'base') q = [q[0], q[3] - (q[3] - q[1]) * 0.45, q[2], q[3]];
  if (key === 'fur') q = [q[0] + (q[2] - q[0]) * (m.view === 'face' ? 0.5 : 0), q[1] + (q[3] - q[1]) * 0.25, q[2], q[1] + (q[3] - q[1]) * 0.75];
  const pad = 0.12 * Math.max(q[2] - q[0], q[3] - q[1]);
  return { x: (q[0] - pad - f.x0) / f.w, y: (q[1] - pad - f.y0) / f.h, w: (q[2] - q[0] + 2 * pad) / f.w, h: (q[3] - q[1] + 2 * pad) / f.h };
}

const shape = (key: string, name: string, title: string, def: number): Param => ({ key, name, title, type: 'range', min: 0, max: 1, def, reshape: true });

const PRESETS: Preset[] = [
  { id: 'huacaya', name: 'Huacaya', set: { ear: 'spear', muzzle: 'short', fur: 'wool', furL: 0.55, top: 0.7, cheeks: 0.6, head: 0.5, neckL: 0.4, neckW: 0.55, chest: 0.5, earL: 0.4, earS: 0.35, muzL: 0.35, muzW: 0.5 } },
  { id: 'suri', name: 'Suri', set: { ear: 'spear', muzzle: 'short', fur: 'locks', furL: 0.7, top: 0.6, cheeks: 0.35, head: 0.5, neckL: 0.45, neckW: 0.5, chest: 0.45, earL: 0.4, earS: 0.3, muzL: 0.35, muzW: 0.5 } },
  { id: 'shorn', name: 'Alpaga tondu', set: { ear: 'spear', muzzle: 'short', fur: 'shorn', furL: 0.3, top: 0.65, cheeks: 0.2, head: 0.55, neckL: 0.6, neckW: 0.25, chest: 0.3, earL: 0.4, earS: 0.35, muzL: 0.35, muzW: 0.45 } },
  { id: 'cria', name: 'Bébé', set: { ear: 'round', muzzle: 'short', fur: 'curl', furL: 0.45, top: 0.55, cheeks: 0.7, head: 0.9, neckL: 0.15, neckW: 0.55, chest: 0.35, earL: 0.35, earS: 0.4, muzL: 0.15, muzW: 0.45 } },
  { id: 'teddy', name: 'Peluche', set: { ear: 'round', muzzle: 'short', fur: 'curl', furL: 0.85, top: 1, cheeks: 1, head: 0.6, neckL: 0.3, neckW: 0.7, chest: 0.6, earL: 0.45, earS: 0.45, muzL: 0.15, muzW: 0.55 } },
  { id: 'llama', name: 'Lama', set: { ear: 'banana', muzzle: 'long', fur: 'shorn', furL: 0.4, top: 0.1, cheeks: 0, head: 0.45, neckL: 0.65, neckW: 0.45, chest: 0.45, earL: 0.7, earS: 0.25, muzL: 0.65, muzW: 0.5 } },
  { id: 'vicuna', name: 'Vigogne', set: { ear: 'spear', muzzle: 'fine', fur: 'shorn', furL: 0.2, top: 0, cheeks: 0, head: 0.4, neckL: 0.75, neckW: 0.3, chest: 0.35, earL: 0.5, earS: 0.3, muzL: 0.5, muzW: 0.4 } },
];

export const alpaca: Generator = {
  kind: 'alpaca',
  name: 'Buste d’alpaga',
  cycle: 1,
  cycleName: 'Geste',
  cycleWhat: 'Un mouvement d’oreilles',
  presetName: 'Espèce',
  presets: PRESETS,
  params: [
    {
      key: 'view',
      name: 'Vue',
      type: 'choice',
      def: DEF.view,
      reshape: true,
      options: [
        { id: 'face', name: 'De face' },
        { id: 'profile', name: 'De profil' },
      ],
    },
    {
      key: 'ear',
      name: 'Oreilles',
      type: 'choice',
      def: DEF.ear,
      reshape: true,
      options: [
        { id: 'spear', name: 'En lance' },
        { id: 'banana', name: 'En banane' },
        { id: 'round', name: 'Rondes' },
        { id: 'droop', name: 'Tombantes' },
      ],
    },
    {
      key: 'muzzle',
      name: 'Museau',
      type: 'choice',
      def: DEF.muzzle,
      reshape: true,
      options: [
        { id: 'short', name: 'Court' },
        { id: 'long', name: 'Long' },
        { id: 'square', name: 'Carré' },
        { id: 'fine', name: 'Fin' },
      ],
    },
    {
      key: 'fur',
      name: 'Toison',
      type: 'choice',
      def: DEF.fur,
      reshape: true,
      options: [
        { id: 'shorn', name: 'Rase' },
        { id: 'wool', name: 'Laineuse' },
        { id: 'curl', name: 'Bouclée' },
        { id: 'locks', name: 'Mèches' },
      ],
    },
    {
      key: 'base',
      name: 'Coupe',
      type: 'choice',
      def: DEF.base,
      reshape: true,
      options: [
        { id: 'flat', name: 'Droite' },
        { id: 'round', name: 'Arrondie' },
        { id: 'point', name: 'En pointe' },
      ],
    },
    shape('furL', 'Poils', 'Longueur des poils de la toison', DEF.furL),
    shape('top', 'Toupet', 'Volume de la laine sur le sommet de la tête', DEF.top),
    shape('cheeks', 'Joues', 'Laine sur la tête et les joues (0 : tête rasée)', DEF.cheeks),
    shape('head', 'Tête', 'Taille de la tête par rapport au cou', DEF.head),
    shape('neckL', 'Cou', 'Longueur du cou', DEF.neckL),
    shape('neckW', 'Encolure', 'Épaisseur du cou', DEF.neckW),
    shape('chest', 'Poitrail', 'Largeur des épaules et du poitrail', DEF.chest),
    shape('earL', 'Long. oreilles', 'Longueur des oreilles', DEF.earL),
    shape('earS', 'Écart oreilles', 'Les oreilles s’écartent (de face) ou se couchent vers l’arrière (de profil)', DEF.earS),
    shape('muzL', 'Long. museau', 'Longueur du museau', DEF.muzL),
    shape('muzW', 'Larg. museau', 'Largeur du bout du museau', DEF.muzW),
    { key: 'seed', name: 'Tirage', title: 'Autre arrangement des festons et des mèches', type: 'steps', min: 1, max: 9, def: DEF.seed, reshape: true },
  ],
  gestures: () => [{ id: 'ears', name: 'Oreilles', note: 'bouge les oreilles', start: false }],
  cut,
  focus,
  ratio: (a) => {
    const f = frameOf(morphOf(a));
    return f.w / f.h;
  },
  size: 0.6,
};
