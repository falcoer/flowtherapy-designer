/**
 * Couper › Consumer : on retire le fond d'une image en le consumant, comme le Feu
 * ou la Brûlure consument le papier, mais la flamme lit l'image.
 *
 * Chaque pression allume un foyer sous la pointe ; tant qu'elle appuie, le front
 * avance (la durée de la pression dose ce qui part). Il avance vite sur les zones
 * unies proches de ce qu'on consume, ralentit sur les bords (forts gradients) et
 * sur ce qui contraste avec la couleur prise sous la pointe, et ne passe jamais
 * dans les zones protégées : tracées à la main, ou l'objet reconnu touché.
 *
 * La propagation est un plus court chemin (Dijkstra) sur la grille de l'image :
 * le coût d'un pas est le temps qu'il faut pour brûler ce pixel. Le budget du
 * foyer croît avec la durée de la pression ; tout pixel dont le chemin le moins
 * cher reste sous le budget est consumé. Le tas reste ouvert entre deux images,
 * si bien que le front avance au fil de la pression, sans rien recalculer.
 */

/** Côté le plus long de la grille d'analyse, en pixels. */
export const CONSUME_SIZE = 512;

export interface ConsumeField {
  w: number;
  h: number;
  /** Couleur (luminance, rouge-vert, jaune-bleu), 0..1, trois valeurs par pixel. */
  col: Float32Array;
  /** 1 : dans la découpe de la couche (le reste n'existe pas pour la flamme). */
  inside: Uint8Array;
  /** Force du bord, 0..1 (gradient normalisé). */
  edge: Float32Array;
  /** 1 : consumé. */
  burnt: Uint8Array;
  /** 1 : protégé (jamais consumé). */
  guard: Uint8Array;
  /** Personnes détectées d'office, 0..1 : elles résistent fort (sans être intouchables, la détection peut se tromper). */
  hold: Float32Array;
  /** Instant où le pixel a brûlé (secondes, horloge de la session), pour les braises. */
  at: Float32Array;
}

export interface ConsumeOptions {
  /** Poids des bords et des contrastes : 0 = la flamme ne les voit pas, 1 = ils la retiennent fort. */
  edges: number;
  /** Portée de la cendre traversable autour de la pointe (pixels de la grille) ; défaut : ASH_REACH rayons. */
  reach?: number;
  /** Forme de la pointe (ronde par défaut). */
  tip?: ConsumeTip;
}

/** Pointe de Consumer : ronde, plate (un trait) ou triangle, tournée de `rot` radians. */
export interface ConsumeTip {
  shape: 'round' | 'flat' | 'triangle';
  rot: number;
}

/** Pixels de l'empreinte de la pointe en (x, y), rayon r (même dessin que l'empreinte de la roue du pinceau). */
export function footprint(F: { w: number; h: number }, x: number, y: number, r: number, tip: ConsumeTip | undefined, each: (i: number) => void) {
  const shape = tip?.shape ?? 'round';
  const R = Math.max(0.5, r);
  const [c, s] = [Math.cos(tip?.rot ?? 0), Math.sin(tip?.rot ?? 0)];
  for (let yy = Math.max(0, Math.floor(y - R)); yy <= Math.min(F.h - 1, Math.ceil(y + R)); yy++)
    for (let xx = Math.max(0, Math.floor(x - R)); xx <= Math.min(F.w - 1, Math.ceil(x + R)); xx++) {
      const dx = (xx - x) / R;
      const dy = (yy - y) / R;
      const u = dx * c + dy * s;
      const v = -dx * s + dy * c;
      const inside =
        shape === 'flat'
          ? Math.abs(u) <= 1 && Math.abs(v) <= Math.max(0.22, 0.75 / R)
          : shape === 'triangle'
          ? v <= 0.5 && Math.abs(u) <= ((v + 1) / 1.5) * 0.866 && v >= -1
          : u * u + v * v <= 1;
      if (inside) each(yy * F.w + xx);
    }
}

/** Foyer d'une pression : distances provisoires, tas ouvert, couleur de référence. */
export interface Press {
  dist: Float64Array;
  heap: Heap;
  budget: number;
  /** Couleur de ce qu'on consume (moyenne sous la pointe) et sa tolérance. */
  ref: [number, number, number];
  tol: number;
  opts: ConsumeOptions;
  /**
   * Cendre que ce foyer peut traverser : seulement autour de la pointe (et du chemin qu'elle a suivi).
   * Ailleurs, ce qui a déjà brûlé ne porte pas le feu : une nouvelle pression repart de là où on
   * appuie, pas de tout le bord de ce qui est déjà consumé.
   */
  near: Uint8Array;
}

/** Portée de la cendre traversable autour de la pointe, en rayons de pointe. */
export const ASH_REACH = 3;

class Heap {
  k = new Float64Array(1024);
  v = new Int32Array(1024);
  n = 0;
  push(key: number, val: number) {
    if (this.n === this.k.length) {
      const k = new Float64Array(this.n * 2);
      k.set(this.k);
      const v = new Int32Array(this.n * 2);
      v.set(this.v);
      this.k = k;
      this.v = v;
    }
    let i = this.n++;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (this.k[p]! <= key) break;
      this.k[i] = this.k[p]!;
      this.v[i] = this.v[p]!;
      i = p;
    }
    this.k[i] = key;
    this.v[i] = val;
  }
  top() {
    return this.n ? this.k[0]! : Infinity;
  }
  pop(): number {
    const out = this.v[0]!;
    const key = this.k[--this.n]!;
    const val = this.v[this.n]!;
    let i = 0;
    for (;;) {
      let c = 2 * i + 1;
      if (c >= this.n) break;
      if (c + 1 < this.n && this.k[c + 1]! < this.k[c]!) c++;
      if (this.k[c]! >= key) break;
      this.k[i] = this.k[c]!;
      this.v[i] = this.v[c]!;
      i = c;
    }
    this.k[i] = key;
    this.v[i] = val;
    return out;
  }
}

/** Grille d'analyse d'une image rendue à plat (alpha nul = hors découpe). */
export function makeField(rgba: Uint8ClampedArray, w: number, h: number): ConsumeField {
  const n = w * h;
  const col = new Float32Array(n * 3);
  const inside = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    const r = rgba[i * 4]! / 255;
    const g = rgba[i * 4 + 1]! / 255;
    const b = rgba[i * 4 + 2]! / 255;
    inside[i] = rgba[i * 4 + 3]! > 127 ? 1 : 0;
    col[i * 3] = 0.299 * r + 0.587 * g + 0.114 * b;
    col[i * 3 + 1] = (r - g) * 0.8;
    col[i * 3 + 2] = ((r + g) / 2 - b) * 0.8;
  }
  // gradient de Sobel sur les trois canaux, lissé d'un pixel ; normalisé sur un haut centile
  const raw = new Float32Array(n);
  const at = (x: number, y: number, c: number) => col[(Math.min(h - 1, Math.max(0, y)) * w + Math.min(w - 1, Math.max(0, x))) * 3 + c]!;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      let s = 0;
      for (let c = 0; c < 3; c++) {
        const gx = at(x + 1, y - 1, c) + 2 * at(x + 1, y, c) + at(x + 1, y + 1, c) - at(x - 1, y - 1, c) - 2 * at(x - 1, y, c) - at(x - 1, y + 1, c);
        const gy = at(x - 1, y + 1, c) + 2 * at(x, y + 1, c) + at(x + 1, y + 1, c) - at(x - 1, y - 1, c) - 2 * at(x, y - 1, c) - at(x + 1, y - 1, c);
        s += gx * gx + gy * gy;
      }
      raw[y * w + x] = Math.sqrt(s);
    }
  const sorted = Float32Array.from(raw).sort();
  const hi = Math.max(0.05, sorted[Math.floor(n * 0.97)] ?? 0.05);
  const edge = new Float32Array(n);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      // le bord le plus fort du voisinage immédiat : la flamme sent le bord un pixel avant d'y être
      let m = 0;
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++) {
          const xx = x + dx;
          const yy = y + dy;
          if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue;
          const v = raw[yy * w + xx]! * (dx || dy ? 0.7 : 1);
          if (v > m) m = v;
        }
      edge[y * w + x] = Math.min(1, m / hi);
    }
  return { w, h, col, inside, edge, burnt: new Uint8Array(n), guard: new Uint8Array(n), hold: new Float32Array(n), at: new Float32Array(n) };
}

/** Pixels d'un disque (centre et rayon en pixels de la grille), dans la grille. */
function disc(F: ConsumeField, x: number, y: number, r: number, each: (i: number) => void) {
  const R = Math.max(0.5, r);
  for (let yy = Math.max(0, Math.floor(y - R)); yy <= Math.min(F.h - 1, Math.ceil(y + R)); yy++)
    for (let xx = Math.max(0, Math.floor(x - R)); xx <= Math.min(F.w - 1, Math.ceil(x + R)); xx++) if ((xx - x) ** 2 + (yy - y) ** 2 <= R * R) each(yy * F.w + xx);
}

/**
 * Couleur de « ce qu'on consume » sous la pointe. Si la pointe est posée près de zones
 * déjà consumées, ce sont elles qui la donnent : la sélection en cours fait référence.
 */
function reference(F: ConsumeField, x: number, y: number, r: number) {
  const pick = (want: (i: number) => boolean, rad: number) => {
    const s = [0, 0, 0];
    const q = [0, 0, 0];
    let k = 0;
    disc(F, x, y, rad, (i) => {
      if (!F.inside[i] || !want(i)) return;
      for (let c = 0; c < 3; c++) {
        const v = F.col[i * 3 + c]!;
        s[c]! += v;
        q[c]! += v * v;
      }
      k++;
    });
    return { s, q, k };
  };
  let p = pick((i) => !!F.burnt[i], r * 3);
  if (p.k < 6) p = pick((i) => !F.guard[i], r);
  if (!p.k) return { ref: [0, 0, 0] as [number, number, number], tol: 0.2 };
  const m = p.s.map((v) => v / p.k) as [number, number, number];
  const sd = Math.sqrt(p.q.reduce((a, v, c) => a + Math.max(0, v / p.k - m[c]! * m[c]!), 0));
  return { ref: m, tol: Math.max(0.05, Math.min(0.16, sd * 1.2)) };
}

/** Allume un foyer en (x, y) (pixels de la grille), d'un rayon r. */
export function ignite(F: ConsumeField, x: number, y: number, r: number, opts: ConsumeOptions): Press {
  const { ref, tol } = reference(F, x, y, r);
  const dist = new Float64Array(F.w * F.h).fill(Infinity);
  const P: Press = { dist, heap: new Heap(), budget: 0, ref, tol, opts, near: new Uint8Array(F.w * F.h) };
  fan(F, P, x, y, r);
  return P;
}

/** La pointe glisse : le foyer s'étend sous elle (sans changer de couleur de référence). */
export function fan(F: ConsumeField, P: Press, x: number, y: number, r: number) {
  disc(F, x, y, Math.max(r, P.opts.reach ?? r * ASH_REACH), (i) => {
    P.near[i] = 1;
  });
  footprint(F, x, y, r, P.opts.tip, (i) => {
    if (!F.inside[i] || F.guard[i]) return;
    // le foyer part du budget déjà dépensé : ce qu'il touche maintenant brûle tout de suite
    const d = P.budget;
    if (d < P.dist[i]!) {
      P.dist[i] = d;
      P.heap.push(d, i);
    }
  });
}

/** Coût (temps) pour brûler le pixel j. */
function cost(F: ConsumeField, P: Press, j: number) {
  if (!F.inside[j] || F.guard[j]) return Infinity;
  // la cendre se traverse vite près de la pointe (le feu repart de là vers le bord le plus proche) ;
  // plus loin elle ne porte pas le feu
  if (F.burnt[j]) return P.near[j] ? 0.6 : Infinity;
  const E = P.opts.edges;
  const e = F.edge[j]!;
  const dl = F.col[j * 3]! - P.ref[0];
  const da = F.col[j * 3 + 1]! - P.ref[1];
  const db = F.col[j * 3 + 2]! - P.ref[2];
  const c = Math.sqrt(dl * dl + da * da + db * db) / P.tol;
  // ce qui ressemble à ce qu'on consume (dans la tolérance, sans bord) part très vite ;
  // au-delà, le contraste et les bords font presque mur : les zones sûres filent, le reste est protégé
  const over = Math.max(0, c - 1);
  const base = c <= 1 ? 0.3 + 0.7 * c * c : 1;
  // une personne détectée tient environ quarante fois plus longtemps que le fond, quelle que soit la Résistance
  const p = F.hold[j]!;
  return base + E * (80 * e * e + 10 * e + 60 * over * over + 20 * over) + 40 * p * p;
}

/**
 * Le foyer reçoit `more` de budget (en pas de pixel uni) : tout ce qu'il atteint dans
 * ce budget brûle. Rend le nombre de pixels consumés.
 */
export function advance(F: ConsumeField, P: Press, more: number, now: number): number {
  P.budget += more;
  const { w, h } = F;
  let n = 0;
  while (P.heap.n && P.heap.top() <= P.budget) {
    const d = P.heap.top();
    const i = P.heap.pop();
    if (d > P.dist[i]!) continue;
    if (!F.burnt[i]) {
      F.burnt[i] = 1;
      F.at[i] = now;
      n++;
    }
    const x = i % w;
    const y = (i - x) / w;
    for (let dy = -1; dy <= 1; dy++) {
      const yy = y + dy;
      if (yy < 0 || yy >= h) continue;
      for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dy) continue;
        const xx = x + dx;
        if (xx < 0 || xx >= w) continue;
        const j = yy * w + xx;
        const c = cost(F, P, j);
        if (c === Infinity) continue;
        const nd = d + c * (dx && dy ? Math.SQRT2 : 1);
        if (nd < P.dist[j]!) {
          P.dist[j] = nd;
          P.heap.push(nd, j);
        }
      }
    }
  }
  return n;
}

/** Protéger (ou rendre) un disque : la flamme n'y entre plus. Protéger rend aussi ce qui y avait brûlé. */
export function guardDisc(F: ConsumeField, x: number, y: number, r: number, on: boolean, tip?: ConsumeTip) {
  footprint(F, x, y, r, tip, (i) => {
    F.guard[i] = on ? 1 : 0;
    if (on) F.burnt[i] = 0;
  });
}

/** Protège un masque (0..1 par pixel, même grille ou une autre taille, ré-échantillonné). */
export function guardMask(F: ConsumeField, m: { w: number; h: number; data: Float32Array }, crop = { u0: 0, v0: 0, u1: 1, v1: 1 }) {
  let n = 0;
  for (let y = 0; y < F.h; y++)
    for (let x = 0; x < F.w; x++) {
      const u = ((x + 0.5) / F.w - crop.u0) / (crop.u1 - crop.u0);
      const v = ((y + 0.5) / F.h - crop.v0) / (crop.v1 - crop.v0);
      if (u < 0 || v < 0 || u >= 1 || v >= 1) continue;
      const k = Math.floor(v * m.h) * m.w + Math.floor(u * m.w);
      if (m.data[k]! >= 0.5) {
        const i = y * F.w + x;
        F.guard[i] = 1;
        F.burnt[i] = 0;
        n++;
      }
    }
  return n;
}

/**
 * Personnes détectées (masque de l'image entière) posées sur la grille. `sx`, `sy` : part de l'image
 * que montre la boîte de la couche (une photo la couvre, centrée : 1 sur un côté, moins sur l'autre).
 */
export function holdMask(F: ConsumeField, m: { w: number; h: number; data: Float32Array }, sx = 1, sy = 1) {
  let n = 0;
  for (let y = 0; y < F.h; y++)
    for (let x = 0; x < F.w; x++) {
      const u = 0.5 + ((x + 0.5) / F.w - 0.5) * sx;
      const v = 0.5 + ((y + 0.5) / F.h - 0.5) * sy;
      const mx = Math.min(m.w - 1, Math.max(0, Math.floor(u * m.w)));
      const my = Math.min(m.h - 1, Math.max(0, Math.floor(v * m.h)));
      const p = m.data[my * m.w + mx]!;
      // en dessous d'un tiers, c'est du bruit : rien
      const k = p < 0.35 ? 0 : Math.min(1, (p - 0.35) / 0.45);
      F.hold[y * F.w + x] = k;
      if (k > 0.5) n++;
    }
  return n;
}

/** Part de la couche consumée (0..1). */
export function burntShare(F: ConsumeField) {
  let a = 0;
  let b = 0;
  for (let i = 0; i < F.burnt.length; i++)
    if (F.inside[i]) {
      a++;
      b += F.burnt[i]!;
    }
  return a ? b / a : 0;
}

/**
 * Peint l'aperçu dans `img` (même taille que la grille) : damier « transparent » sur ce qui
 * est consumé, braises au front qui vient de brûler, voile vert sur ce qui est protégé.
 */
export function paintPreview(F: ConsumeField, img: ImageData, now: number) {
  const d = img.data;
  const { w } = F;
  for (let i = 0; i < F.burnt.length; i++) {
    const o = i * 4;
    if (!F.inside[i]) {
      d[o + 3] = 0;
      continue;
    }
    if (F.guard[i]) {
      d[o] = 46;
      d[o + 1] = 170;
      d[o + 2] = 90;
      d[o + 3] = 90;
      continue;
    }
    if (!F.burnt[i]) {
      // personne détectée : un voile vert léger, plus pâle que le protégé à la main
      const p = F.hold[i]!;
      d[o] = 46;
      d[o + 1] = 170;
      d[o + 2] = 90;
      d[o + 3] = p > 0.5 ? 70 : 0;
      continue;
    }
    const age = now - F.at[i]!;
    const x = i % w;
    const y = (i - x) / w;
    const chk = ((x >> 3) + (y >> 3)) & 1 ? 236 : 200;
    if (age < 0.7) {
      // braise : blanc-jaune, orange, rouge, puis la cendre (le damier)
      const t = Math.max(0, age) / 0.7;
      const ember = t < 0.3 ? [255, 236 - t * 300, 150 - t * 400] : [255 - (t - 0.3) * 120, 140 - (t - 0.3) * 200, 30];
      const k = t * t;
      d[o] = ember[0]! * (1 - k) + chk * k;
      d[o + 1] = Math.max(0, ember[1]!) * (1 - k) + chk * k;
      d[o + 2] = Math.max(0, ember[2]!) * (1 - k) + chk * k;
      d[o + 3] = 255;
    } else {
      d[o] = d[o + 1] = d[o + 2] = chk;
      d[o + 3] = 235;
    }
  }
}

/**
 * Ce qui est consumé, en alpha (0..255) prêt pour le tracé des contours : adouci d'un
 * flou 3 × 3 deux fois, pour un bord sans marches d'escalier.
 */
/**
 * Alpha de ce qui part (255 = consumé), adouci pour un bord net : `smooth` 0 garde le grain de la
 * grille, 1 arrondit franchement (jusqu'à 8 passes de flou ; le seuil à mi-hauteur redonne un bord net).
 */
export function burntAlpha(F: ConsumeField, smooth = 0.15): Uint8ClampedArray {
  const { w, h } = F;
  let a = new Float32Array(w * h);
  for (let i = 0; i < a.length; i++) a[i] = F.burnt[i] && !F.guard[i] ? 255 : 0;
  const passes = 1 + Math.round(Math.max(0, Math.min(1, smooth)) * 7);
  for (let pass = 0; pass < passes; pass++) {
    const b = new Float32Array(w * h);
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        let s = 0;
        let k = 0;
        for (let dy = -1; dy <= 1; dy++)
          for (let dx = -1; dx <= 1; dx++) {
            const xx = x + dx;
            const yy = y + dy;
            if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue;
            s += a[yy * w + xx]!;
            k++;
          }
        b[y * w + x] = s / k;
      }
    a = b;
  }
  const px = new Uint8ClampedArray(w * h * 4);
  // le flou ne doit pas rendre au feu ce qui est protégé (un trait fin protégé entouré de cendre)
  for (let i = 0; i < a.length; i++) px[i * 4 + 3] = F.guard[i] ? 0 : a[i]!;
  return px;
}

/**
 * Après une pression : les miettes (îlots non consumés, coupés du reste, plus petits que
 * `share` de la couche et sans rien de protégé) s'embrasent à leur tour. Rend leur nombre de pixels.
 */
export function sweep(F: ConsumeField, now: number, share = 0.0015): number {
  const { w, h } = F;
  const n = w * h;
  let total = 0;
  for (let i = 0; i < n; i++) total += F.inside[i]!;
  const small = Math.max(4, total * share);
  const seen = new Uint8Array(n);
  const stack = new Int32Array(n);
  const comp: number[] = [];
  let out = 0;
  for (let s = 0; s < n; s++) {
    if (seen[s] || !F.inside[s] || F.burnt[s]) continue;
    // une composante de pixels non consumés (voisins par les côtés)
    let top = 0;
    stack[top++] = s;
    seen[s] = 1;
    comp.length = 0;
    let guarded = false;
    let big = false;
    while (top) {
      const i = stack[--top]!;
      if (!big) comp.push(i);
      if (comp.length > small) big = true;
      if (F.guard[i]) guarded = true;
      const x = i % w;
      const nb = [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i >= w ? i - w : -1, i < n - w ? i + w : -1];
      for (const j of nb) {
        if (j < 0 || seen[j] || !F.inside[j] || F.burnt[j]) continue;
        seen[j] = 1;
        stack[top++] = j;
      }
    }
    if (big || guarded) continue;
    for (const i of comp) {
      F.burnt[i] = 1;
      F.at[i] = now;
    }
    out += comp.length;
  }
  return out;
}
