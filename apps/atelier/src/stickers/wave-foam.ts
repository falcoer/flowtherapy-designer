import type { ModuleDef, PatternDef, Registry } from '../pattern';

/**
 * L'écume de la vague décrite en patterns (pattern.ts) : un module par style, des patterns partagés.
 * Ces descriptions remplacent le code de `foamOfLegacy` (wave.ts), à résultat identique (même suite
 * aléatoire, mêmes formules, dans le même ordre). Variables du repère : px py, dx dy (sens de la
 * crête), nx ny (vers le haut de l'eau), w (part de lèvre libre), room (épaisseur d'eau dessous).
 * Réglages lus : foamS, volT, volN, h (hauteur de la vague × part d'écume).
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
};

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
