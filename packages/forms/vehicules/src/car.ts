import type { V3, Scene, Surface } from '@ftd/engine-solid/engine';
import { mirrorY, translate } from '@ftd/engine-solid/engine';
import { solidGenerator } from '@ftd/engine-solid/generator';
import { lathe, lerpAt, loft, slab, smooth } from '@ftd/engine-solid/mesh';
import { frac, numOf, type Anim, type Context, type GenPart, type Param, type Preset, type Progress } from '@ftd/shape-kit/kit';

/*
 * Voiture paramétrique, décrite en volumes pour le moteur de vue (solid/) : une caisse en sections (profil de côté,
 * largeur en plan, rentrée du vitrage), quatre roues tournées autour de leur axe, une ombre au sol.
 * Le nuancier dit, en chaque point visible, la pièce : vitres (pare-brise, latérales, lunette), phares, feux,
 * calandre et lignes de portières, jantes à rayons. Le point de vue (angle, hauteur, perspective) est celui de l'adaptateur.
 * Unité : le mètre ; x vers l'avant, y vers la gauche, z vers le haut, centre au milieu de l'empattement au sol.
 */

// toutes à plat : la voiture pose sur le sol par son ombre, pas par l'ombre décalée d'un objet qui flotte sur la page ;
// ombres et reflets fondus dans ce qui est dessous, sur la teinte de la carrosserie
const PARTS: GenPart[] = [
  { id: 'shadow', name: 'Ombre portée', tint: 0, blend: 'multiply', opacity: 0.6, blur: 0.2, flat: true },
  { id: 'contact', name: 'Ombre de contact', tint: 0, blend: 'multiply', opacity: 0.9, blur: 0.08, flat: true },
  { id: 'tires', name: 'Pneus', tint: 2, flat: true },
  { id: 'rims', name: 'Jantes', tint: 3, flat: true },
  { id: 'body', name: 'Carrosserie', tint: 0, flat: true },
  { id: 'glass', name: 'Vitres', tint: 1, flat: true },
  { id: 'trim', name: 'Calandre et portières', tint: 2, flat: true },
  { id: 'lights', name: 'Phares', tint: 4, flat: true },
  { id: 'rear', name: 'Feux', tint: 5, flat: true },
  { id: 'shade', name: 'Ombres propres', tint: 0, blend: 'multiply', opacity: 0.55, flat: true },
  { id: 'shine', name: 'Reflets', tint: 0, blend: 'screen', opacity: 0.7, flat: true },
];
const P = Object.fromEntries(PARTS.map((p, i) => [p.id, i])) as Record<string, number>;

interface Morph {
  L: number;
  W: number;
  H: number;
  hood: number;
  trunk: number;
  shield: number;
  back: number;
  belt: number;
  wheel: number;
  base: number;
  clear: number;
  round: number;
  spokes: number;
  doors: number;
  shadow: number;
  /** Benne ouverte (pick-up), roue de secours à l'arrière (tout-terrain), aileron (sportive) : 0 ou 1. */
  bed: number;
  spare: number;
  spoiler: number;
  /**
   * Place de l'ombre au sol dans le cadre (0 ou 1) : 1 sur toute nouvelle voiture, l'ombre portée y tient de tous
   * les côtés ; absente des voitures d'avant, dont la boîte garde ses proportions (Generator.fresh).
   */
  room: number;
}
const DEF: Morph = { L: 4.7, W: 1.82, H: 1.44, hood: 0.29, trunk: 0.2, shield: 0.62, back: 0.45, belt: 0.56, wheel: 0.66, base: 0.6, clear: 0.14, round: 0.5, spokes: 5, doors: 4, shadow: 1, bed: 0, spare: 0, spoiler: 0, room: 0 };
const LIMITS: Record<keyof Morph, [number, number]> = {
  L: [3, 6],
  W: [1.5, 2.1],
  H: [1.1, 2.2],
  hood: [0.08, 0.4],
  trunk: [0, 0.45],
  shield: [0, 1],
  back: [0, 1],
  belt: [0.42, 0.72],
  wheel: [0.5, 1],
  base: [0.48, 0.74],
  clear: [0.08, 0.4],
  round: [0, 1],
  spokes: [3, 10],
  doors: [0, 4],
  shadow: [0, 1],
  bed: [0, 1],
  spare: [0, 1],
  spoiler: [0, 1],
  room: [0, 1],
};
function morphOf(a: Anim): Morph {
  const m = { ...DEF };
  for (const k of Object.keys(DEF) as Array<keyof Morph>) {
    const [lo, hi] = LIMITS[k];
    m[k] = Math.max(lo, Math.min(hi, numOf(a, k, DEF[k])));
  }
  m.spokes = Math.round(m.spokes);
  m.doors = m.doors < 1 ? 0 : m.doors < 3 ? 2 : 4;
  return m;
}
const keyOf = (a: Anim) => Object.values(morphOf(a)).map((v) => Math.round(v * 1000) / 1000).join(',');

/** Stations de la caisse : 120 au rendu, 40 pour l'aperçu rapide pendant un geste. */
const NS_FULL = 120;
const NS_DRAFT = 40;
/** Benne : épaisseur des ridelles, profondeur (en mètres). */
const RAIL = 0.07;
const BED_DEPTH = 0.5;
const K = 14;

/** Caisse : profils (dessus, dessous, largeur en plan), et la largeur à une hauteur donnée (rentrée du vitrage, arrondis). */
function bodyOf(m: Morph, NS = NS_FULL) {
  const { L, W, H } = m;
  const zBelt = H * m.belt;
  const R = m.wheel / 2;
  // empattement, porte-à-faux gardés assez longs pour la roue
  const wb = Math.min(L * m.base, L - 2 * (R + 0.12));
  const [xr, xf] = [-wb / 2, wb / 2];
  const [x0, x1] = [-L / 2, L / 2];
  // profil du dessus (u : 0 à l'arrière, 1 à l'avant)
  const shieldLen = 0.05 + 0.15 * m.shield;
  const backLen = 0.02 + 0.24 * m.back;
  const uShield = 1 - m.hood;
  let roofF = uShield - shieldLen;
  let roofR = m.trunk + backLen;
  if (roofF - roofR < 0.1) {
    const mid = (roofF + roofR) / 2;
    [roofR, roofF] = [mid - 0.05, mid + 0.05];
  }
  const zNose = Math.min(zBelt - 0.02, zBelt * 0.86 + m.clear * 0.3);
  const zTail = zBelt * 0.97;
  const ctrl: Array<[number, number]> = [
    [0, zTail],
    [Math.max(0.004, m.trunk), zBelt + 0.02],
    [roofR, H],
    [roofF, H],
    [uShield, zBelt + 0.03],
    [1, zNose],
  ];
  for (let i = 1; i < ctrl.length; i++) if (ctrl[i]![0] <= ctrl[i - 1]![0]) ctrl[i]![0] = ctrl[i - 1]![0] + 0.002;
  const xs = Array.from({ length: NS }, (_, i) => x0 + (L * i) / (NS - 1));
  const rs = 1 + Math.round(1 + 3 * m.round);
  const top = smooth(xs.map((x) => lerpAt(ctrl, (x - x0) / L)), rs, 2);
  // ailes : au-dessus des roues, le dessus passe toujours plus haut que le pneu et son arrondi (un capot bas de sportive
  // laissait le haut du pneu percer la caisse, deux taches sombres sur les épaules vues de face), en bosse douce
  const rTop0 = 0.05 + 0.16 * m.round;
  const zWing = 2 * R + rTop0 + 0.03;
  xs.forEach((x, i) => {
    for (const c of [xr, xf]) {
      const d = Math.abs(x - c);
      const s = d < R ? 1 : d < R + 0.35 ? Math.cos(((d - R) / 0.35) * (Math.PI / 2)) ** 2 : 0;
      if (s > 0) top[i] = Math.max(top[i]!, top[i]! + (zWing - top[i]!) * s);
    }
  });
  // dessous : la garde au sol, relevée aux boucliers, et les passages de roue
  const Ra = R + 0.045;
  const bottom = xs.map((x) => {
    const e = Math.min(x - x0, x1 - x);
    // boucliers relevés vers les bouts : de face ou de dos, le bas des pneus se voit sous la caisse
    let z = m.clear + 0.1 * Math.max(0, 1 - e / 0.45) ** 2;
    for (const c of [xr, xf]) {
      const d = Math.abs(x - c);
      if (d < Ra) z = Math.max(z, R + Math.sqrt(Ra * Ra - d * d));
    }
    return Math.min(z, zBelt - 0.08);
  });
  // largeur en plan : coins arrondis aux deux bouts
  const rc = 0.18 + 0.55 * m.round;
  const plan = (x: number) => {
    const e = Math.min(x - x0, x1 - x);
    const t = Math.max(0, 1 - e / rc);
    return (W / 2) * (1 - 0.32 * (1 - Math.sqrt(Math.max(0, 1 - t * t))));
  };
  const rTop = rTop0;
  const rBot = 0.03 + 0.06 * m.round;
  /** Demi-largeur à la hauteur z, à la station de dessus zt et de dessous zb. */
  const widthAt = (x: number, z: number, zt: number, zb: number) => {
    let w = plan(x);
    // vitrage rentré : la caisse se resserre au-dessus de la ceinture
    if (z > zBelt) w *= 1 - 0.2 * Math.min(1, (z - zBelt) / Math.max(0.1, H - zBelt));
    const rt = Math.min(rTop, (zt - zb) / 2);
    const rb = Math.min(rBot, (zt - zb) / 2);
    if (z > zt - rt) {
      const t = (z - (zt - rt)) / rt;
      w -= rt * (1 - Math.sqrt(Math.max(0, 1 - t * t)));
    }
    if (z < zb + rb) {
      const t = (zb + rb - z) / rb;
      w -= rb * (1 - Math.sqrt(Math.max(0, 1 - t * t)));
    }
    return Math.max(0.01, w);
  };
  // stations régulières : lecture directe
  const at = (v: number[], x: number) => {
    const f = Math.max(0, Math.min(NS - 1, ((x - x0) / L) * (NS - 1)));
    const i = Math.min(NS - 2, Math.floor(f));
    return v[i]! + (v[i + 1]! - v[i]!) * (f - i);
  };
  const ztAt = (x: number) => at(top, x);
  const zbAt = (x: number) => at(bottom, x);
  // benne : entre la ridelle arrière et le dos de la cabine
  const [bedA, bedB] = [x0 + 0.08, m.bed > 0.5 ? x0 + L * m.trunk - 0.1 : -Infinity];
  const inBed = (x: number) => x > bedA && x < bedB;
  // sections : côté droit de bas en haut, côté gauche de haut en bas (points serrés aux arrondis)
  const sections: V3[][] = xs.map((x, i) => {
    const [zt, zb] = [top[i]!, bottom[i]!];
    const side: Array<[number, number]> = Array.from({ length: K }, (_, k) => {
      const s = (1 - Math.cos((Math.PI * k) / (K - 1))) / 2;
      const z = zb + (zt - zb) * s;
      return [widthAt(x, z, zt, zb), z];
    });
    // dessus : quatre points de plus entre les deux bords du toit, à plat sur le dessus ; dans la benne d'un pick-up,
    // ils plongent jusqu'au plancher (ridelles de `RAIL` d'épaisseur), la caisse devient un U
    const wt = side[K - 1]![0];
    const yi = Math.max(0.02, wt - RAIL);
    const zf = inBed(x) ? Math.max(zb + 0.1, zt - BED_DEPTH) : zt;
    const right = side.map(([w, z]) => [x, -w, z] as V3);
    const left = side.reverse().map(([w, z]) => [x, w, z] as V3);
    return [...right, [x, -yi, zt], [x, -yi, zf], [x, yi, zf], [x, yi, zt], ...left];
  });
  // bornes du vitrage à chaque hauteur : où le dessus passe sous cette hauteur, à l'avant et à l'arrière
  const glassSpan = (z: number): [number, number] => {
    let [a, b] = [Infinity, -Infinity];
    for (let i = 0; i < NS; i++)
      if (top[i]! >= z) {
        a = Math.min(a, xs[i]!);
        b = Math.max(b, xs[i]!);
      }
    return [a, b];
  };
  const spans = new Map<number, [number, number]>();
  const spanAt = (z: number) => {
    const q = Math.round(z * 100);
    let s = spans.get(q);
    if (!s) spans.set(q, (s = glassSpan(q / 100)));
    return s;
  };
    // bas du pare-brise et de la lunette : au-delà, une pente du dessus est le capot ou le coffre (la bosse des ailes)
  const [xShield, xBack] = [x0 + L * (uShield + 0.03), x0 + L * Math.max(0, m.trunk - 0.03)];
  return { xs, top, bottom, sections, widthAt, ztAt, zbAt, spanAt, inBed, zBelt, zNose, R, xr, xf, x0, x1, xShield, xBack };
}

type Body = ReturnType<typeof bodyOf>;

function bodySurface(m: Morph, B: Body): Surface {
  const { zBelt, zNose, H } = { ...B, H: m.H };
  const sill = zBelt + 0.045;
  const [rearG, frontG] = B.spanAt(Math.min(H - 0.06, sill + 0.25));
  // montant milieu : un peu en avant du milieu du vitrage
  const xB = rearG + (frontG - rearG) * 0.55;
  const [aRear, aFront] = B.spanAt(sill);
  const doorLines = m.doors === 0 ? [] : m.doors === 2 ? [aFront - 0.04, xB - 0.25] : [aFront - 0.04, xB, aRear + 0.18];
  const shade = (p: V3, n: V3): number => {
    const [x, y, z] = p;
    const zt = B.ztAt(x);
    const zb = B.zbAt(x);
    const w = B.widthAt(x, z, zt, zb);
    const ay = Math.abs(y);
    const side = Math.abs(n[1]) > 0.55;
    // l'intérieur de la benne (plancher, faces intérieures des ridelles) : un creux sombre
    if (B.inBed(x) && z < zt - 0.015 && ay < B.widthAt(x, zt, zt, zb) - RAIL + 0.01) return P.trim!;
    if (z > sill) {
      if (side) {
        const [gr, gf] = B.spanAt(z);
        if (z < zt - 0.05 && x > gr + 0.13 && x < gf - 0.07 && Math.abs(x - xB) > 0.045) return P.glass!;
      } else if (n[2] < 0.95 && Math.abs(n[0]) > 0.2 && z < H - 0.025 && ay < w - 0.055 && x < B.xShield && x > B.xBack) return P.glass!;
    }
    if (n[0] > 0.5 && x > 0) {
      // face avant : phares sous la ligne du capot, calandre au milieu, prise d'air en bas
      const zl1 = zNose - 0.035;
      const zl0 = zl1 - 0.11;
      if (z > zl0 && z < zl1 && ay > 0.5 * w && ay < 0.93 * w) return P.lights!;
      if (z > zl0 - 0.06 && z < zl1 && ay < 0.4 * w) return P.trim!;
      if (z > zb + 0.05 && z < zb + 0.12 && ay < 0.62 * w) return P.trim!;
    }
    if (n[0] < -0.5 && x < 0) {
      const zr1 = Math.min(zBelt, B.ztAt(B.x0 + 0.05)) - 0.04;
      if (z > zr1 - 0.12 && z < zr1 && ay > 0.52 * w && ay < 0.94 * w) return P.rear!;
    }
    // lignes des portières, sous la ceinture
    if (Math.abs(n[1]) > 0.7 && z < sill && z > zb + 0.05) for (const d of doorLines) if (Math.abs(x - d) < 0.014) return P.trim!;
    return P.body!;
  };
  return { tris: loft(B.sections, -1), shade };
}

/** Une roue (axe y, face extérieure vers +y) : pneu bombé, jante à rayons qui tournent de `roll` (radians). */
function wheelSurface(m: Morph, roll: number, seg = 48): Surface {
  const R = m.wheel / 2;
  const Tw = 0.17 + 0.05 * (m.W - 1.5);
  const rim = R * 0.64;
  const h = Tw / 2;
  const tris = lathe(
    [
      [0, -h],
      [R * 0.9, -h],
      [R * 0.985, -h + 0.035],
      [R, -h + 0.07],
      [R, h - 0.07],
      [R * 0.985, h - 0.035],
      [R * 0.9, h],
      [rim, h],
      [rim * 0.96, h - 0.015],
      [0, h - 0.03],
    ],
    seg,
  );
  const n5 = m.spokes;
  const shade = (p: V3, n: V3): number => {
    if (n[1] < 0.6 || p[1] < 0) return P.tires!;
    const r = Math.hypot(p[0], p[2]);
    if (r > rim * 1.01) return P.tires!;
    if (r < rim * 0.24 || r > rim * 0.84) return P.rims!;
    // rayons : plus larges au moyeu, qui s'affinent vers la jante
    const a = Math.atan2(p[2], p[0]) + roll;
    const f = frac((a * n5) / (2 * Math.PI));
    const half = 0.5 * (0.42 - 0.18 * (r / rim)) * (5 / n5) ** 0.3;
    return f < half || f > 1 - half ? P.rims! : P.tires!;
  };
  return { tris, shade };
}

function shadowSurface(m: Morph): Surface {
  // la lumière tombe à 55° au plus bas : l'ombre s'étend jusqu'à 0,7 × la hauteur autour de la voiture ; le cadre en
  // garde les deux tiers, au-delà son bout s'efface dans le flou de ses bords (la boîte resterait sinon trop grande)
  const e = m.room > 0.5 ? 0.45 * m.H : 0;
  const [a, b] = [m.L / 2 + 0.12 + e, m.W / 2 + 0.16 + e];
  const pts: Array<[number, number]> = Array.from({ length: 64 }, (_, i) => {
    const t = (2 * Math.PI * i) / 64;
    const [c, s] = [Math.cos(t), Math.sin(t)];
    // super-ellipse : plus rectangle qu'une ellipse, comme l'ombre d'une caisse
    return [a * Math.sign(c) * Math.abs(c) ** 0.5, b * Math.sign(s) * Math.abs(s) ** 0.5];
  });
  // la place de l'ombre dans le cadre : l'ombre elle-même, la lumière la dessine (engine, lightParts)
  return { tris: slab(pts, 0.004), shade: () => P.shadow!, oneSided: true, frameOnly: true };
}

/** Pavé (sections le long de x), pour l'aileron et ses pieds. */
function block(x0: number, x1: number, y0: number, y1: number, z0: number, z1: number): Float64Array {
  const ring = (x: number): V3[] => [[x, y0, z0], [x, y1, z0], [x, y1, z1], [x, y0, z1]];
  return loft([ring(x0), ring(x1)], 1);
}

/** Aileron arrière : une lame posée sur deux pieds, au-dessus du bout du coffre (pièce Calandre, sombre). */
function spoilerSurface(m: Morph, B: Body): Surface {
  const [xa, xb] = [B.x0 + 0.12, B.x0 + 0.4];
  const deck = B.ztAt(B.x0 + 0.26);
  const z0 = deck + 0.15;
  const hw = m.W / 2 - 0.16;
  const T: number[] = [...block(xa, xb, -hw, hw, z0, z0 + 0.05)];
  for (const y of [-0.5, 0.42]) T.push(...block(B.x0 + 0.22, B.x0 + 0.3, y, y + 0.08, deck - 0.05, z0 + 0.01));
  // sombre, comme la calandre : une lame de la couleur de la caisse s'y fondrait vue de dos
  return { tris: Float64Array.from(T), shade: () => P.trim! };
}

function scene(a: Anim, mo: Record<string, number>, draft = false): Scene {
  const m = morphOf(a);
  const Bd = bodyOf(m, draft ? NS_DRAFT : NS_FULL);
  const B = { R: m.wheel / 2 };
  const L = m.L;
  const wb = Math.min(L * m.base, L - 2 * (B.R + 0.12));
  const Tw = 0.17 + 0.05 * (m.W - 1.5);
  // la face extérieure du pneu affleure le flanc
  const yw = m.W / 2 - Tw / 2 - 0.01;
  const roll = (mo.roll ?? 0) * 2 * Math.PI;
  const wheel = wheelSurface(m, roll, draft ? 20 : 48);
  const surfaces: Surface[] = [bodySurface(m, Bd)];
  for (const x of [-wb / 2, wb / 2]) {
    surfaces.push({ ...wheel, place: translate(x, yw, B.R) });
    surfaces.push({ ...wheel, place: translate(x, -yw, B.R, mirrorY()) });
  }
  // roue de secours sur la porte arrière : axe vers l'arrière, un peu plus petite
  if (m.spare > 0.5) {
    const k = 0.92;
    const zc = Math.max(m.clear + B.R * k + 0.12, Math.min(Bd.zBelt - 0.05, Bd.ztAt(Bd.x0 + 0.02) - B.R * k - 0.05));
    surfaces.push({ ...wheel, place: [0, -k, 0, Bd.x0 - (Tw * k) / 2 + 0.01, k, 0, 0, 0, 0, 0, k, zc] });
  }
  if (m.spoiler > 0.5) surfaces.push(spoilerSurface(m, Bd));
  if (m.shadow > 0.5) surfaces.push(shadowSurface(m));
  return { surfaces, parts: PARTS.length, noGround: m.shadow < 0.5 };
}

const ROLL_FRAMES = 24;
function motion(g: Progress, ctx: Context): Record<string, number> {
  if (!ctx.each('roll').length) return {};
  // 24 images par tour de roue : le cache les garde toutes
  return { roll: Math.round(frac(g('roll')) * ROLL_FRAMES) / ROLL_FRAMES };
}

const size = (key: keyof Morph, name: string, title: string, step = 0.02): Param => ({ key, name, title, type: 'steps', min: LIMITS[key][0], max: LIMITS[key][1], step, def: DEF[key], reshape: true });
const share = (key: keyof Morph, name: string, title: string): Param => ({ key, name, title, type: 'range', min: LIMITS[key][0], max: LIMITS[key][1], def: DEF[key], reshape: true });

const NO = { bed: 0, spare: 0, spoiler: 0 };
const PRESETS: Preset[] = [
  { id: 'city', name: 'Citadine', set: { L: 3.7, W: 1.68, H: 1.5, hood: 0.2, trunk: 0, shield: 0.55, back: 0.12, belt: 0.55, wheel: 0.6, base: 0.66, clear: 0.14, round: 0.75, ...NO } },
  { id: 'sedan', name: 'Berline', set: { L: 4.7, W: 1.82, H: 1.44, hood: 0.29, trunk: 0.2, shield: 0.62, back: 0.45, belt: 0.56, wheel: 0.66, base: 0.6, clear: 0.14, round: 0.5, ...NO } },
  { id: 'wagon', name: 'Break', set: { L: 4.8, W: 1.82, H: 1.5, hood: 0.28, trunk: 0, shield: 0.6, back: 0.06, belt: 0.56, wheel: 0.66, base: 0.6, clear: 0.14, round: 0.45, ...NO } },
  { id: 'coupe', name: 'Coupé', set: { L: 4.4, W: 1.88, H: 1.26, hood: 0.35, trunk: 0.13, shield: 0.85, back: 0.85, belt: 0.6, wheel: 0.7, base: 0.58, clear: 0.11, round: 0.6, ...NO } },
  { id: 'sport', name: 'Sportive', set: { L: 4.5, W: 1.98, H: 1.14, hood: 0.38, trunk: 0.1, shield: 0.95, back: 0.95, belt: 0.62, wheel: 0.72, base: 0.6, clear: 0.09, round: 0.75, ...NO, spoiler: 1 } },
  { id: 'suv', name: 'SUV', set: { L: 4.6, W: 1.9, H: 1.75, hood: 0.26, trunk: 0, shield: 0.45, back: 0.08, belt: 0.6, wheel: 0.78, base: 0.6, clear: 0.24, round: 0.4, ...NO } },
  { id: 'offroad', name: 'Tout-terrain', set: { L: 4.3, W: 1.9, H: 1.92, hood: 0.24, trunk: 0, shield: 0.15, back: 0, belt: 0.56, wheel: 0.92, base: 0.56, clear: 0.34, round: 0.12, ...NO, spare: 1 } },
  { id: 'pickup', name: 'Pick-up', set: { L: 5.3, W: 1.95, H: 1.85, hood: 0.26, trunk: 0.4, shield: 0.45, back: 0, belt: 0.58, wheel: 0.82, base: 0.62, clear: 0.27, round: 0.3, ...NO, bed: 1 } },
  { id: 'van', name: 'Fourgon', set: { L: 5, W: 1.95, H: 2, hood: 0.13, trunk: 0, shield: 0.3, back: 0, belt: 0.5, wheel: 0.66, base: 0.66, clear: 0.18, round: 0.35, ...NO } },
];

export const car = solidGenerator({
  kind: 'car',
  name: 'Voiture',
  hint: 'carrosserie, proportions et roues se règlent ensuite ; l’angle de vue à l’anneau sous la voiture',
  presetName: 'Carrosserie',
  presets: PRESETS,
  params: [
    size('L', 'Longueur', 'Longueur de la voiture (en mètres)', 0.05),
    size('W', 'Largeur', 'Largeur de la voiture (en mètres)'),
    size('H', 'Hauteur', 'Hauteur au toit (en mètres)'),
    share('hood', 'Capot', 'Longueur du capot, en part de la longueur'),
    share('trunk', 'Coffre', 'Longueur du coffre ou de la benne, en part de la longueur (0 : hayon, break, SUV)'),
    share('shield', 'Pare-brise', 'Pare-brise droit ou très incliné'),
    share('back', 'Lunette', 'Lunette arrière droite (hayon) ou fuyante (fastback)'),
    share('belt', 'Ceinture', 'Hauteur du bas des vitres, en part de la hauteur'),
    size('wheel', 'Roues', 'Diamètre des roues (en mètres)'),
    share('base', 'Empattement', 'Écart entre les essieux, en part de la longueur'),
    size('clear', 'Garde au sol', 'Hauteur du dessous de caisse (en mètres)', 0.01),
    share('round', 'Arrondis', 'Caisse anguleuse ou toute en rondeurs'),
    { key: 'spokes', name: 'Rayons', title: 'Nombre de rayons des jantes', type: 'steps', min: 3, max: 10, def: DEF.spokes },
    { key: 'doors', name: 'Portières', title: 'Lignes des portières : aucune, 2 ou 4 portes', type: 'steps', min: 0, max: 4, step: 2, def: DEF.doors },
    { key: 'bed', name: 'Benne', title: 'Le coffre devient une benne ouverte (pick-up)', type: 'check', on: 1, off: 0, def: 0, reshape: true },
    { key: 'spare', name: 'Roue de secours', title: 'Une roue de secours sur la porte arrière (tout-terrain)', type: 'check', on: 1, off: 0, def: 0, reshape: true },
    { key: 'spoiler', name: 'Aileron', title: 'Un aileron au-dessus du coffre (sportive)', type: 'check', on: 1, off: 0, def: 0, reshape: true },
    { key: 'shadow', name: 'Ombre au sol', title: 'L’ombre de la voiture au sol, à l’opposé de la lampe, et son ombre de contact', type: 'check', on: 1, off: 0, def: 1 },
  ],
  parts: PARTS,
  ground: ['shadow', 'contact'],
  // l'aperçu rapide (pendant un geste) se passe de ces pièces : le reste de la voiture garde sa silhouette
  details: ['shadow', 'contact', 'trim', 'lights', 'rear', 'shade', 'shine'],
  light: { cast: 'shadow', contact: 'contact', shine: 'shine', shade: 'shade', on: ['body'] },
  view: { yaw: 35, pitch: 14, persp: 0.35 },
  gestures: [{ id: 'roll', name: 'Rouler', note: 'les roues tournent', loop: true, cycle: 0.25, start: false }],
  motion,
  scene,
  key: keyOf,
  fresh: { room: 1 },
});
