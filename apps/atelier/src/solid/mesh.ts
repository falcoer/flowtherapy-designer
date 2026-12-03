import type { V3 } from './engine';

/*
 * Briques de volumes pour le moteur de vue : des maillages fermés, triangles en sens direct vus de dehors.
 * - `loft` : une suite de sections (anneaux de points) reliées en tube, fermé à ses deux bouts (une caisse, un fuselage).
 * - `lathe` : un profil (rayon, hauteur) tourné autour d'un axe (une roue, une bouteille, un phare rond).
 * - `slab` : une plaque à plat (une ombre au sol).
 */

/** Accumulateur de triangles. */
export class Tris {
  private a: number[] = [];
  tri(p: V3, q: V3, r: V3) {
    this.a.push(...p, ...q, ...r);
  }
  quad(p: V3, q: V3, r: V3, s: V3) {
    this.tri(p, q, r);
    this.tri(p, r, s);
  }
  done(): Float64Array {
    return Float64Array.from(this.a);
  }
}

/**
 * Tube passant par des sections : chaque section est un anneau de même nombre de points, parcouru dans le même sens.
 * `out` oriente les triangles vers l'extérieur : +1 quand les anneaux tournent dans le sens direct vus depuis le bout
 * de la dernière section (sections le long de +x : sens direct dans le plan y vers la droite, z vers le haut), −1 sinon.
 * Les deux bouts sont fermés par un éventail autour de leur centre.
 */
export function loft(sections: V3[][], out = 1): Float64Array {
  const T = new Tris();
  const n = sections[0]?.length ?? 0;
  const add = (p: V3, q: V3, r: V3) => (out > 0 ? T.tri(p, q, r) : T.tri(p, r, q));
  for (let s = 0; s + 1 < sections.length; s++) {
    const [A, B] = [sections[s]!, sections[s + 1]!];
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      add(A[i]!, A[j]!, B[j]!);
      add(A[i]!, B[j]!, B[i]!);
    }
  }
  const cap = (R: V3[], flip: boolean) => {
    const c: V3 = [0, 1, 2].map((k) => R.reduce((m, p) => m + p[k]!, 0) / R.length) as V3;
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      if (flip) add(c, R[i]!, R[j]!);
      else add(c, R[j]!, R[i]!);
    }
  };
  if (sections.length > 1) {
    cap(sections[0]!, false);
    cap(sections[sections.length - 1]!, true);
  }
  return T.done();
}

/**
 * Profil tourné autour de l'axe y : points (rayon, y) de l'intérieur vers l'extérieur ; `seg` pas autour de l'axe.
 * Le profil va d'un bout de l'axe à l'autre (rayon nul aux bouts pour un volume fermé).
 */
export function lathe(profile: Array<[number, number]>, seg = 40): Float64Array {
  const T = new Tris();
  const at = (r: number, y: number, k: number): V3 => {
    const t = (2 * Math.PI * k) / seg;
    return [r * Math.cos(t), y, r * Math.sin(t)];
  };
  for (let i = 0; i + 1 < profile.length; i++) {
    const [[r0, y0], [r1, y1]] = [profile[i]!, profile[i + 1]!];
    for (let k = 0; k < seg; k++) {
      const [a, b, c, d] = [at(r0, y0, k), at(r0, y0, k + 1), at(r1, y1, k + 1), at(r1, y1, k)];
      // vu de dehors (profil parcouru vers +y) : a, d, c puis a, c, b ; sur l'axe, l'un des deux est plat
      if (r1 > 1e-9) T.tri(a, d, c);
      if (r0 > 1e-9) T.tri(a, c, b);
    }
  }
  return T.done();
}

/** Plaque horizontale à la hauteur `z` : un contour (x, y) parcouru dans le sens direct vu d'en haut, éventail autour de son centre. */
export function slab(outline: Array<[number, number]>, z: number): Float64Array {
  const T = new Tris();
  const n = outline.length;
  const c: V3 = [outline.reduce((m, p) => m + p[0], 0) / n, outline.reduce((m, p) => m + p[1], 0) / n, z];
  for (let i = 0; i < n; i++) {
    const [p, q] = [outline[i]!, outline[(i + 1) % n]!];
    T.tri(c, [p[0], p[1], z], [q[0], q[1], z]);
  }
  return T.done();
}

/** Courbe adoucie : moyenne glissante sur `r` voisins, répétée `k` fois, bouts tenus. */
export function smooth(v: number[], r: number, k = 2): number[] {
  let a = v.slice();
  for (let it = 0; it < k; it++) {
    const b = a.slice();
    for (let i = 1; i + 1 < a.length; i++) {
      let [s, w] = [0, 0];
      for (let j = Math.max(0, i - r); j <= Math.min(a.length - 1, i + r); j++) {
        s += a[j]!;
        w++;
      }
      b[i] = s / w;
    }
    a = b;
  }
  return a;
}

/** Valeur d'une ligne brisée (points x croissants) en x. */
export function lerpAt(pts: Array<[number, number]>, x: number): number {
  if (x <= pts[0]![0]) return pts[0]![1];
  for (let i = 1; i < pts.length; i++) {
    const [[x0, y0], [x1, y1]] = [pts[i - 1]!, pts[i]!];
    if (x <= x1) return x1 - x0 < 1e-12 ? y1 : y0 + ((y1 - y0) * (x - x0)) / (x1 - x0);
  }
  return pts[pts.length - 1]![1];
}
