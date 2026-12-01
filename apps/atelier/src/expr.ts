/**
 * Petites expressions de calcul pour les patterns (pattern.ts) : des formules écrites en texte,
 * enregistrables, sans `eval` ni code libre. Nombres, variables, + - * / **, comparaisons (1 ou 0),
 * && || (court-circuités), - unaire, parenthèses, et une liste fermée de fonctions.
 *
 * Aléa : `rnd` tire dans la suite des formes (orientation, échelle), `rw` dans celle des déformations.
 * Chaque mention tire un nombre, dans l'ordre de lecture de gauche à droite (comme en JavaScript) :
 * une formule recopiée d'un ancien générateur tire donc ses nombres dans le même ordre et donne
 * exactement le même résultat.
 */

export type Vars = Record<string, number>;
export interface Draws {
  rnd: () => number;
  rw: () => number;
  /** Fonctions propres au contexte (points d'un chemin déjà tracé…). */
  fn?: Record<string, (...a: number[]) => number>;
}
export type Expr = string | number;
type Fn = (v: Vars, d: Draws) => number;

const frac = (x: number) => x - Math.floor(x);
const FUNCS: Record<string, (...a: number[]) => number> = {
  pow: Math.pow,
  sqrt: Math.sqrt,
  min: Math.min,
  max: Math.max,
  abs: Math.abs,
  floor: Math.floor,
  round: Math.round,
  cos: Math.cos,
  sin: Math.sin,
  atan2: Math.atan2,
  hypot: Math.hypot,
  frac,
  clamp01: (x: number) => Math.max(0, Math.min(1, x)),
  /** clamp(x, lo, hi) : x ramené entre lo et hi (0 et 1 par défaut). */
  clamp: (x: number, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, x)),
  /** mix(a, b, k) : de a (k = 0) à b (k = 1). */
  mix: (a: number, b: number, k: number) => a + (b - a) * k,
  /** smooth(x) : de 0 à 1 en douceur sur [0, 1]. */
  smooth: (x: number) => {
    const t = Math.max(0, Math.min(1, x));
    return t * t * (3 - 2 * t);
  },
  /** bell(x) : cloche, 0 aux bords de [0, 1], 1 au milieu. */
  bell: (x: number) => Math.sin(Math.PI * Math.max(0, Math.min(1, x))),
  /** wave(x, k) : ondulation irrégulière et continue entre −1 et 1 le long de x ; `k` (une graine, un rang) en change le dessin. */
  wave: (x: number, k = 0) => {
    const h = (n: number) => frac(Math.sin(n * 127.1 + k * 311.7) * 43758.5453);
    return 0.55 * Math.sin(2 * Math.PI * ((1.3 + 1.4 * h(1)) * x + h(2))) + 0.45 * Math.sin(2 * Math.PI * ((3.1 + 2.2 * h(3)) * x + h(4)));
  },
};
const CONSTS: Record<string, number> = { PI: Math.PI };

type Tok = { k: 'num'; v: number } | { k: 'id'; v: string } | { k: 'op'; v: string };
function lex(src: string): Tok[] {
  const out: Tok[] = [];
  let i = 0;
  while (i < src.length) {
    const c = src[i]!;
    if (/\s/.test(c)) {
      i++;
      continue;
    }
    const num = /^(\d+\.?\d*(e[+-]?\d+)?|\.\d+(e[+-]?\d+)?)/i.exec(src.slice(i));
    if (num) {
      out.push({ k: 'num', v: Number(num[0]) });
      i += num[0].length;
      continue;
    }
    const id = /^[A-Za-z_][A-Za-z0-9_]*/.exec(src.slice(i));
    if (id) {
      out.push({ k: 'id', v: id[0] });
      i += id[0].length;
      continue;
    }
    const op = /^(\*\*|<=|>=|==|!=|&&|\|\||[-+*/<>(),])/.exec(src.slice(i));
    if (!op) throw new Error(`expression : caractère inattendu « ${c} » dans « ${src} »`);
    out.push({ k: 'op', v: op[0] });
    i += op[0].length;
  }
  return out;
}

/** Analyse et compile une expression. Lève une erreur si elle est mal formée. */
function compile(src: string): Fn {
  const t = lex(src);
  let i = 0;
  const peek = (v: string) => t[i]?.k === 'op' && t[i]!.v === v;
  const take = (v: string) => {
    if (!peek(v)) throw new Error(`expression : « ${v} » attendu dans « ${src} »`);
    i++;
  };
  // précédences : || < && < comparaison < + - < * / < unaire < **
  const or = (): Fn => {
    let a = and();
    while (peek('||')) {
      i++;
      const [l, r] = [a, and()];
      a = (v, d) => (l(v, d) || r(v, d) ? 1 : 0);
    }
    return a;
  };
  const and = (): Fn => {
    let a = cmp();
    while (peek('&&')) {
      i++;
      const [l, r] = [a, cmp()];
      a = (v, d) => (l(v, d) && r(v, d) ? 1 : 0);
    }
    return a;
  };
  const cmp = (): Fn => {
    let a = add();
    for (;;) {
      const op = ['<', '>', '<=', '>=', '==', '!='].find((o) => peek(o));
      if (!op) return a;
      i++;
      const [l, r] = [a, add()];
      a =
        op === '<'
          ? (v, d) => +(l(v, d) < r(v, d))
          : op === '>'
            ? (v, d) => +(l(v, d) > r(v, d))
            : op === '<='
              ? (v, d) => +(l(v, d) <= r(v, d))
              : op === '>='
                ? (v, d) => +(l(v, d) >= r(v, d))
                : op === '=='
                  ? (v, d) => +(l(v, d) === r(v, d))
                  : (v, d) => +(l(v, d) !== r(v, d));
    }
  };
  const add = (): Fn => {
    let a = mul();
    while (peek('+') || peek('-')) {
      const op = t[i++]!.v;
      const [l, r] = [a, mul()];
      a = op === '+' ? (v, d) => l(v, d) + r(v, d) : (v, d) => l(v, d) - r(v, d);
    }
    return a;
  };
  const mul = (): Fn => {
    let a = unary();
    while (peek('*') || peek('/')) {
      const op = t[i++]!.v;
      const [l, r] = [a, unary()];
      a = op === '*' ? (v, d) => l(v, d) * r(v, d) : (v, d) => l(v, d) / r(v, d);
    }
    return a;
  };
  const unary = (): Fn => {
    if (peek('-')) {
      i++;
      const a = unary();
      return (v, d) => -a(v, d);
    }
    return power();
  };
  const power = (): Fn => {
    const a = atom();
    if (peek('**')) {
      i++;
      const b = unary();
      return (v, d) => a(v, d) ** b(v, d);
    }
    return a;
  };
  const atom = (): Fn => {
    const k = t[i++];
    if (!k) throw new Error(`expression incomplète : « ${src} »`);
    if (k.k === 'num') {
      const n = k.v;
      return () => n;
    }
    if (k.k === 'op') {
      if (k.v !== '(') throw new Error(`expression : « ${k.v} » inattendu dans « ${src} »`);
      const a = or();
      take(')');
      return a;
    }
    const name = k.v;
    if (peek('(')) {
      i++;
      const args: Fn[] = [];
      if (!peek(')')) {
        args.push(or());
        while (peek(',')) {
          i++;
          args.push(or());
        }
      }
      take(')');
      const f = FUNCS[name];
      if (f) return (v, d) => f(...args.map((a) => a(v, d)));
      return (v, d) => {
        const g = d.fn?.[name];
        if (!g) throw new Error(`expression : fonction inconnue « ${name} »`);
        return g(...args.map((a) => a(v, d)));
      };
    }
    if (name === 'rnd') return (_, d) => d.rnd();
    if (name === 'rw') return (_, d) => d.rw();
    if (name in CONSTS) {
      const c = CONSTS[name]!;
      return () => c;
    }
    return (v) => {
      const x = v[name];
      if (x === undefined) throw new Error(`expression : variable inconnue « ${name} » dans « ${src} »`);
      return x;
    };
  };
  const f = or();
  if (i < t.length) throw new Error(`expression : reste inattendu dans « ${src} »`);
  return f;
}

const cache = new Map<string, Fn>();
/** Évalue une expression (compilée une fois, gardée en cache). */
export function evaluate(e: Expr, v: Vars, d: Draws): number {
  if (typeof e === 'number') return e;
  let f = cache.get(e);
  if (!f) {
    f = compile(e);
    cache.set(e, f);
  }
  return f(v, d);
}
/** Vérifie qu'une expression se lit (sans l'évaluer). */
export function checkExpr(e: Expr): void {
  if (typeof e === 'string') compile(e);
}
