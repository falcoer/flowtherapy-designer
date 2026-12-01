/**
 * Expressions du langage de formes : un petit calcul sans effet de bord (nombres, + − × ÷ ^, parenthèses, quelques fonctions),
 * compilé une fois en fonction. Une description de forme venue de l'extérieur ne peut rien faire d'autre que calculer :
 * ni boucle, ni accès à quoi que ce soit hors des variables qu'on lui donne.
 */
export type Expr = number | string;
export type Env = Record<string, number>;
type Fn = (e: Env) => number;

const FUNCS: Record<string, (...a: number[]) => number> = {
  sin: Math.sin,
  cos: Math.cos,
  abs: Math.abs,
  sqrt: (x) => Math.sqrt(Math.max(0, x)),
  floor: Math.floor,
  round: Math.round,
  min: Math.min,
  max: Math.max,
  pow: (x, y) => Math.pow(Math.max(0, x), y),
  /** mix(a, b, k) : de a (k = 0) à b (k = 1). */
  mix: (a, b, k) => a + (b - a) * k,
  clamp: (x, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, x)),
  /** smooth(x) : 0 → 1 en douceur sur [0, 1]. */
  smooth: (x) => {
    const t = Math.max(0, Math.min(1, x));
    return t * t * (3 - 2 * t);
  },
  /** bell(x) : cloche, 0 aux bords de [0, 1], 1 au milieu. */
  bell: (x) => Math.sin(Math.PI * Math.max(0, Math.min(1, x))),
  /** wave(x, k) : ondulation irrégulière et continue entre −1 et 1 le long de x ; `k` (la graine, un rang…) en change le dessin. */
  wave: (x, k = 0) => {
    const h = (n: number) => {
      const v = Math.sin(n * 127.1 + k * 311.7) * 43758.5453;
      return v - Math.floor(v);
    };
    return 0.55 * Math.sin(2 * Math.PI * ((1.3 + 1.4 * h(1)) * x + h(2))) + 0.45 * Math.sin(2 * Math.PI * ((3.1 + 2.2 * h(3)) * x + h(4)));
  },
};
const CONSTS: Record<string, number> = { pi: Math.PI };

const cache = new Map<string, Fn>();

/** Compile une expression. Une faute d'écriture lève une erreur qui dit où. */
export function compile(src: Expr): Fn {
  if (typeof src === 'number') return () => src;
  let f = cache.get(src);
  if (f) return f;
  const toks = src.match(/\s*(\d+\.?\d*|\.\d+|[A-Za-z_]\w*|[-+*/^(),])/gy)?.map((t) => t.trim()) ?? [];
  if (toks.join('').length !== src.replace(/\s+/g, '').length) throw new Error(`Expression illisible : « ${src} »`);
  let k = 0;
  const peek = () => toks[k];
  const eat = (t?: string) => {
    if (t !== undefined && toks[k] !== t) throw new Error(`« ${t} » attendu dans « ${src} »`);
    return toks[k++]!;
  };
  const atom = (): Fn => {
    const t = eat();
    if (t === undefined) throw new Error(`Expression incomplète : « ${src} »`);
    if (t === '(') {
      const e = sum();
      eat(')');
      return e;
    }
    if (t === '-') {
      const e = power();
      return (env) => -e(env);
    }
    if (/^[\d.]/.test(t)) {
      const v = Number(t);
      return () => v;
    }
    if (/^[A-Za-z_]/.test(t)) {
      if (peek() === '(') {
        const fn = FUNCS[t];
        if (!fn) throw new Error(`Fonction inconnue « ${t} » dans « ${src} »`);
        eat('(');
        const args: Fn[] = [];
        if (peek() !== ')') {
          args.push(sum());
          while (peek() === ',') {
            eat(',');
            args.push(sum());
          }
        }
        eat(')');
        return (env) => fn(...args.map((a) => a(env)));
      }
      if (t in CONSTS) return () => CONSTS[t]!;
      return (env) => env[t] ?? 0;
    }
    throw new Error(`« ${t} » inattendu dans « ${src} »`);
  };
  const power = (): Fn => {
    const a = atom();
    if (peek() === '^') {
      eat('^');
      const b = power();
      return (env) => Math.pow(Math.max(0, a(env)), b(env));
    }
    return a;
  };
  const product = (): Fn => {
    let a = power();
    while (peek() === '*' || peek() === '/') {
      const op = eat();
      const [l, r] = [a, power()];
      a = op === '*' ? (env) => l(env) * r(env) : (env) => l(env) / (r(env) || 1e-9);
    }
    return a;
  };
  const sum = (): Fn => {
    let a = product();
    while (peek() === '+' || peek() === '-') {
      const op = eat();
      const [l, r] = [a, product()];
      a = op === '+' ? (env) => l(env) + r(env) : (env) => l(env) - r(env);
    }
    return a;
  };
  f = sum();
  if (k < toks.length) throw new Error(`« ${toks[k]} » en trop dans « ${src} »`);
  const g = f;
  const safe: Fn = (env) => {
    const v = g(env);
    return Number.isFinite(v) ? v : 0;
  };
  if (cache.size > 2000) cache.clear();
  cache.set(src, safe);
  return safe;
}

/** Valeur d'une expression. Une faute d'écriture ne casse pas la forme : elle donne la valeur par défaut (`compile` sert à la signaler). */
export function evalExpr(src: Expr | undefined, env: Env, def = 0): number {
  if (src === undefined) return def;
  try {
    return compile(src)(env);
  } catch {
    return def;
  }
}
