import { contours, ringsToPath, type Ring } from '@ftd/shape-kit/cut';

/*
 * Moteur de vue : une scène en volumes (maillages en 3D) vue depuis un point de vue choisi, rendue en découpes 2D,
 * une par pièce. Il ne connaît aucun objet : un générateur (stickers/car.ts…) lui donne ses volumes et, pour chacun,
 * un « nuancier » qui dit, en chaque point visible de la surface, à quelle pièce il appartient (carrosserie, vitre, jante…).
 *
 * Chaîne : volumes → caméra (angle autour, hauteur de vue, perspective) → tampon de profondeur échantillonné
 * (chaque échantillon garde la surface la plus proche) → nuancier par échantillon → couverture de chaque pièce
 * → contours lissés (marching squares) → chemins SVG dans la boîte 0..1.
 * Les pièces ne se recouvrent pas : chacune n'a que sa part visible (la roue du fond passe derrière la caisse).
 *
 * Repère du monde : x vers l'avant de l'objet, y vers sa gauche, z vers le haut ; unités libres (le mètre pour la voiture).
 */

export type V3 = [number, number, number];

/** Pièce sous un point de la surface (indice dans la liste des pièces), ou −1 : rien (un trou). */
export type Shader = (p: V3, n: V3) => number;

/**
 * Un volume : ses triangles dans son propre repère (9 nombres par triangle, sens direct vu de dehors), son nuancier
 * (qui reçoit le point et la normale dans ce même repère) et sa pose dans le monde (matrice 3 × 4, lignes : x, y, z).
 */
export interface Surface {
  tris: Float64Array;
  shade: Shader;
  place?: Mat;
  /** Vu d'un seul côté (une plaque au sol) : ses triangles tournés vers l'autre côté ne se dessinent pas. */
  oneSided?: boolean;
  /** Compte seulement pour le cadre (la place d'une ombre au sol que la lumière dessine) : jamais dessiné. */
  frameOnly?: boolean;
}

/**
 * Lumière de la scène, pour les pièces qu'elle dessine : l'ombre portée au sol (les volumes projetés sur le sol
 * le long de la lumière), l'ombre de contact (leur empreinte sous l'objet), et deux pièces posées par-dessus
 * les autres sans les découper : les reflets (là où la surface renvoie la lumière vers l'œil) et les ombres propres
 * (les faces tournées à l'opposé de la lumière). Indices de pièces ; absent : la pièce n'est pas dessinée.
 */
export interface Lighting {
  /** Direction vers la lumière, dans le monde (z vers le haut), pas forcément unitaire. */
  dir: V3;
  cast?: number;
  contact?: number;
  shine?: number;
  shade?: number;
  /** Pièces qui prennent reflets et ombres propres (la carrosserie, les vitres). */
  on?: number[];
}
/** Pose : [a, b, c, tx,  d, e, f, ty,  g, h, i, tz]. */
export type Mat = [number, number, number, number, number, number, number, number, number, number, number, number];
export const IDENTITY: Mat = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0];
export const translate = (x: number, y: number, z: number, m: Mat = IDENTITY): Mat => [m[0], m[1], m[2], m[3] + x, m[4], m[5], m[6], m[7] + y, m[8], m[9], m[10], m[11] + z];
/** Miroir gauche-droite (y → −y). */
export const mirrorY = (m: Mat = IDENTITY): Mat => [m[0], m[1], m[2], m[3], -m[4], -m[5], -m[6], -m[7], m[8], m[9], m[10], m[11]];
const apply = (m: Mat, x: number, y: number, z: number): V3 => [m[0] * x + m[1] * y + m[2] * z + m[3], m[4] * x + m[5] * y + m[6] * z + m[7], m[8] * x + m[9] * y + m[10] * z + m[11]];

export interface Scene {
  surfaces: Surface[];
  /** Nombre de pièces (les indices rendus par les nuanciers). */
  parts: number;
  /** Sans ombres au sol (ombre portée et de contact), même quand la lumière les demande. */
  noGround?: boolean;
}

/**
 * Point de vue : `yaw` en degrés autour de l'objet (0 : de face, 90 : de profil, l'avant vers la droite, 180 : de dos),
 * `pitch` en degrés au-dessus de l'horizon (négatif : vu d'en dessous), `persp` de 0 (vue parallèle) à 1 (objectif grand-angle).
 */
export interface View {
  yaw: number;
  pitch: number;
  persp: number;
}

/** Caméra : axes de l'écran (droite, haut), direction vers l'œil, distance (Infinity en vue parallèle). */
interface Cam {
  r: V3;
  u: V3;
  c: V3;
  D: number;
}
function camera(v: View, size: number): Cam {
  const [t, f] = [(v.yaw * Math.PI) / 180, (Math.max(-89, Math.min(89, v.pitch)) * Math.PI) / 180];
  const c: V3 = [Math.cos(t) * Math.cos(f), -Math.sin(t) * Math.cos(f), Math.sin(f)];
  const r: V3 = [Math.sin(t), Math.cos(t), 0];
  // haut de l'écran : c × r
  const u: V3 = [c[1] * r[2] - c[2] * r[1], c[2] * r[0] - c[0] * r[2], c[0] * r[1] - c[1] * r[0]];
  const p = Math.max(0, Math.min(1, v.persp));
  // perspective : l'œil recule de 12 tailles (presque parallèle) à 2,2 tailles (grand-angle : plus près, les roues
  // du fond rapetissent trop et l'objet se déforme)
  const D = p < 0.01 ? Infinity : size * (2.2 + 9.8 * (1 - p) ** 2);
  return { r, u, c, D };
}
/** Projection d'un point du monde : x, y de l'écran (y vers le bas), et `s` (échelle de perspective, 1 en vue parallèle). */
function project(cam: Cam, p: V3): [number, number, number, number] {
  const d = p[0] * cam.c[0] + p[1] * cam.c[1] + p[2] * cam.c[2];
  const s = Number.isFinite(cam.D) ? cam.D / Math.max(cam.D * 0.05, cam.D - d) : 1;
  return [(p[0] * cam.r[0] + p[1] * cam.r[1] + p[2] * cam.r[2]) * s, -(p[0] * cam.u[0] + p[1] * cam.u[1] + p[2] * cam.u[2]) * s, s, d];
}

/** Taille de la scène (le plus grand écart au centre du monde), pour la distance de la caméra. */
function sizeOf(scene: Scene): number {
  let m = 0;
  for (const S of scene.surfaces) {
    const T = S.tris;
    const P = S.place ?? IDENTITY;
    for (let i = 0; i < T.length; i += 3) {
      const q = apply(P, T[i]!, T[i + 1]!, T[i + 2]!);
      m = Math.max(m, Math.hypot(q[0], q[1], q[2]));
    }
  }
  return m || 1;
}

/** Cadre de la scène à l'écran (unités du monde, y vers le bas). */
export interface Frame {
  x0: number;
  y0: number;
  w: number;
  h: number;
}

/**
 * Cadre fixe pour une hauteur de vue et une perspective : la scène vue de tous les côtés (tous les 15°) y tient.
 * Il ne dépend pas de l'angle autour : l'objet tourne sans changer de taille ni de boîte.
 */
export function frameOf(scene: Scene, v: View): Frame {
  const size = sizeOf(scene);
  let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
  for (let yaw = 0; yaw < 360; yaw += 15) {
    const cam = camera({ ...v, yaw }, size);
    for (const S of scene.surfaces) {
      const T = S.tris;
      const P = S.place ?? IDENTITY;
      // tous les sommets (ceux de l'ombre au sol compris) : le premier d'un triangle peut être un centre (éventail d'une plaque)
      for (let i = 0; i + 2 < T.length; i += 3) {
        const [x, y] = project(cam, apply(P, T[i]!, T[i + 1]!, T[i + 2]!));
        [x0, y0, x1, y1] = [Math.min(x0, x), Math.min(y0, y), Math.max(x1, x), Math.max(y1, y)];
      }
    }
  }
  if (!Number.isFinite(x0)) return { x0: 0, y0: 0, w: 1, h: 1 };
  const m = 0.02 * Math.max(x1 - x0, y1 - y0);
  return { x0: x0 - m, y0: y0 - m, w: x1 - x0 + 2 * m, h: y1 - y0 + 2 * m };
}

export interface Render {
  /** Découpe de chaque pièce (chemin SVG, coordonnées 0..1 de la boîte), vide si elle ne se voit pas sous cet angle. */
  parts: string[];
  /** Toutes les pièces réunies (vignettes), sauf celles exclues à l'appel. */
  all: string;
}

/**
 * Rendu de la scène vue sous `v`, dans le cadre `frame`. `res` : échantillons sur le grand côté (deux par point
 * de la grille des contours). `skipAll` : pièces laissées hors de la silhouette d'ensemble (une ombre au sol).
 */
export function render(scene: Scene, v: View, frame: Frame, res = 800, skipAll: number[] = [], light?: Lighting): Render {
  const size = sizeOf(scene);
  const cam = camera(v, size);
  const [W, H] = frame.w >= frame.h ? [res, Math.max(8, Math.round((res * frame.h) / frame.w))] : [Math.max(8, Math.round((res * frame.w) / frame.h)), res];
  const kx = W / frame.w;
  const ky = H / frame.h;
  const N = W * H;
  const depth = new Float64Array(N).fill(-Infinity);
  const tri = new Int32Array(N).fill(-1);
  const bary = new Float32Array(N * 2);
  // triangles projetés, gardés pour le nuancier : surface, sommets locaux, échelles de perspective
  const owners: number[] = [];
  const locals: number[] = [];
  const persp: number[] = [];
  const ortho = !Number.isFinite(cam.D);
  // normale de chaque triangle dans le monde (reflets, ombres propres)
  const worldN: number[] = [];
  scene.surfaces.forEach((S, si) => {
    if (S.frameOnly) return;
    const T = S.tris;
    const P = S.place ?? IDENTITY;
    // un miroir retourne le sens des triangles
    const det = P[0] * (P[5] * P[10] - P[6] * P[9]) - P[1] * (P[4] * P[10] - P[6] * P[8]) + P[2] * (P[4] * P[9] - P[5] * P[8]);
    for (let i = 0; i + 8 < T.length; i += 9) {
      const w = [0, 1, 2].map((k) => apply(P, T[i + 3 * k]!, T[i + 3 * k + 1]!, T[i + 3 * k + 2]!));
      if (S.oneSided) {
        const [a, b, c] = w as [V3, V3, V3];
        const [ux, uy, uz, vx, vy, vz] = [b[0] - a[0], b[1] - a[1], b[2] - a[2], c[0] - a[0], c[1] - a[1], c[2] - a[2]];
        const n: V3 = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
        // vers l'œil : la direction de la caméra en vue parallèle, l'œil lui-même en perspective
        const e: V3 = ortho ? cam.c : [cam.c[0] * cam.D - a[0], cam.c[1] * cam.D - a[1], cam.c[2] * cam.D - a[2]];
        if ((n[0] * e[0] + n[1] * e[1] + n[2] * e[2]) * det <= 0) continue;
      }
      const q = w.map((p) => project(cam, p));
      const X = q.map((p) => (p[0] - frame.x0) * kx - 0.5);
      const Y = q.map((p) => (p[1] - frame.y0) * ky - 0.5);
      // profondeur comparée : celle du monde en vue parallèle, l'échelle de perspective sinon (linéaire à l'écran)
      const Z = q.map((p) => (ortho ? p[3] : p[2]));
      const area = (X[1]! - X[0]!) * (Y[2]! - Y[0]!) - (X[2]! - X[0]!) * (Y[1]! - Y[0]!);
      if (Math.abs(area) < 1e-9) continue;
      const id = owners.length;
      owners.push(si);
      if (light) {
        const [a, b, c] = w as [V3, V3, V3];
        const [ux, uy, uz, vx, vy, vz] = [b[0] - a[0], b[1] - a[1], b[2] - a[2], c[0] - a[0], c[1] - a[1], c[2] - a[2]];
        // un miroir retourne le sens des triangles : la normale garde le dehors
        const s = det < 0 ? -1 : 1;
        const nx = (uy * vz - uz * vy) * s;
        const ny = (uz * vx - ux * vz) * s;
        const nz = (ux * vy - uy * vx) * s;
        const l = Math.hypot(nx, ny, nz) || 1;
        worldN.push(nx / l, ny / l, nz / l);
      }
      for (let k = 0; k < 9; k++) locals.push(T[i + k]!);
      persp.push(q[0]![2], q[1]![2], q[2]![2]);
      const xa = Math.max(0, Math.ceil(Math.min(X[0]!, X[1]!, X[2]!)));
      const xb = Math.min(W - 1, Math.floor(Math.max(X[0]!, X[1]!, X[2]!)));
      const ya = Math.max(0, Math.ceil(Math.min(Y[0]!, Y[1]!, Y[2]!)));
      const yb = Math.min(H - 1, Math.floor(Math.max(Y[0]!, Y[1]!, Y[2]!)));
      for (let y = ya; y <= yb; y++)
        for (let x = xa; x <= xb; x++) {
          const l1 = ((X[2]! - X[0]!) * (y - Y[0]!) - (Y[2]! - Y[0]!) * (x - X[0]!)) / -area;
          const l2 = ((X[1]! - X[0]!) * (y - Y[0]!) - (Y[1]! - Y[0]!) * (x - X[0]!)) / area;
          const l0 = 1 - l1 - l2;
          if (l0 < -1e-7 || l1 < -1e-7 || l2 < -1e-7) continue;
          const z = l0 * Z[0]! + l1 * Z[1]! + l2 * Z[2]!;
          const c = y * W + x;
          if (z <= depth[c]!) continue;
          depth[c] = z;
          tri[c] = id;
          bary[2 * c] = l1;
          bary[2 * c + 1] = l2;
        }
    }
  });
  // nuancier : la pièce sous chaque échantillon, au point de la surface (interpolé en perspective) et à la normale du triangle
  const nt = owners.length;
  const normals = new Float64Array(nt * 3);
  for (let t = 0; t < nt; t++) {
    const L = t * 9;
    const [ax, ay, az] = [locals[L + 3]! - locals[L]!, locals[L + 4]! - locals[L + 1]!, locals[L + 5]! - locals[L + 2]!];
    const [bx, by, bz] = [locals[L + 6]! - locals[L]!, locals[L + 7]! - locals[L + 1]!, locals[L + 8]! - locals[L + 2]!];
    const [nx, ny, nz] = [ay * bz - az * by, az * bx - ax * bz, ax * by - ay * bx];
    const l = Math.hypot(nx, ny, nz) || 1;
    normals[3 * t] = nx / l;
    normals[3 * t + 1] = ny / l;
    normals[3 * t + 2] = nz / l;
  }
  const part = new Int16Array(N).fill(-1);
  const p: V3 = [0, 0, 0];
  const n: V3 = [0, 0, 0];
  for (let c = 0; c < N; c++) {
    const t = tri[c]!;
    if (t < 0) continue;
    const L = t * 9;
    let l1 = bary[2 * c]!;
    let l2 = bary[2 * c + 1]!;
    let l0 = 1 - l1 - l2;
    if (!ortho) {
      const [s0, s1, s2] = [persp[3 * t]!, persp[3 * t + 1]!, persp[3 * t + 2]!];
      const sum = l0 * s0 + l1 * s1 + l2 * s2 || 1;
      [l0, l1, l2] = [(l0 * s0) / sum, (l1 * s1) / sum, (l2 * s2) / sum];
    }
    for (let k = 0; k < 3; k++) {
      p[k] = l0 * locals[L + k]! + l1 * locals[L + 3 + k]! + l2 * locals[L + 6 + k]!;
      n[k] = normals[3 * t + k]!;
    }
    part[c] = scene.surfaces[owners[t]!]!.shade(p, n);
  }
  const over = light ? lightParts(scene, light, cam, frame, W, H, kx, ky, part, tri, worldN) : null;
  // couverture : grille des contours à demi-résolution, chaque point compte ses quatre échantillons (64 chacun, 255 au plus) ;
  // un passage pour toutes les pièces
  const [w, h] = [W >> 1, H >> 1];
  const skip = new Set(skipAll);
  const masks = Array.from({ length: scene.parts + 1 }, () => new Uint8ClampedArray(w * h * 4));
  const used = new Uint8Array(scene.parts + 1);
  const ALL = scene.parts;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const a = (y * w + x) * 4 + 3;
      for (const c of [2 * y * W + 2 * x, 2 * y * W + 2 * x + 1, (2 * y + 1) * W + 2 * x, (2 * y + 1) * W + 2 * x + 1]) {
        const k = part[c]!;
        if (k < 0) continue;
        masks[k]![a] += 64;
        used[k] = 1;
        if (!skip.has(k)) {
          masks[ALL]![a] += 64;
          used[ALL] = 1;
        }
        const o = over ? over[c]! : -1;
        if (o >= 0) {
          masks[o]![a] += 64;
          used[o] = 1;
        }
      }
    }
  const cover = (k: number): Ring[] => (used[k] ? contours(masks[k]!, w, h, 128).map((R) => R.map((q) => ({ x: q.x / w, y: q.y / h }))) : []);
  const path = (rings: Ring[]) => (rings.length ? ringsToPath(rings, 0.0012, 40, false) : '');
  const parts = Array.from({ length: scene.parts }, (_, k) => path(cover(k)));
  return { parts, all: path(cover(ALL)) };
}

/** Petit vecteur unitaire. */
const unit = (v: V3): V3 => {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
};

/**
 * Pièces de la lumière. Au sol (là où rien d'autre ne se voit) : l'ombre de contact, puis l'ombre portée ; elles
 * prennent leur place dans `part`. Par-dessus (le tableau rendu, −1 ailleurs) : reflets et ombres propres.
 */
function lightParts(scene: Scene, L: Lighting, cam: Cam, frame: Frame, W: number, H: number, kx: number, ky: number, part: Int16Array, tri: Int32Array, worldN: number[]): Int16Array {
  const N = W * H;
  // la lumière vient toujours d'au-dessus du sol, assez haut pour que l'ombre tienne près de l'objet
  let d = unit(L.dir);
  if (d[2] < 0.5) {
    const h = Math.hypot(d[0], d[1]) || 1;
    d = unit([(d[0] / h) * 0.866, (d[1] / h) * 0.866, 0.5]);
  }
  // le sol ne se voit que d'au-dessus
  if (!scene.noGround && cam.c[2] > 0.01 && (L.cast !== undefined || L.contact !== undefined)) {
    const ground = (dir: V3): Uint8Array => {
      const m = new Uint8Array(N);
      for (const S of scene.surfaces) {
        if (S.frameOnly || S.oneSided) continue;
        const T = S.tris;
        const P = S.place ?? IDENTITY;
        for (let i = 0; i + 8 < T.length; i += 9) {
          const X: number[] = [];
          const Y: number[] = [];
          for (let k = 0; k < 3; k++) {
            const q = apply(P, T[i + 3 * k]!, T[i + 3 * k + 1]!, T[i + 3 * k + 2]!);
            // projeté sur le sol le long de la lumière
            const t = Math.max(0, q[2]) / dir[2];
            const s = project(cam, [q[0] - dir[0] * t, q[1] - dir[1] * t, 0]);
            X.push((s[0] - frame.x0) * kx - 0.5);
            Y.push((s[1] - frame.y0) * ky - 0.5);
          }
          fillTri(m, W, H, X, Y);
        }
      }
      return m;
    };
    const contact = L.contact !== undefined ? ground([0, 0, 1]) : null;
    const cast = L.cast !== undefined ? ground(d) : null;
    for (let c = 0; c < N; c++) {
      if (part[c]! >= 0) continue;
      if (contact?.[c]) part[c] = L.contact!;
      else if (cast?.[c]) part[c] = L.cast!;
    }
  }
  const over = new Int16Array(N).fill(-1);
  if (L.shine === undefined && L.shade === undefined) return over;
  const on = new Set(L.on ?? []);
  // reflets : la surface renvoie la lumière vers l'œil (demi-vecteur entre la lumière et l'œil, comme un vernis)
  const half = unit([d[0] + cam.c[0], d[1] + cam.c[1], d[2] + cam.c[2]]);
  for (let c = 0; c < N; c++) {
    const t = tri[c]!;
    if (t < 0 || !on.has(part[c]!)) continue;
    const [nx, ny, nz] = [worldN[3 * t]!, worldN[3 * t + 1]!, worldN[3 * t + 2]!];
    const lit = nx * d[0] + ny * d[1] + nz * d[2];
    if (L.shine !== undefined && nx * half[0] + ny * half[1] + nz * half[2] > 0.93) over[c] = L.shine;
    else if (L.shade !== undefined && lit < 0.12) over[c] = L.shade;
  }
  return over;
}

/** Remplit un triangle (sommets en échantillons) dans un masque. */
function fillTri(m: Uint8Array, W: number, H: number, X: number[], Y: number[]) {
  const area = (X[1]! - X[0]!) * (Y[2]! - Y[0]!) - (X[2]! - X[0]!) * (Y[1]! - Y[0]!);
  if (Math.abs(area) < 1e-9) return;
  const xa = Math.max(0, Math.ceil(Math.min(X[0]!, X[1]!, X[2]!)));
  const xb = Math.min(W - 1, Math.floor(Math.max(X[0]!, X[1]!, X[2]!)));
  const ya = Math.max(0, Math.ceil(Math.min(Y[0]!, Y[1]!, Y[2]!)));
  const yb = Math.min(H - 1, Math.floor(Math.max(Y[0]!, Y[1]!, Y[2]!)));
  for (let y = ya; y <= yb; y++)
    for (let x = xa; x <= xb; x++) {
      const l1 = ((X[2]! - X[0]!) * (y - Y[0]!) - (Y[2]! - Y[0]!) * (x - X[0]!)) / -area;
      const l2 = ((X[1]! - X[0]!) * (y - Y[0]!) - (Y[1]! - Y[0]!) * (x - X[0]!)) / area;
      if (l1 < -1e-7 || l2 < -1e-7 || 1 - l1 - l2 < -1e-7) continue;
      m[y * W + x] = 1;
    }
}
