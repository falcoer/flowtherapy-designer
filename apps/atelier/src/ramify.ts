import { buffer, drawBlurred, rng, type Target } from './brush';
import { plantPort } from './elements';
import { guideColor, type Guide, type Stroke } from './model';
import { runModule } from '@falcoer/engine-patterns/pattern';
import { polyline } from '@falcoer/shape-kit/scatter';
import { FOAM_MODULES, FOAM_PATTERNS, foamModelOf } from '@falcoer/forms-paysages/wave-foam';

/**
 * Moteur Ramification, autres rendus que les Ramures : l'Électricité (arcs brisés qui fourchent,
 * cœur blanc et halo de la couleur), le Givre (cristaux à bras réguliers, aiguilles à 60°) et
 * l'Écume (l'écume ramifiée de la vague, posée le long du geste).
 * Les réglages sont ceux des Ramures : `branches` = bras ou arcs, `converge` = désordre, `grow` = poussée.
 */
export type Ramify = 'bolt' | 'frost' | 'foam' | 'plant';

type Seg = { x1: number; y1: number; x2: number; y2: number; w: number; f: number };

const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));
/** Teinte poussée vers le blanc (k = 0 : la couleur, 1 : blanc). */
function toWhite(c: string, k: number, a = 1) {
  const n = parseInt(c.slice(1, 7), 16);
  const f = (v: number) => Math.round(v + (255 - v) * k);
  return `rgba(${f((n >> 16) & 255)},${f((n >> 8) & 255)},${f(n & 255)},${a})`;
}

/** Points du geste en pixels, et départs : le point touché puis tous les `gap` le long du geste. */
function gesture(s: Stroke, t: Target, gap: number) {
  const pts = s.pts.map((p) => ({ x: p.x * t.pw, y: p.y * t.ph, p: p.p ?? 0.7 }));
  const seeds: Array<{ x: number; y: number; p: number; a: number }> = [];
  const dir = (i: number) => {
    const a = pts[Math.max(0, i - 2)]!;
    const b = pts[Math.min(pts.length - 1, i + 2)]!;
    return Math.hypot(b.x - a.x, b.y - a.y) > 0.5 ? Math.atan2(b.y - a.y, b.x - a.x) : -Math.PI / 2;
  };
  seeds.push({ ...pts[0]!, a: dir(0) });
  let acc = 0;
  let total = 0;
  for (let i = 1; i < pts.length; i++) {
    const d = Math.hypot(pts[i]!.x - pts[i - 1]!.x, pts[i]!.y - pts[i - 1]!.y);
    acc += d;
    total += d;
    if (acc > gap) {
      seeds.push({ ...pts[i]!, a: dir(i) });
      acc = 0;
    }
  }
  return { pts, seeds, total };
}

/** Le geste rééchantillonné à pas régulier. */
function resample(pts: Array<{ x: number; y: number }>, step: number) {
  const out = [{ x: pts[0]!.x, y: pts[0]!.y }];
  let carry = 0;
  for (let i = 1; i < pts.length; i++) {
    const [a, b] = [pts[i - 1]!, pts[i]!];
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    let d = step - carry;
    while (d <= len) {
      out.push({ x: a.x + ((b.x - a.x) * d) / len, y: a.y + ((b.y - a.y) * d) / len });
      d += step;
    }
    carry = len - (d - step);
  }
  const last = pts[pts.length - 1]!;
  if (Math.hypot(last.x - out[out.length - 1]!.x, last.y - out[out.length - 1]!.y) > step * 0.3) out.push({ x: last.x, y: last.y });
  return out;
}

/** Trace les segments par paquets de même largeur et même couleur (un chemin par paquet). */
function strokeSegs(x: CanvasRenderingContext2D, segs: Seg[], width: (s: Seg) => number, color: (s: Seg) => string) {
  const groups = new Map<string, Seg[]>();
  for (const s of segs) {
    const k = `${color(s)}|${Math.round(width(s) * 4) / 4}`;
    let l = groups.get(k);
    if (!l) groups.set(k, (l = []));
    l.push(s);
  }
  for (const [k, l] of groups) {
    const [c, w] = k.split('|');
    x.strokeStyle = c!;
    x.lineWidth = Math.max(0.3, Number(w));
    x.beginPath();
    for (const s of l) {
      x.moveTo(s.x1, s.y1);
      x.lineTo(s.x2, s.y2);
    }
    x.stroke();
  }
}

/** Couleur du guide quantifiée le long du trait (pour regrouper les segments). */
const q8 = (f: number) => Math.round(clamp(f) * 8) / 8;

/** Couleur CSS (#rrggbb ou rgb()) en composantes, null si illisible. */
function rgbOf(c: string): [number, number, number] | null {
  if (/^#[0-9a-f]{6}/i.test(c)) {
    const n = parseInt(c.slice(1, 7), 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }
  const m = /^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)/i.exec(c);
  return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null;
}
/** Mélange de deux couleurs (k = 0 : a, 1 : b), en #rrggbb. */
export function mixColor(a: string, b: string, k: number) {
  const A = rgbOf(a);
  const B = rgbOf(b);
  if (!A || !B) return k < 0.5 ? a : b;
  const h = (i: number) => Math.round(A[i]! + (B[i]! - A[i]!) * k).toString(16).padStart(2, '0');
  return `#${h(0)}${h(1)}${h(2)}`;
}

/**
 * Teinte d'un trait de ramification à une place du guide (`f`) et un endroit (x, y en pixels). Raccordé à
 * une branche d'une autre couleur, le trait part de la couleur de la branche touchée et la fond vers la
 * sienne sur la distance `reach` autour du raccord ; sinon, c'est simplement la couleur de son guide.
 */
export function inkTint(s: Stroke, guides: Guide[], t: Target, reach: number): (f: number, x: number, y: number) => string {
  const g = guides[s.guide];
  const j = s.join;
  const gj = j && j.g !== undefined && j.g !== s.guide ? guides[j.g] : undefined;
  if (!j || !gj || !s.pts.length) return (f) => guideColor(g, f);
  const from = guideColor(gj, clamp(j.f));
  const x0 = s.pts[0]!.x * t.pw;
  const y0 = s.pts[0]!.y * t.ph;
  return (f, x, y) => {
    const u = clamp(Math.hypot(x - x0, y - y0) / Math.max(1, reach));
    // fondu doux (smoothstep), quantifié pour regrouper les segments
    const k = q8(u * u * (3 - 2 * u));
    return k >= 1 ? guideColor(g, f) : mixColor(from, guideColor(g, f), k);
  };
}
/** Portée du fondu de couleur autour d'un raccord, selon le rendu (pixels). */
export function blendReach(s: Stroke, t: Target) {
  // au moins la portée des branches ; un long tracé se fond sur la moitié de son étendue
  let far = 0;
  const p0 = s.pts[0];
  if (p0) for (const p of s.pts) far = Math.max(far, Math.hypot((p.x - p0.x) * t.pw, (p.y - p0.y) * t.ph));
  return Math.max(s.size * t.pxPerMin * 4 * 1.6, far * 0.5);
}
/** Milieu d'un segment. */
const mx = (q: Seg) => (q.x1 + q.x2) / 2;
const my = (q: Seg) => (q.y1 + q.y2) / 2;

export function ramifyInk(dst: CanvasRenderingContext2D, s: Stroke, guides: Guide[], t: Target) {
  if (s.ramify === 'frost') return frost(dst, s, guides, t);
  if (s.ramify === 'foam') return foam(dst, s, guides, t);
  if (s.ramify === 'plant') return plant(dst, s, guides, t);
  return bolt(dst, s, guides, t);
}

/**
 * Écume : le geste devient l'artère de l'écume (celle de la vague Kanagawa, stickers/wave-foam.ts) ;
 * des langues en partent vers le haut du geste, ploient vers l'avant (le sens du tracé) et rebiquent,
 * avec leurs petites langues (Ramification) et leurs grappes et trous (Irrégularité). Trois teintes
 * tirées de la couleur : le corps (début du dégradé), le dessous des langues (milieu) et un liseré
 * (fin). Avec une couleur pleine, le dessous est la couleur assombrie et le liseré plus sombre encore.
 * Un tracé de droite à gauche est lu à l'envers : l'écume monte toujours au-dessus du trait.
 */
function foam(dst: CanvasRenderingContext2D, s: Stroke, guides: Guide[], t: Target) {
  const g = guides[s.guide];
  const F = Math.max(2, s.size * t.pxPerMin * 2.2);
  let pts = s.pts.map((p) => ({ x: p.x * t.pw, y: p.y * t.ph }));
  // un simple toucher : une courte crête horizontale
  if (pts.length < 2 || Math.hypot(pts[pts.length - 1]!.x - pts[0]!.x, pts[pts.length - 1]!.y - pts[0]!.y) < F * 0.5) {
    const c = pts[0] ?? { x: 0, y: 0 };
    pts = [
      { x: c.x - F * 1.5, y: c.y },
      { x: c.x + F * 1.5, y: c.y },
    ];
  }
  if (pts[pts.length - 1]!.x < pts[0]!.x) pts.reverse();
  const guide = polyline(resample(pts, Math.max(1, F * 0.15)));
  const L = guide.length;
  const [mod] = foamModelOf(s.focus ?? 0);
  // F de la vague = 0.135 × (0.35 + h) quand foamS = 0.5
  const d = runModule(FOAM_MODULES[mod]!, guide, {
    frame: (f) => ({ px: f.p.x, py: f.p.y, dx: f.t.x, dy: f.t.y, nx: f.n.x, ny: f.n.y, w: clamp(0.6 + 0.5 * (f.s / Math.max(1e-6, L))), room: F }),
    inputs: { foamS: 0.5, volT: 2, volN: 0.5, h: F / 0.135 - 0.35, ram: clamp(s.branches ?? 0.5), irr: clamp(s.converge ?? 0.6), roll: 1 },
    seed: s.seed,
    registry: FOAM_PATTERNS,
  });
  if (!d.pieces.length) return;
  const path = (rings: Array<Array<{ x: number; y: number }>>) => {
    const p = new Path2D();
    for (const R of rings) {
      R.forEach((q, i) => (i ? p.lineTo(q.x, q.y) : p.moveTo(q.x, q.y)));
      p.closePath();
    }
    return p;
  };
  const body = path(d.pieces);
  const solid = !g || g.type !== 'gradient';
  const c0 = guideColor(g, 0);
  const mid = solid ? darken(c0, 0.3) : guideColor(g, 0.5);
  const edge = solid ? darken(c0, 0.65) : guideColor(g, 1);
  const { c: buf, ctx: bx } = buffer('a', t.pw, t.ph);
  bx.lineJoin = 'round';
  // le liseré : le contour élargi, recouvert ensuite par le corps
  bx.strokeStyle = edge;
  bx.lineWidth = Math.max(1, F * 0.07);
  bx.stroke(body);
  bx.fillStyle = c0;
  bx.fill(body);
  if (d.shades.length) {
    bx.save();
    bx.clip(body);
    bx.fillStyle = mid;
    bx.fill(path(d.shades));
    bx.restore();
  }
  if (d.holes.length) {
    bx.globalCompositeOperation = 'destination-out';
    bx.fill(path(d.holes));
    bx.globalCompositeOperation = 'source-over';
  }
  dst.save();
  dst.globalAlpha = s.opacity;
  dst.drawImage(buf, 0, 0);
  dst.restore();
}

/** Couleur #rrggbb assombrie (k = 0 : la couleur, 1 : noir). */
function darken(c: string, k: number) {
  if (!/^#[0-9a-f]{6}/i.test(c)) return c;
  const n = parseInt(c.slice(1, 7), 16);
  const f = (v: number) => Math.round(v * (1 - k));
  return `rgb(${f((n >> 16) & 255)},${f((n >> 8) & 255)},${f(n & 255)})`;
}

/**
 * Électricité : touché, des arcs partent du point ; tracé, le geste devient un éclair brisé d'où
 * partent des fourches. Le resserrage (`focus`) dit où vont les arcs : 0 = dans toutes les
 * directions (boule de plasma), 1 = la foudre tombe du point touché et les fourches suivent le geste.
 * Chaque arc garde son cap mais
 * zigzague (plus fort avec le désordre), se divise, s'amincit. Rendu : halo flou de la couleur,
 * corps coloré, cœur presque blanc.
 */
function boltGeo(s: Stroke, t: Target) {
  const r = rng(s.seed);
  const grow = Math.max(0.05, Math.min(1, s.grow ?? 1));
  const R = s.size * t.pxPerMin * 4;
  const w0 = Math.max(0.8, s.size * t.pxPerMin * 0.12);
  const nb = Math.max(1, Math.round(s.branches ?? 5));
  const chaos = clamp(s.converge ?? 0.3);
  const foc = clamp(s.focus ?? 0);
  const { pts, seeds, total } = gesture(s, t, R * 0.45);
  // raccordé à une ramification déjà posée : le départ prend l'épaisseur et la teinte de la branche touchée
  const jw = s.join ? Math.max(0.5, s.join.w * t.pxPerMin) : 0;
  const jf = s.join ? clamp(s.join.f) : 0;
  const segs: Seg[] = [];
  const seg = () => R * (0.035 + 0.045 * r());
  const zig = 0.5 + 1.1 * chaos;
  const arc = (x: number, y: number, a: number, len: number, w: number, depth: number, f0: number) => {
    let d = 0;
    let head = a;
    while (d < len && segs.length < 12000) {
      // resserré, l'arc serpente davantage mais revient vers son cap : il ne s'enroule pas
      head += (r() - 0.5) * (0.18 + 0.45 * foc);
      head += Math.atan2(Math.sin(a - head), Math.cos(a - head)) * 0.18 * foc;
      const l = Math.min(seg(), len - d);
      const aa = head + (r() - 0.5) * zig;
      const nx = x + Math.cos(aa) * l;
      const ny = y + Math.sin(aa) * l;
      const k = d / len;
      segs.push({ x1: x, y1: y, x2: nx, y2: ny, w: w * (1 - 0.6 * k), f: f0 + (1 - f0) * k });
      x = nx;
      y = ny;
      d += l;
      if (depth < 3 && r() < 0.06 + 0.08 * chaos) {
        const side = r() < 0.5 ? -1 : 1;
        arc(x, y, head + side * (0.3 + 0.6 * r()) * (1 - 0.5 * foc), (len - d) * (0.35 + 0.35 * r()), w * (1 - 0.6 * k) * 0.55, depth + 1, f0 + (1 - f0) * k);
      }
    }
  };
  if (pts.length > 2 && total > R * 0.25) {
    // tronc : le geste, brisé tout du long ; l'écart au geste erre puis revient (marche au hasard rappelée)
    const path = resample(pts, R * 0.05);
    let off = 0;
    for (let i = 1; i < path.length; i++) {
      const [a, b] = [path[i - 1]!, path[i]!];
      const nx0 = -(b.y - a.y) / (Math.hypot(b.x - a.x, b.y - a.y) || 1);
      const ny0 = (b.x - a.x) / (Math.hypot(b.x - a.x, b.y - a.y) || 1);
      const prev = off;
      off = i === path.length - 1 ? 0 : off * 0.8 + (r() - 0.5) * R * 0.09 * zig;
      const u = i / (path.length - 1);
      // raccordé : le tronc part de l'épaisseur et de la teinte de la branche touchée, puis retrouve les siennes
      const own = w0 * (1.25 - 0.45 * u);
      const k = Math.min(1, u * 4);
      const w = jw ? Math.min(own, jw) * (1 - k) + own * k : own;
      segs.push({ x1: a.x + nx0 * prev, y1: a.y + ny0 * prev, x2: b.x + nx0 * off, y2: b.y + ny0 * off, w, f: jw ? jf * (1 - k) + u * 0.5 * k : u * 0.5 });
    }
    // fourches le long du tronc, penchées vers l'avant
    for (const sd of seeds.slice(1)) {
      for (let k = 0; k < Math.max(1, nb - 1); k++) {
        const side = r() < 0.5 ? -1 : 1;
        arc(sd.x, sd.y, sd.a + side * (0.35 + 0.8 * r()) * (1 - 0.6 * foc), R * (0.3 + 0.45 * r()) * grow * (1 + 0.5 * chaos), w0 * (0.6 + 0.4 * sd.p), 1, 0.3);
      }
    }
  } else {
    // touché : les arcs s'ouvrent en éventail autour du bas, du cercle entier (plasma) à la chute droite (foudre)
    const sd = seeds[0]!;
    const spread = Math.PI * 2 * (1 - foc) ** 1.5;
    const a0 = foc < 0.05 ? r() * Math.PI * 2 : Math.PI / 2;
    for (let k = 0; k < nb; k++) {
      // les traits d'avant le resserrage (sans `focus`) gardent leurs angles d'origine
      const a = s.focus === undefined ? a0 + (k / nb) * Math.PI * 2 + (r() - 0.5) * 0.9 : a0 + ((k + 0.5) / nb - 0.5) * spread + (r() - 0.5) * (0.9 * (1 - foc) + 0.35);
      const w = w0 * (0.8 + 0.5 * sd.p);
      arc(sd.x, sd.y, a, R * (0.55 + 0.45 * r()) * (1 + 0.8 * foc) * grow * (1 + 0.5 * chaos), jw ? Math.min(w, jw) : w, 0, jf);
    }
  }
  return { segs, w0 };
}

function bolt(dst: CanvasRenderingContext2D, s: Stroke, guides: Guide[], t: Target) {
  const { segs, w0 } = boltGeo(s, t);
  const tint = inkTint(s, guides, t, blendReach(s, t));
  const col = (q: Seg) => tint(q8(q.f), mx(q), my(q));
  if (!segs.length) return;
  const { c: buf, ctx: bx } = buffer('a', t.pw, t.ph);
  const { c: glow, ctx: gx } = buffer('b', t.pw, t.ph);
  for (const x of [bx, gx]) {
    x.lineCap = 'round';
    x.lineJoin = 'round';
  }
  // halo : la couleur, large et floue, s'additionne
  strokeSegs(gx, segs, (q) => q.w * 5, col);
  bx.globalAlpha = 0.55;
  drawBlurred(bx, glow, Math.max(2, w0 * 5));
  bx.globalAlpha = 1;
  // corps coloré puis cœur blanc
  strokeSegs(bx, segs, (q) => q.w * 1.7, (q) => toWhite(col(q), 0.25));
  strokeSegs(bx, segs, (q) => q.w * 0.55, () => 'rgba(255,255,255,0.95)');
  dst.save();
  dst.globalAlpha = s.opacity;
  dst.drawImage(buf, 0, 0);
  dst.restore();
}

/**
 * Givre : des cristaux poussent du point touché et le long du geste. Chaque cristal a des bras
 * réguliers ; sur chaque bras, des aiguilles partent par paires à 60°, de plus en plus courtes vers
 * la pointe, et portent à leur tour des aiguilles plus fines. Le désordre casse la symétrie
 * (angles, longueurs, aiguilles manquantes). Un seul bras suit le sens du geste (fougère).
 */
function frostGeo(s: Stroke, t: Target) {
  const r = rng(s.seed);
  const grow = Math.max(0.05, Math.min(1, s.grow ?? 1));
  const R = s.size * t.pxPerMin * 3;
  const w0 = Math.max(0.6, s.size * t.pxPerMin * 0.07);
  const nb = Math.max(1, Math.round(s.branches ?? 6));
  const chaos = clamp(s.converge ?? 0.1);
  const { pts, seeds: all, total } = gesture(s, t, R * 1.1);
  const traced = pts.length > 2 && total > R * 0.3;
  const jf = s.join ? clamp(s.join.f) : 0;
  const segs: Seg[] = [];
  const tips: Array<[number, number, number]> = [];
  const maxDepth = nb > 8 ? 1 : 2;
  const cap = 20000;
  const needle = (x: number, y: number, a: number, len: number, w: number, depth: number, f0: number, spine?: Array<{ x: number; y: number }>) => {
    // l'aiguille file presque droit : quelques segments, à peine déviés par le désordre ; la tige d'une fronde suit le geste
    const pts: Array<[number, number]> = [[x, y]];
    const dirs: number[] = [];
    if (spine) {
      for (let k = 1; k < spine.length; k++) {
        pts.push([spine[k]!.x, spine[k]!.y]);
        dirs.push(Math.atan2(spine[k]!.y - spine[k - 1]!.y, spine[k]!.x - spine[k - 1]!.x));
      }
    } else {
      const n0 = Math.max(2, Math.round(len / Math.max(2, R * 0.04)));
      let aa = a;
      for (let k = 1; k <= n0; k++) {
        aa += (r() - 0.5) * 0.12 * chaos;
        const [px, py] = pts[k - 1]!;
        pts.push([px + (Math.cos(aa) * len) / n0, py + (Math.sin(aa) * len) / n0]);
        dirs.push(aa);
      }
    }
    const n = pts.length - 1;
    if (n < 1) return;
    for (let k = 1; k <= n; k++) {
      const u = k / n;
      segs.push({ x1: pts[k - 1]![0], y1: pts[k - 1]![1], x2: pts[k]![0], y2: pts[k]![1], w: w * (1 - 0.7 * u), f: f0 + (1 - f0) * u });
    }
    const end = pts[n]!;
    if (depth === 0 || r() < 0.15) tips.push([end[0], end[1], w]);
    if (depth >= maxDepth || len < R * 0.05) return;
    // aiguilles filles par paires, plus longues près de la base ; une tige porte des aiguilles de longueur égale
    const gap = spine ? R * 0.09 : len * (depth === 0 ? 0.15 + 0.05 * r() : 0.2 + 0.08 * r());
    for (let d = gap * (0.6 + 0.6 * r()); d < len * 0.92 && segs.length < cap; d += gap * (0.8 + 0.5 * r() * (1 + chaos))) {
      const u = d / len;
      const i = Math.min(n, Math.max(1, Math.round(u * n)));
      const [px, py] = pts[i]!;
      const rest = spine ? R * 0.42 * grow * (1 - 0.5 * u) : (len - d) * (depth === 0 ? 0.48 : 0.4);
      for (const side of [-1, 1]) {
        if (r() < chaos * 0.45) continue;
        const ang = dirs[i - 1]! + side * (Math.PI / 3) * (1 + (r() - 0.5) * 0.5 * chaos);
        needle(px, py, ang, rest * (1 + (r() - 0.5) * chaos), w * 0.6, depth + 1, f0 + (1 - f0) * u);
      }
    }
  };
  // tracé : le geste devient une tige de fronde ; avec plusieurs bras, des étoiles s'y accrochent
  // raccordé à une ramification déjà posée : la tige part de la teinte de l'aiguille touchée
  if (traced) needle(pts[0]!.x, pts[0]!.y, 0, total, w0 * 1.2, 0, jf, resample(pts, Math.max(2, R * 0.04)));
  const seeds = traced ? (nb > 1 ? all.slice(1) : []) : all.slice(0, 1);
  for (const sd of seeds) {
    if (segs.length >= cap) break;
    // un bras seul suit le geste ; sinon les bras se répartissent en étoile
    const a0 = nb === 1 ? sd.a : r() * Math.PI * 2;
    const L = R * (0.6 + 0.3 * r()) * grow * (0.6 + 0.4 * sd.p) * (traced ? 0.65 : nb === 1 ? 1.5 : 1);
    for (let k = 0; k < nb; k++) {
      const a = a0 + (k / nb) * Math.PI * 2 + (r() - 0.5) * 0.6 * chaos;
      needle(sd.x, sd.y, a, L * (1 + (r() - 0.5) * 0.7 * chaos), w0 * (0.8 + 0.4 * sd.p), 0, sd === all[0] ? jf : 0);
    }
  }
  return { segs, tips, r, w0 };
}

function frost(dst: CanvasRenderingContext2D, s: Stroke, guides: Guide[], t: Target) {
  const { segs, tips, r, w0 } = frostGeo(s, t);
  const tint = inkTint(s, guides, t, blendReach(s, t));
  const col = (q: Seg) => tint(q8(q.f), mx(q), my(q));
  if (!segs.length) return;
  const { c: buf, ctx: bx } = buffer('a', t.pw, t.ph);
  const { c: glow, ctx: gx } = buffer('b', t.pw, t.ph);
  for (const x of [bx, gx]) {
    x.lineCap = 'round';
    x.lineJoin = 'round';
  }
  // lueur froide autour des cristaux, puis les aiguilles, éclaircies vers la pointe
  strokeSegs(gx, segs, (q) => q.w * 3, (q) => toWhite(col(q), 0.3));
  bx.globalAlpha = 0.35;
  drawBlurred(bx, glow, Math.max(1.5, w0 * 3));
  bx.globalAlpha = 1;
  strokeSegs(bx, segs, (q) => q.w, (q) => toWhite(col(q), 0.05 + 0.35 * q8(q.f), 0.95));
  // éclats : petites croix de lumière au bout de quelques aiguilles
  bx.strokeStyle = 'rgba(255,255,255,0.9)';
  for (const [x, y, w] of tips) {
    if (r() > 0.3) continue;
    const l = Math.max(1.5, w * (1.5 + 2 * r()));
    bx.lineWidth = Math.max(0.4, w * 0.35);
    bx.beginPath();
    bx.moveTo(x - l, y);
    bx.lineTo(x + l, y);
    bx.moveTo(x, y - l);
    bx.lineTo(x, y + l);
    bx.stroke();
  }
  dst.save();
  dst.globalAlpha = s.opacity;
  dst.drawImage(buf, 0, 0);
  dst.restore();
}


type Leaf = { x: number; y: number; a: number; l: number; w: number; f: number; k: number };

/**
 * Plantes : le point touché est le pied, la plante pousse vers le haut ; tracé, le geste devient la
 * tige ou le tronc. Trois ports (`focus`) : buisson (beaucoup de tiges courtes qui s'ouvrent en
 * boule, petites feuilles rondes), plante verte (quelques tiges souples qui s'arquent, grandes
 * feuilles allongées), arbre (un tronc, une couronne de branches, feuillage en touffes).
 * Ramification (`branches`) = nombre de départs, Chaos (`converge`) = désordre, Feuillage (`density`).
 * Le bois prend le début du guide (assombri avec une couleur pleine), les feuilles la suite.
 */
function plantGeo(s: Stroke, t: Target) {
  const r = rng(s.seed);
  const grow = Math.max(0.05, Math.min(1, s.grow ?? 1));
  const R = s.size * t.pxPerMin * 4;
  const w0 = Math.max(0.8, s.size * t.pxPerMin * 0.12);
  const nb = Math.max(1, Math.round(s.branches ?? 5));
  const chaos = clamp(s.converge ?? 0.35);
  const leafy = clamp(s.density ?? 0.6);
  const port = plantPort(clamp(s.focus ?? 1));
  const jw = s.join ? Math.max(0.5, s.join.w * t.pxPerMin) : 0;
  const jf = s.join ? clamp(s.join.f) : 0;
  const segs: Seg[] = [];
  const leaves: Leaf[] = [];
  const cap = 9000;
  const UP = -Math.PI / 2;
  // réglages du port : profondeur, tropisme (attirance vers le haut), angle et longueur des branches filles, feuilles
  const P =
    port === 'arbre'
      ? { depth: 4, trop: 0.06, open: 0.6, kid: 0.74, from: 0.42, leafL: R * 0.085, leafW: 0.55, along: 0.8 }
      : port === 'buisson'
        ? { depth: 3, trop: 0.04, open: 0.6, kid: 0.62, from: 0.2, leafL: R * 0.06, leafW: 0.7, along: 0.6 }
        : { depth: 1, trop: -0.012, open: 0.5, kid: 0.5, from: 0.45, leafL: R * 0.22, leafW: 0.32, along: 1 };
  const leaf = (x: number, y: number, a: number, f: number, scale = 1) => {
    leaves.push({ x, y, a, l: P.leafL * scale * (0.7 + 0.6 * r()) * (0.5 + 0.5 * grow), w: P.leafW * (0.8 + 0.4 * r()), f, k: r() });
  };
  const branch = (x: number, y: number, a: number, len: number, w: number, depth: number, f0: number) => {
    const n = Math.max(3, Math.round(len / Math.max(2, R * 0.05)));
    const step = len / n;
    let head = a;
    let turn = 0;
    const kids = depth >= P.depth ? 0 : port === 'arbre' ? (depth === 0 ? 3 + Math.round(nb / 3) : 2 + (r() < nb / 16 ? 1 : 0)) : Math.max(1, Math.round(1 + nb / 4));
    const marks = Array.from({ length: kids }, (_, i) => P.from + (1 - P.from) * ((i + 0.3 + 0.5 * r()) / (kids + 0.4)));
    for (let k = 1; k <= n && segs.length < cap; k++) {
      // la tige hésite (chaos), est tirée vers le haut (arbre, buisson) ou ploie sous son poids (plante verte)
      // un tronc d'arbre reste plus droit que ses branches
      turn = turn * 0.7 + (r() - 0.5) * (0.06 + 0.3 * chaos) * (port === 'arbre' && depth === 0 ? 0.4 : 1);
      head += turn + Math.atan2(Math.sin(UP - head), Math.cos(UP - head)) * P.trop * (depth ? 1 : 1.6);
      const nx = x + Math.cos(head) * step;
      const ny = y + Math.sin(head) * step;
      const u = k / n;
      const f = f0 + (0.5 - f0 * 0.5) * u * 0.5;
      segs.push({ x1: x, y1: y, x2: nx, y2: ny, w: Math.max(0.55, w * (1 - 0.65 * u)), f });
      x = nx;
      y = ny;
      // branches filles aux repères, d'un côté puis de l'autre
      while (marks.length && u >= marks[0]!) {
        marks.shift();
        const side = (marks.length + depth) % 2 ? 1 : -1;
        const ang = head + side * P.open * (0.7 + 0.6 * r()) * (1 + 0.5 * chaos * (r() - 0.5));
        branch(x, y, ang, len * (1 - u * 0.55) * P.kid * (0.75 + 0.5 * r()), w * (1 - 0.65 * u) * 0.72, depth + 1, f);
      }
      // feuilles le long des tiges fines (et de toute la tige d'une plante verte)
      if (depth >= P.depth - (port === 'arbre' ? 2 : 1) && u > 0.25 && r() < leafy * P.along * 0.55) leaf(x, y, head + (r() < 0.5 ? -1 : 1) * (0.5 + 0.5 * r()), 0.55 + 0.45 * u);
    }
    // bouquet au bout
    const tip = leafy <= 0 ? 0 : Math.round(1 + leafy * (port === 'plante verte' ? 1 : port === 'arbre' ? 6 : 4));
    for (let i = 0; i < tip; i++) leaf(x, y, head + (r() - 0.5) * (port === 'plante verte' ? 0.3 : 2.4), 0.8 + 0.2 * r(), port === 'plante verte' ? 1.15 : 1);
  };
  const pts = s.pts.map((p) => ({ x: p.x * t.pw, y: p.y * t.ph }));
  let total = 0;
  for (let i = 1; i < pts.length; i++) total += Math.hypot(pts[i]!.x - pts[i - 1]!.x, pts[i]!.y - pts[i - 1]!.y);
  const len0 = R * grow * (port === 'arbre' ? 2 : port === 'buisson' ? 1.15 : 1.6) * (0.9 + 0.2 * r());
  const wTrunk = jw ? Math.min(w0 * 3, jw) : w0 * (port === 'arbre' ? 3.2 : port === 'buisson' ? 1.6 : 1.4);
  if (pts.length > 2 && total > R * 0.3) {
    // tracé : le geste est la tige ou le tronc ; les branches partent le long, de part et d'autre
    const path = resample(pts, Math.max(2, R * 0.05));
    const m = path.length - 1;
    const kids = Math.max(1, Math.round((total / R) * (1 + nb / 3) * (port === 'plante verte' ? 0.8 : 1)));
    const at = new Set(Array.from({ length: kids }, (_, i) => Math.round(m * (P.from * 0.6 + (1 - P.from * 0.6) * ((i + 0.5) / kids)))));
    let side = 1;
    for (let i = 1; i <= m && segs.length < cap; i++) {
      const [a, b] = [path[i - 1]!, path[i]!];
      const u = i / m;
      const w = wTrunk * (1 - 0.6 * u);
      segs.push({ x1: a.x, y1: a.y, x2: b.x, y2: b.y, w, f: jf * (1 - u) });
      if (at.has(i)) {
        const dir = Math.atan2(b.y - a.y, b.x - a.x);
        side = -side;
        const sub = R * grow * (port === 'arbre' ? 1.2 : port === 'buisson' ? 0.7 : 1) * (1 - 0.5 * u) * (0.7 + 0.6 * r());
        branch(b.x, b.y, dir + side * P.open * (0.8 + 0.5 * r()), sub, w * 0.7, port === 'arbre' ? 1 : Math.max(0, P.depth - 2), 0.15);
      }
      if (port !== 'arbre' && u > 0.2 && r() < leafy * 0.25) leaf(b.x, b.y, Math.atan2(b.y - a.y, b.x - a.x) + (r() < 0.5 ? -1 : 1) * 0.7, 0.6 + 0.4 * u);
    }
    const end = path[m]!;
    const da = Math.atan2(end.y - path[Math.max(0, m - 2)]!.y, end.x - path[Math.max(0, m - 2)]!.x);
    if (port === 'arbre') branch(end.x, end.y, da, R * grow * 0.9, wTrunk * 0.4, 1, 0.2);
    else if (leafy > 0) for (let i = 0; i < 2 + leafy * 3; i++) leaf(end.x, end.y, da + (r() - 0.5) * 1.6, 0.9);
  } else {
    // touché : la plante pousse du pied vers le haut
    const p0 = pts[0]!;
    // un toucher pousse vers le haut ; raccordé, un court geste (pas le point ajouté au lever) donne la direction
    const q = pts[pts.length - 1]!;
    const base = s.join && Math.hypot(q.x - p0.x, q.y - p0.y) > R * 0.1 ? Math.atan2(q.y - p0.y, q.x - p0.x) : UP;
    if (port === 'arbre') branch(p0.x, p0.y, base + (r() - 0.5) * 0.12 * (1 + chaos), len0, wTrunk, 0, jf);
    else {
      const stems = port === 'buisson' ? 3 + Math.round(nb * 0.6) : 2 + Math.round(nb * 0.35);
      const fan = port === 'buisson' ? 1.5 : 1.1;
      for (let i = 0; i < stems && segs.length < cap; i++) {
        const u = stems > 1 ? i / (stems - 1) - 0.5 : 0;
        const a = base + u * fan * (1 + 0.3 * chaos) + (r() - 0.5) * 0.3;
        branch(p0.x + (r() - 0.5) * R * 0.08, p0.y, a, len0 * (1 - 0.45 * Math.abs(u) * 2) * (0.75 + 0.5 * r()), wTrunk * (0.8 + 0.4 * r()), port === 'buisson' ? 1 : 0, jf);
      }
    }
  }
  return { segs, leaves, w0 };
}

function plant(dst: CanvasRenderingContext2D, s: Stroke, guides: Guide[], t: Target) {
  const g = guides[s.guide];
  const { segs, leaves } = plantGeo(s, t);
  if (!segs.length) return;
  const solid = !g || g.type !== 'gradient';
  const tint = inkTint(s, guides, t, blendReach(s, t));
  // bois : début du guide (assombri pour une couleur pleine) ; feuilles : la suite du guide
  const wood = (q: Seg) => (solid ? darken(tint(0, mx(q), my(q)), 0.45 - 0.1 * q8(q.f)) : tint(q8(q.f * 0.2), mx(q), my(q)));
  const { c: buf, ctx: bx } = buffer('a', t.pw, t.ph);
  bx.lineCap = 'round';
  bx.lineJoin = 'round';
  strokeSegs(bx, segs, (q) => q.w, wood);
  // feuilles de la plus sombre à la plus claire : le feuillage prend du volume
  leaves.sort((a, b) => a.k - b.k);
  for (const L of leaves) {
    const base = solid ? tint(0, L.x, L.y) : tint(0.4 + 0.6 * L.f, L.x, L.y);
    bx.fillStyle = L.k < 0.5 ? darken(base, 0.35 * (0.5 - L.k)) : mixColor(base, '#ffffff', 0.25 * (L.k - 0.5));
    const cx = L.x + (Math.cos(L.a) * L.l) / 2;
    const cy = L.y + (Math.sin(L.a) * L.l) / 2;
    bx.beginPath();
    bx.ellipse(cx, cy, L.l / 2, Math.max(0.6, (L.l / 2) * L.w), L.a, 0, Math.PI * 2);
    bx.fill();
  }
  dst.save();
  dst.globalAlpha = s.opacity;
  dst.drawImage(buf, 0, 0);
  dst.restore();
}

/**
 * Point d'une ramification déjà posée le plus proche de (x, y) (pixels de la cible), à moins de
 * `maxD` : un nouveau trait qui part de là s'y raccorde (prolonge l'éclair, le givre, la ramure)
 * au lieu de poser une seconde structure par-dessus. Seuls les traits du même rendu comptent.
 * Rend le point, l'épaisseur de la branche touchée (en unités du petit côté), sa teinte et son guide.
 */
export function ramifyHit(strokes: readonly Stroke[], like: Stroke, t: Target, x: number, y: number, maxD: number): { x: number; y: number; w: number; f: number; g: number } | null {
  if (like.brush !== 'branch' || like.ramify === 'foam') return null;
  let best: { x: number; y: number; w: number; f: number; g: number } | null = null;
  let bd = maxD * maxD;
  let gi = 0;
  let src: { x: number; y: number; r: number; f: number; g: number } | null = null;
  const test = (sg: Seg) => {
    const dx = sg.x2 - sg.x1;
    const dy = sg.y2 - sg.y1;
    const L2 = dx * dx + dy * dy;
    const u = L2 > 1e-9 ? clamp(((x - sg.x1) * dx + (y - sg.y1) * dy) / L2) : 0;
    const px = sg.x1 + dx * u;
    const py = sg.y1 + dy * u;
    const d = (px - x) ** 2 + (py - y) ** 2;
    if (d < bd) {
      bd = d;
      best = { x: px, y: py, w: sg.w / t.pxPerMin, f: sg.f, g: gi };
      // touché près du départ d'un trait raccordé d'une autre couleur : c'est encore la couleur d'origine
      // qui domine là (avec une petite tolérance), le nouveau trait la reprend
      if (src && Math.hypot(px - src.x, py - src.y) < src.r) best = { ...best, f: src.f, g: src.g };
    }
  };
  for (const s of strokes) {
    if (s.brush !== 'branch' || (s.ramify ?? null) !== (like.ramify ?? null) || !s.pts.length) continue;
    gi = s.guide;
    const j = s.join;
    src = j && j.g !== undefined && j.g !== s.guide ? { x: s.pts[0]!.x * t.pw, y: s.pts[0]!.y * t.ph, r: blendReach(s, t) * 0.6, f: j.f, g: j.g } : null;
    if (s.ramify === 'bolt') boltGeo(s, t).segs.forEach(test);
    else if (s.ramify === 'frost') frostGeo(s, t).segs.forEach(test);
    else if (s.ramify === 'plant') plantGeo(s, t).segs.forEach(test);
    else {
      // Ramures : leur tronc (le geste) et leurs points de départ
      const w = Math.max(0.8, s.size * t.pxPerMin * 0.2) * 1.3;
      const P = s.pts.map((p) => ({ x: p.x * t.pw, y: p.y * t.ph }));
      if (P.length === 1) test({ x1: P[0]!.x, y1: P[0]!.y, x2: P[0]!.x, y2: P[0]!.y, w, f: 0 });
      for (let i = 1; i < P.length; i++) test({ x1: P[i - 1]!.x, y1: P[i - 1]!.y, x2: P[i]!.x, y2: P[i]!.y, w, f: 0 });
    }
  }
  return best;
}
