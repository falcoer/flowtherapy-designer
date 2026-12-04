import type { ModuleDef, PatternDef, Registry } from '@ftd/engine-patterns/pattern';

/**
 * L'écume de la vague décrite en patterns (pattern.ts) : un module par style, des patterns partagés.
 * Ces descriptions remplacent le code de `foamOfLegacy` (wave.ts), à résultat identique (même suite
 * aléatoire, mêmes formules, dans le même ordre). Variables du repère : px py, dx dy (sens de la
 * crête), nx ny (vers le haut de l'eau), w (part de lèvre libre), room (épaisseur d'eau dessous).
 * Réglages lus : foamS, volT, volN, h (hauteur de la vague × part d'écume), ram (Ramification) et irr
 * (Irrégularité) pour les griffes ramifiées, et roll (enroulement vers l'avant du guide : les langues
 * se dressent puis s'enroulent de plus en plus fort vers le bout ; faible sur la vague, dont la lèvre
 * s'enroule déjà, plein pour l'élément Écume).
 */

const P = (p: PatternDef) => p;
/** Les gabarits. Les modifier ici modifie toutes les copies posées. */
export const FOAM_PATTERNS: Registry = {
  boule: P({ id: 'boule', name: 'Boule', args: ['lift', 'r'], shapes: [{ circle: ['px + nx * lift', 'py + ny * lift', 'r'] }] }),
  grain: P({ id: 'grain', name: 'Grain', args: ['ox', 'oy', 'r'], shapes: [{ circle: ['px + ox', 'py + oy', 'r'] }] }),
  perle: P({ id: 'perle', name: 'Perle', args: ['r'], shapes: [{ circle: ['px', 'py', 'r'], seg: 12 }] }),
  bulle: P({ id: 'bulle', name: 'Goutte détachée', args: ['dist', 'fwd', 'r'], shapes: [{ circle: ['px + nx * dist + dx * fwd', 'py + ny * dist + dy * fwd', 'r'], seg: 10 }] }),
  trou: P({ id: 'trou', name: 'Trou', args: ['off', 'r'], shapes: [{ circle: ['px + nx * off', 'py + ny * off', 'r'], seg: 10, hole: true }] }),
  // un crochet qui monte du dos, passe par-dessus et s'enroule vers l'avant ; `turns` en radians
  volute: P({
    id: 'volute',
    name: 'Volute',
    args: ['rr', 'turns'],
    vars: [
      ['back', 'atan2(-dy, -dx)'],
      ['up', 'atan2(ny, nx)'],
      ['dir', '(sin(up - back) >= 0) * 2 - 1'],
      ['th0', 'back - dir * 0.35'],
      ['T', 'turns + 0.35'],
    ],
    shapes: [
      {
        strand: { polar: { n: 'max(10, round(14 * T))', cx: 'px + nx * rr * 0.45', cy: 'py + ny * rr * 0.45', th: 'th0 + dir * t * T', rho: 'rr * (1 - 0.8 * t * min(1, T / (2 * PI)))' } },
        width: 'rr * (0.55 * pow(1 - t, 0.7) + 0.08)',
      },
      // le pied, pour que le crochet tienne à la vague
      { circle: ['px', 'py', 'rr * 0.45'], seg: 14 },
    ],
  }),
  // une griffe qui part de la lèvre et se recourbe vers l'avant ; une sur deux se fourche (sous-pattern)
  griffe: P({
    id: 'griffe',
    name: 'Griffe',
    args: ['len', 'wid', 'bend'],
    shapes: [
      {
        strand: {
          walk: {
            n: 12,
            x: 'px - nx * wid * 0.6',
            y: 'py - ny * wid * 0.6',
            a: 'atan2(ny * 0.85 + dy * 0.55, nx * 0.85 + dx * 0.55)',
            da: 'bend * pow(k / N, 1.3) / N * 3',
            vx: 'cos(a) * len / N',
            vy: 'sin(a) * len / N',
          },
        },
        width: 'wid * pow(1 - t, 0.9) + 0.002',
      },
    ],
    children: [
      {
        when: 'depth < 1 && rnd < 0.5 && npts > 6',
        pattern: 'griffe',
        frame: { px: 'ptx(round(npts * 0.45))', py: 'pty(round(npts * 0.45))' },
        args: { len: 'len * 0.5', wid: 'wid * 0.55', bend: 1.4 },
      },
    ],
  }),
  /*
   * Langue d'écume ramifiée (Kanagawa) : un bras qui sort de l'artère de la crête vers l'avant, ploie
   * (`bend`) puis rebique en arrière au bout (`flick`) ; le long du bras, des bras plus petits s'en
   * détachent du côté `side` (+1 : vers l'avant et le bas, -1 : vers le dos) et rebiquent à leur tour.
   * Chaque petit bras est la même langue un niveau plus bas (`lvl`) : la ramification de l'outil
   * Ramures, en formes pleines. Réglages : len (longueur), wid (épaisseur au pied), lvl (niveaux
   * restants), fan (bras par niveau), tilt (penchée vers l'avant au départ), spread (écart des bras),
   * sharp (pointe effilée de 0 à 1). Le repère : n = sortie du bras, d = côté vers lequel il ploie.
   */
  rameau: P({
    id: 'rameau',
    name: 'Griffe ramifiée',
    args: ['len', 'wid', 'bend', 'flick', 'side', 'lvl', 'fan', 'tilt', 'spread', 'sharp'],
    vars: [
      ['a0', 'atan2(ny, nx) + tilt'],
      ['NS', 'max(8, round(8 + 2 * lvl + 4 * (bend + flick)))'],
      // épaisseur irrégulière le long du bras : des renflements et des étranglements, propres à chaque bras
      ['bph', 'rnd * 2 * PI'],
      ['bfq', '2 + 3 * rnd'],
      ['bam', '0.2 + 0.35 * rw'],
    ],
    shapes: [
      {
        strand: {
          walk: {
            n: 'NS',
            x: 'px - nx * wid * 0.35',
            y: 'py - ny * wid * 0.35',
            a: 'a0',
            // le bras ploie vers l'avant sur sa longueur, puis rebique en arrière vers le bout
            da: '(bend * 1.6 * (1 - pow(k / N, 1.5)) - flick * 3.2 * pow(k / N, 2.2)) * PI / N',
            vx: 'cos(a) * len / N',
            vy: 'sin(a) * len / N',
          },
        },
        width: 'wid * pow(1 - t, 0.3 + 0.8 * sharp) * (1 + bam * sin(t * bfq * PI + bph) * (0.4 + 0.6 * t)) + wid * 0.04',
      },
      // seconde teinte : le même bras décalé vers son dessous (côté où il ploie), plus mince ; il ne
      // compte que là où il tombe sur l'écume
      {
        shade: true,
        strand: {
          walk: {
            n: 'NS',
            x: 'px - nx * wid * 0.35 + dx * wid * 0.42',
            y: 'py - ny * wid * 0.35 + dy * wid * 0.42',
            a: 'a0',
            da: '(bend * 1.6 * (1 - pow(k / N, 1.5)) - flick * 3.2 * pow(k / N, 2.2)) * PI / N',
            vx: 'cos(a) * len / N',
            vy: 'sin(a) * len / N',
          },
        },
        width: 'wid * 0.42 * pow(1 - t, 0.6 + 0.8 * sharp) * (1 + bam * sin(t * bfq * PI + bph + 1))',
      },
    ],
    children: [
      {
        when: 'lvl >= 1 && npts > 5',
        n: 'fan',
        vars: [
          // les petits bras partent tout le long du bras (comme les ramures le long d'un tronc), plus
          // longs près du pied ; le bras continue et fait le dernier
          ['u', 'clamp01(0.22 + 0.6 * (j + 0.5) / J + (rnd - 0.5) * 0.14)'],
          ['i', 'round((npts - 1) * u)'],
          ['ang', 'pang(i) + side * spread * (0.45 + 0.5 * rnd)'],
          ['kl', '(1 - u) * (0.45 + 0.6 * rnd) + 0.08'],
        ],
        pattern: 'rameau',
        frame: { px: 'ptx(i)', py: 'pty(i)', nx: 'cos(ang)', ny: 'sin(ang)', dx: 'cos(ang + PI / 2)', dy: 'sin(ang + PI / 2)' },
        args: {
          len: 'len * kl',
          wid: 'wid * max(0.35, pow(1 - u, 0.55 + 0.9 * sharp)) * (0.6 + 0.65 * rnd)',
          bend: 'bend * (0.8 + 0.6 * rnd)',
          flick: 'flick * (0.8 + 0.6 * rnd)',
          side: 'side',
          lvl: 'lvl - 1',
          fan: 'max(1, fan - 1)',
          tilt: 0,
          spread: 'spread * 0.85',
          sharp: 'sharp',
        },
      },
    ],
  }),
  /** Embrun : une gouttelette qui se détache d'un bout de griffe, un peu en avant. */
  embrun: P({
    id: 'embrun',
    name: 'Embrun',
    args: ['dist', 'fwd', 'r'],
    shapes: [{ circle: ['px + nx * dist + dx * fwd', 'py + ny * dist + dy * fwd', 'r'], seg: 9 }],
  }),
};

/*
 * Répartition irrégulière des griffes le long de la crête (les modules ramifiés) : un pas qui se
 * resserre en grappes et s'ouvre en trous, une taille qui ondule lentement (deux ondes de phases
 * tirées de la graine) et grandit vers le bout de la lèvre. `irr` (Irrégularité) dose les deux.
 * Variables : env (0..1, l'onde lente), gap (trou ou non après cette griffe).
 */
const CLUSTER = [
  ['ph1', 'rnd * 2 * PI'],
  ['ph2', 'rnd * 2 * PI'],
  ['lam', 'F * (2.6 + 2 * rnd)'],
] as const;
const envOf = 'clamp01(0.55 + irr * (0.3 * sin(s / lam + ph1) + 0.2 * sin(s / (lam * 0.37) + ph2)))';
/** pas de base `k` (une expression) : serré dans une grappe, un trou de temps en temps */
const stepOf = (k: string) => `${k} * (0.75 + 0.6 * rnd) * (1 - 0.35 * irr * env) + (rnd < 0.12 + 0.3 * irr * (1 - env)) * F * (0.4 + 1.6 * rnd) * irr`;

const BASE = [
  ['F', '(0.025 + 0.22 * foamS) * (0.35 + h)'],
  // l'écume commence où la lèvre se libère
  { seek: 's0', while: 'w <= 0.02', step: 'tot / 200' },
] as const;

export const FOAM_MODULES: Record<string, ModuleDef> = {
  // des boules qui se chevauchent, comme un nuage, plus grosses vers le bout
  round: {
    id: 'round',
    name: 'Arrondie',
    consts: BASE,
    bricks: [
      {
        along: {
          from: 's0',
          vars: [
            ['rr', 'F * (0.45 + 0.55 * rnd) * (0.45 + 0.55 * w)'],
            ['lift', 'rr * (0.15 + 0.35 * rw)'],
          ],
          pattern: 'boule',
          args: { lift: 'lift', r: 'rr' },
          step: 'rr * (0.8 + 0.5 * rnd)',
        },
      },
      {
        at: {
          s: 'tot',
          n: 3,
          vars: [
            ['ox', '(rnd - 0.5) * F'],
            ['oy', '(rnd - 0.3) * F'],
            ['r', 'F * (0.35 + 0.35 * rnd)'],
          ],
          pattern: 'grain',
          args: { ox: 'ox', oy: 'oy', r: 'r' },
        },
      },
    ],
  },
  // une fine bordure et des embruns : des gouttes de plus en plus petites en s'éloignant
  diffuse: {
    id: 'diffuse',
    name: 'Diffuse',
    consts: BASE,
    bricks: [
      { along: { from: 's0', vars: [['rr', 'F * 0.22 * (0.5 + 0.5 * w) * (0.7 + 0.6 * rnd)']], pattern: 'perle', args: { r: 'rr' }, step: 'rr * 0.9' } },
      {
        at: {
          n: 'round(14 + 50 * foamS)',
          s: 's0 + (tot - s0) * pow(rnd, 0.5)',
          vars: [
            ['far', 'pow(rw, 1.4)'],
            ['dist', 'F * (0.3 + 3.2 * far)'],
            ['fwd', '(rw - 0.25) * F * 2.2 * far'],
            ['rr', 'max(0.004, F * 0.2 * (1 - 0.8 * far) * (0.4 + 0.8 * rnd) * (0.4 + 0.6 * w))'],
          ],
          pattern: 'bulle',
          args: { dist: 'dist', fwd: 'fwd', r: 'rr' },
        },
      },
    ],
  },
  // volutes (estampe japonaise), de plus en plus grosses vers le bout de la lèvre, chevauchées ;
  // des gouttes rondes jaillissent devant
  volute: {
    id: 'volute',
    name: 'Volutes',
    consts: [...BASE, ['turns', '(volT / 4) * 2 * PI'], ['gap', '1.45 - 0.85 * volN']],
    bricks: [
      {
        along: {
          from: 's0',
          vars: [
            ['rr', 'F * (0.45 + 0.35 * rnd) * (0.45 + 0.75 * w)'],
            ['tw', 'turns * (0.85 + 0.3 * rw)'],
          ],
          pattern: 'volute',
          args: { rr: 'rr', turns: 'tw' },
          step: 'rr * gap * (0.85 + 0.3 * rnd)',
        },
      },
      // au bout : une grosse volute et une plus petite qui retombe
      { at: { s: 'tot', pattern: 'volute', args: { rr: 'F * 0.95', turns: 'turns * 1.1' } } },
      { at: { s: 'tot * 0.93', frame: { nx: 'dx * 0.7 + nx * 0.3', ny: 'dy * 0.7 + ny * 0.3' }, pattern: 'volute', args: { rr: 'F * 0.55', turns: 'turns' } } },
      {
        at: {
          n: 'round(6 + 16 * foamS)',
          s: 's0 + (tot - s0) * pow(rnd, 0.4)',
          vars: [
            ['dist', 'F * (1.3 + 1.6 * rw)'],
            ['fwd', '(rw - 0.2) * F * 1.5'],
            ['r', 'F * (0.06 + 0.1 * rnd)'],
          ],
          pattern: 'bulle',
          args: { dist: 'dist', fwd: 'fwd', r: 'r' },
        },
      },
    ],
  },
  // ciselée : des griffes qui partent de la lèvre et se recourbent vers l'avant, parfois fourchues (Kanagawa)
  claw: {
    id: 'claw',
    name: 'Ciselée',
    consts: BASE,
    bricks: [
      {
        along: {
          from: 's0',
          vars: [
            ['len', 'F * (1 + 1.4 * rnd) * (0.5 + 0.6 * w)'],
            ['wid', 'F * (0.32 + 0.2 * rnd) * (0.6 + 0.4 * w)'],
            ['bend', '0.8 + 0.8 * rw'],
          ],
          pattern: 'griffe',
          args: { len: 'len', wid: 'wid', bend: 'bend' },
          step: 'wid * (1.1 + 0.6 * rnd)',
        },
      },
    ],
  },
  // griffes : des mains de doigts recourbés, ramifiées (Ramification), en grappes le long de la crête ;
  // une plus grande au bout de la lèvre, des embruns aux bouts
  claws: {
    id: 'claws',
    name: 'Griffes',
    consts: [...BASE, ...CLUSTER, ['lv', '1 + (ram > 0.7)'], ['fn', '2 + round(1.5 * ram)']],
    bricks: [
      // l'artère : une bordure continue le long de la crête, d'épaisseur irrégulière, d'où partent les langues
      {
        band: {
          n: 'max(12, round((tot - s0) / (F * 0.08)))',
          s: 's0 + (tot - s0) * k / N',
          vars: [
            ['th', 'F * 0.5 * (0.2 + 0.8 * w) * (0.75 + 0.3 * sin(s / (F * 0.9) + ph1) + 0.15 * sin(s / (F * 0.33) + ph2))'],
            ['dn', 'min(F * 0.5 * 0.5, room * 0.8) * (0.2 + 0.8 * w)'],
          ],
          a: ['px + nx * th', 'py + ny * th'],
          b: ['px - nx * dn', 'py - ny * dn'],
        },
      },
      // son dessous dans la seconde teinte
      {
        band: {
          shade: true,
          n: 'max(12, round((tot - s0) / (F * 0.08)))',
          s: 's0 + (tot - s0) * k / N',
          vars: [
            ['th', 'F * 0.5 * (0.2 + 0.8 * w) * (0.75 + 0.3 * sin(s / (F * 0.9) + ph1) + 0.15 * sin(s / (F * 0.33) + ph2))'],
            ['dn', 'min(F * 0.5 * 0.5, room * 0.8) * (0.2 + 0.8 * w)'],
          ],
          a: ['px - nx * dn * 0.1', 'py - ny * dn * 0.1'],
          b: ['px - nx * dn', 'py - ny * dn'],
        },
      },
      {
        along: {
          from: 's0',
          vars: [
            ['env', envOf],
            ['len', 'F * (1.3 + 1.7 * pow(rnd, 1.3)) * (0.35 + 0.75 * w) * (0.55 + 0.7 * env) * (1 + roll * 0.9 * pow(s / tot, 1.5))'],
            ['wid', 'len * (0.24 + 0.2 * pow(rnd, 0.7))'],
          ],
          pattern: 'rameau',
          args: { len: 'len', wid: 'wid', bend: '(0.15 + roll * 0.9 * pow(s / tot, 1.3)) * (0.85 + 0.3 * rw)', flick: '(0.3 + 0.35 * rnd) * (1 - 0.6 * roll * s / tot)', side: 1, lvl: '(rw < 0.25 + 0.75 * w) * lv', fan: 'fn - (rnd < 0.4)', tilt: '0.45 + 0.3 * rw - roll * 0.9 * s / tot', spread: 0.8, sharp: 0.4 },
          step: stepOf('(wid * 1.5 + F * 0.15)'),
        },
      },
      { at: { s: 'tot * 0.97', pattern: 'rameau', args: { len: 'F * 2.4', wid: 'F * 0.75', bend: '0.3 + 0.8 * roll', flick: '0.5 - 0.3 * roll', side: 1, lvl: 'lv', fan: 'fn', tilt: '0.7 - 0.4 * roll', spread: 0.8, sharp: 0.4 } } },
      {
        at: {
          n: 'round(5 + 14 * foamS)',
          s: 's0 + (tot - s0) * pow(rnd, 0.35)',
          vars: [
            ['dist', 'F * (1.6 + 1.8 * rw)'],
            ['fwd', '(rw - 0.1) * F * 1.6'],
            ['r', 'F * (0.04 + 0.08 * rnd)'],
          ],
          pattern: 'embrun',
          args: { dist: 'dist', fwd: 'fwd', r: 'r' },
        },
      },
    ],
  },
  // serres : peu de griffes, longues et très enroulées, un seul doigt de côté ; trous francs entre elles
  talons: {
    id: 'talons',
    name: 'Serres',
    consts: [...BASE, ...CLUSTER, ['lv', '(ram > 0.3) + (ram > 0.8)']],
    bricks: [
      // l'artère : une bordure continue le long de la crête, d'épaisseur irrégulière, d'où partent les langues
      {
        band: {
          n: 'max(12, round((tot - s0) / (F * 0.08)))',
          s: 's0 + (tot - s0) * k / N',
          vars: [
            ['th', 'F * 0.45 * (0.2 + 0.8 * w) * (0.75 + 0.3 * sin(s / (F * 0.9) + ph1) + 0.15 * sin(s / (F * 0.33) + ph2))'],
            ['dn', 'min(F * 0.45 * 0.5, room * 0.8) * (0.2 + 0.8 * w)'],
          ],
          a: ['px + nx * th', 'py + ny * th'],
          b: ['px - nx * dn', 'py - ny * dn'],
        },
      },
      // son dessous dans la seconde teinte
      {
        band: {
          shade: true,
          n: 'max(12, round((tot - s0) / (F * 0.08)))',
          s: 's0 + (tot - s0) * k / N',
          vars: [
            ['th', 'F * 0.45 * (0.2 + 0.8 * w) * (0.75 + 0.3 * sin(s / (F * 0.9) + ph1) + 0.15 * sin(s / (F * 0.33) + ph2))'],
            ['dn', 'min(F * 0.45 * 0.5, room * 0.8) * (0.2 + 0.8 * w)'],
          ],
          a: ['px - nx * dn * 0.1', 'py - ny * dn * 0.1'],
          b: ['px - nx * dn', 'py - ny * dn'],
        },
      },
      {
        along: {
          from: 's0',
          vars: [
            ['env', envOf],
            ['len', 'F * (1.3 + 1.8 * pow(rnd, 1.3)) * (0.35 + 0.75 * w) * (0.6 + 0.6 * env) * (1 + roll * 1 * pow(s / tot, 1.5))'],
            ['wid', 'len * (0.18 + 0.18 * pow(rnd, 0.7))'],
          ],
          pattern: 'rameau',
          args: { len: 'len', wid: 'wid', bend: '(0.2 + roll * 1.1 * pow(s / tot, 1.3)) * (0.85 + 0.3 * rw)', flick: '(0.55 + 0.35 * rnd) * (1 - 0.7 * roll * s / tot)', side: 1, lvl: 'lv', fan: 1, tilt: '0.45 + 0.25 * rw - roll * 1 * s / tot', spread: 0.9, sharp: 0.85 },
          step: stepOf('(wid * 1.6 + F * 0.2)'),
        },
      },
      { at: { s: 'tot * 0.97', pattern: 'rameau', args: { len: 'F * 1.8', wid: 'F * 0.6', bend: '0.3 + 1 * roll', flick: '0.7 - 0.45 * roll', side: 1, lvl: 'lv', fan: 2, tilt: '0.7 - 0.45 * roll', spread: 0.9, sharp: 0.85 } } },
    ],
  },
  // dentelle : beaucoup de petites griffes très ramifiées, fines, et une pluie d'embruns
  lace: {
    id: 'lace',
    name: 'Dentelle',
    consts: [...BASE, ...CLUSTER, ['lv', '1 + round(1.4 * ram)'], ['fn', '3 + round(ram)']],
    bricks: [
      // l'artère : une bordure continue le long de la crête, d'épaisseur irrégulière, d'où partent les langues
      {
        band: {
          n: 'max(12, round((tot - s0) / (F * 0.08)))',
          s: 's0 + (tot - s0) * k / N',
          vars: [
            ['th', 'F * 0.5 * (0.2 + 0.8 * w) * (0.75 + 0.3 * sin(s / (F * 0.9) + ph1) + 0.15 * sin(s / (F * 0.33) + ph2))'],
            ['dn', 'min(F * 0.35 * 0.5, room * 0.8) * (0.2 + 0.8 * w)'],
          ],
          a: ['px + nx * th', 'py + ny * th'],
          b: ['px - nx * dn', 'py - ny * dn'],
        },
      },
      // son dessous dans la seconde teinte
      {
        band: {
          shade: true,
          n: 'max(12, round((tot - s0) / (F * 0.08)))',
          s: 's0 + (tot - s0) * k / N',
          vars: [
            ['th', 'F * 0.5 * (0.2 + 0.8 * w) * (0.75 + 0.3 * sin(s / (F * 0.9) + ph1) + 0.15 * sin(s / (F * 0.33) + ph2))'],
            ['dn', 'min(F * 0.35 * 0.5, room * 0.8) * (0.2 + 0.8 * w)'],
          ],
          a: ['px - nx * dn * 0.1', 'py - ny * dn * 0.1'],
          b: ['px - nx * dn', 'py - ny * dn'],
        },
      },
      {
        along: {
          from: 's0',
          vars: [
            ['env', envOf],
            ['len', 'F * (0.8 + 1.3 * pow(rnd, 1.3)) * (0.35 + 0.75 * w) * (0.5 + 0.8 * env) * (1 + roll * 0.8 * pow(s / tot, 1.5))'],
            ['wid', 'len * (0.15 + 0.15 * pow(rnd, 0.7))'],
          ],
          pattern: 'rameau',
          args: { len: 'len', wid: 'wid', bend: '(0.15 + roll * 0.8 * pow(s / tot, 1.3)) * (0.85 + 0.3 * rw)', flick: '(0.25 + 0.35 * rnd) * (1 - 0.6 * roll * s / tot)', side: 1, lvl: '(rw < 0.2 + 0.8 * w) * lv', fan: 'fn - (rnd < 0.5)', tilt: '0.45 + 0.3 * rw - roll * 0.9 * s / tot', spread: 0.75, sharp: 0.35 },
          step: stepOf('(wid * 1.15 + F * 0.06)'),
        },
      },
      { at: { s: 'tot * 0.97', pattern: 'rameau', args: { len: 'F * 1.6', wid: 'F * 0.45', bend: '0.3 + 0.7 * roll', flick: '0.45 - 0.25 * roll', side: 1, lvl: 'lv', fan: 'fn', tilt: '0.7 - 0.4 * roll', spread: 0.8, sharp: 0.35 } } },
      {
        at: {
          n: 'round(14 + 40 * foamS)',
          s: 's0 + (tot - s0) * pow(rnd, 0.4)',
          vars: [
            ['far', 'pow(rw, 1.3)'],
            ['dist', 'F * (1.2 + 2.6 * far)'],
            ['fwd', '(rw - 0.15) * F * 2 * far'],
            ['r', 'max(0.003, F * (0.03 + 0.07 * rnd) * (1 - 0.6 * far))'],
          ],
          pattern: 'embrun',
          args: { dist: 'dist', fwd: 'fwd', r: 'r' },
        },
      },
    ],
  },
  // mousseuse : une bordure gonflée, trouée de bulles, avec quelques bulles détachées
  froth: {
    id: 'froth',
    name: 'Mousseuse',
    consts: [...BASE, ['lam', 'F * 0.55'], ['nb', 'round(8 + 30 * foamS)']],
    bricks: [
      {
        band: {
          n: 'max(12, round((tot - s0) / (F * 0.08)))',
          s: 's0 + (tot - s0) * k / N',
          vars: [
            ['f', 'frac(s / lam)'],
            ['puff', 'sqrt(max(0, 1 - (2 * f - 1) ** 2))'],
            ['th', 'F * (0.35 + 0.45 * puff) * (0.35 + 0.65 * w)'],
            ['dn', 'min(F * 0.45, room * 0.9) * (0.3 + 0.7 * w)'],
          ],
          a: ['px + nx * th', 'py + ny * th'],
          b: ['px - nx * dn', 'py - ny * dn'],
        },
      },
      { at: { s: 'tot', pattern: 'boule', args: { lift: 0, r: 'F * 0.55' } } },
      {
        at: {
          n: 'nb',
          s: 's0 + (tot - s0) * pow(rnd, 0.6)',
          vars: [
            ['off', '(rw - 0.35) * F * 0.6'],
            ['r', 'F * (0.05 + 0.1 * rnd)'],
          ],
          pattern: 'trou',
          args: { off: 'off', r: 'r' },
        },
      },
      {
        at: {
          n: 'round(nb / 2)',
          s: 's0 + (tot - s0) * pow(rnd, 0.5)',
          vars: [
            ['dist', 'F * (0.9 + 1.4 * rw)'],
            ['r', 'F * (0.06 + 0.12 * rnd)'],
          ],
          pattern: 'bulle',
          args: { dist: 'dist', fwd: 0, r: 'r' },
        },
      },
    ],
  },
};

/** Les trois écumes ramifiées, choisies par le potard Modèle de l'élément Écume (0..1). */
export const FOAM_MODELS = [
  ['claws', 'Griffes'],
  ['talons', 'Serres'],
  ['lace', 'Dentelle'],
] as const;
export const foamModelOf = (v: number) => FOAM_MODELS[Math.min(2, Math.max(0, Math.floor(v * 3)))]!;
