import { useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

/**
 * Barillet de sélection : doigt posé sur un cercle de choix (teinte, lettre, type de forme), les choix
 * se déploient en arc de cercle autour de lui, du côté de l'écran où il y a de la place (un bouton en haut
 * à droite s'ouvre vers la gauche et le bas). Le choix en cours est dans la loupe, au milieu de l'arc.
 * Tourner le doigt autour du cercle fait tourner le barillet comme un potard : sens des aiguilles d'une
 * montre = suivant. Toucher sans glisser passe au suivant.
 *
 * Le défilement suit le chemin du doigt le long du tour (en pixels), pas l'angle : un même geste fait le même nombre
 * de crans que le doigt soit sur la bande, plus loin ou plus près du cercle. Sur la bande, les choix suivent le
 * doigt. Seul le barillet se redessine pendant le geste (pas l'écran qui le porte), une fois par image au plus.
 */

/** Où le barillet s'ouvre : centre et taille du cercle tenu, direction du milieu de l'arc, rayon et ouverture. */
export type BarrelAt = { cx: number; cy: number; d: number; mid: number; span: number; r: number };

/** Place continue sous la loupe pendant le geste, que le barillet ouvert écoute sans redessiner l'écran qui le porte. */
export type BarrelLive = { pos: number; subs: Set<(pos: number) => void> };
/** Le barillet ouvert : où il s'ouvre, et la place sous la loupe (`pos` = au moment où on lit). */
export type BarrelOpen = { at: BarrelAt; live: BarrelLive; pos: number };

const DEG = Math.PI / 180;
/** Marge gardée au bord de l'écran. */
const EDGE = 8;
/** Écart entre deux choix sur l'arc, en plus de leur taille. */
const GAP = 8;

/** Taille de la loupe (le choix en cours) pour un cercle de diamètre d. */
const lensOf = (d: number) => d + 10;
/** Rayon de l'arc : la loupe passe à côté du cercle tenu sans le toucher, et assez loin pour que le doigt ne la cache pas. */
const radiusOf = (d: number, item: number) => d / 2 + lensOf(d) / 2 + Math.max(34, item * 1.1);

/** Place le long de l'arc (px depuis la loupe) d'un choix situé à t crans de la loupe : la loupe, plus large, écarte ses voisins. */
function along(t: number, item: number, lens: number) {
  const k = Math.max(-1, Math.min(1, t));
  return t * (item + GAP) + k * (lens - item) / 2;
}

/**
 * Direction et ouverture de l'arc : vers la place libre (les quatre distances aux bords pèsent), puis on tourne
 * et on referme l'éventail jusqu'à ce que tout l'arc (et la loupe) tienne dans l'écran.
 */
export function aimBarrel(cx: number, cy: number, d: number, item: number): BarrelAt {
  const W = window.innerWidth;
  const H = window.innerHeight;
  const r = radiusOf(d, item);
  const ext = r + lensOf(d) / 2 + EDGE;
  const vx = W - cx - cx;
  const vy = H - cy - cy;
  const base = Math.hypot(vx, vy) < 1 ? -Math.PI / 2 : Math.atan2(vy, vx);
  // marge la plus faible au bord pour un arc donné (négative : il déborde)
  const slack = (mid: number, span: number) => {
    let m = Infinity;
    for (let s = -span / 2; s <= span / 2 + 1e-6; s += span / 12) {
      const a = mid + s;
      const x = cx + ext * Math.cos(a);
      const y = cy + ext * Math.sin(a);
      m = Math.min(m, x, W - x, y, H - y);
    }
    return m;
  };
  let best: { mid: number; span: number; m: number } | null = null;
  for (const span of [180, 150, 120, 90].map((s) => s * DEG)) {
    for (let o = 0; o <= 90; o += 10) {
      for (const sg of o ? [1, -1] : [1]) {
        const mid = base + sg * o * DEG;
        const m = slack(mid, span);
        if (m >= 0) return { cx, cy, d, mid, span, r };
        if (!best || m > best.m) best = { mid, span, m };
      }
    }
  }
  return { cx, cy, d, mid: best!.mid, span: best!.span, r };
}

/**
 * Geste du barillet sur un bouton : renvoie les gestionnaires à poser sur le bouton, l'état ouvert (ou null)
 * et la place continue sous la loupe pendant le geste (pour que le barillet glisse sans à-coups).
 * `value` = −1 quand rien ne correspond : le barillet se cale alors sur le premier.
 * `lazy` (ms) : pour un choix coûteux à calculer (une forme complexe), rien n'est appliqué au passage ; le choix
 * sous la loupe s'applique quand le doigt s'y arrête ce temps-là, ou au lâcher. 0 = appliqué à chaque cran.
 */
export function useBarrel(n: number, value: number, onPick: (i: number) => void, item: number, wrap = false, lazy = 0) {
  const pick = useRef(onPick);
  pick.current = onPick;
  const cur = useRef(value);
  cur.current = value;
  const drag = useRef<{ id: number; at: BarrelAt; pos: number; p0: number; prev: { x: number; y: number } | null; moved: boolean; raf: number } | null>(null);
  const live = useRef<BarrelLive>({ pos: 0, subs: new Set() });
  const [open, setOpen] = useState<{ at: BarrelAt; live: BarrelLive } | null>(null);
  // la place sous la loupe va au barillet ouvert une fois par image
  const show = () => {
    const d = drag.current;
    if (d) d.raf = 0;
    live.current.subs.forEach((f) => f(live.current.pos));
  };
  const go = (k: number) => {
    if (!n) return;
    const c = Math.max(0, Math.min(n - 1, k));
    if (c !== cur.current) {
      cur.current = c;
      pick.current(c);
    }
  };
  const next = () => n && go(cur.current < 0 ? 0 : (cur.current + 1) % n);
  // choix en attente (mode `lazy`) : appliqué si le doigt s'arrête dessus
  const wait = useRef<{ i: number; t: number } | null>(null);
  // réglage retiré pendant l'attente (onglet changé d'un autre doigt) : le choix en attente ne s'applique plus
  useEffect(() => () => {
    if (wait.current) clearTimeout(wait.current.t);
    wait.current = null;
  }, []);
  const hold = (i: number) => {
    if (!lazy) return go(i);
    if (wait.current?.i === i) return;
    if (wait.current) clearTimeout(wait.current.t);
    wait.current = i === cur.current ? null : { i, t: window.setTimeout(() => ((wait.current = null), go(i)), lazy) };
  };
  const end = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    drag.current = null;
    if (d.raf) cancelAnimationFrame(d.raf);
    if (wait.current) clearTimeout(wait.current.t);
    wait.current = null;
    setOpen(null);
    if (!d.moved && e.type === 'pointerup') next();
    // lâché : le choix sous la loupe s'applique (sauf geste annulé)
    else if (d.moved && e.type !== 'pointercancel') go(Math.round(d.pos));
  };
  const bind = {
    onPointerDown: (e: React.PointerEvent<HTMLElement>) => {
      if (e.button || !n) return;
      e.currentTarget.setPointerCapture(e.pointerId);
      const r = e.currentTarget.getBoundingClientRect();
      const at = aimBarrel(r.left + r.width / 2, r.top + r.height / 2, r.width, item);
      const pos = Math.max(0, cur.current);
      drag.current = { id: e.pointerId, at, pos, p0: pos, prev: null, moved: false, raf: 0 };
      live.current = { pos, subs: new Set() };
      setOpen({ at, live: live.current });
    },
    onPointerMove: (e: React.PointerEvent<HTMLElement>) => {
      const d = drag.current;
      if (!d || d.id !== e.pointerId) return;
      // tous les points du doigt depuis le dernier événement (un écran chargé en regroupe plusieurs)
      const pts = (e.nativeEvent.getCoalescedEvents?.() ?? []).map((c) => ({ x: c.clientX, y: c.clientY }));
      if (!pts.length) pts.push({ x: e.clientX, y: e.clientY });
      const dead = Math.max(12, d.at.d * 0.3);
      for (const q of pts) {
        const dx = q.x - d.at.cx;
        const dy = q.y - d.at.cy;
        // près du centre le sens du tour n'a pas de sens : on attend que le doigt s'en écarte
        if (Math.hypot(dx, dy) < dead) {
          d.prev = null;
          continue;
        }
        // un doigt qui s'éloigne nettement n'est plus un toucher, même sans avoir tourné
        if (Math.hypot(dx, dy) > d.at.d) d.moved = true;
        if (d.prev) {
          // le chemin parcouru dans le sens du tour (sens des aiguilles d'une montre > 0), quelle que soit la distance au centre
          const ux = (q.x + d.prev.x) / 2 - d.at.cx;
          const uy = (q.y + d.prev.y) / 2 - d.at.cy;
          const ul = Math.hypot(ux, uy) || 1;
          const ds = ((q.y - d.prev.y) * ux - (q.x - d.prev.x) * uy) / ul;
          // un écart de deux choix le long du tour fait un cran ; aux bouts le barillet bute (revenir repart aussitôt)
          d.pos = Math.max(-0.45, Math.min(n - 0.55, d.pos + ds / (item + GAP)));
          // un doigt qui bouge à peine reste un toucher (passe au suivant au lâcher)
          if (Math.abs(d.pos - d.p0) > 0.3) d.moved = true;
        }
        d.prev = q;
      }
      if (!d.moved) return;
      hold(Math.round(d.pos));
      live.current.pos = d.pos;
      if (!d.raf) d.raf = requestAnimationFrame(show);
    },
    onPointerUp: end,
    onPointerCancel: end,
    onLostPointerCapture: end,
    onKeyDown: (e: React.KeyboardEvent) => {
      // la teinte fait le tour de la palette au clavier ; les autres s'arrêtent aux bouts
      const k = (s: number) => go(wrap ? (((cur.current + s) % n) + n) % n : cur.current + s);
      if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') k(-1);
      else if (e.key === 'ArrowRight' || e.key === 'ArrowUp') k(1);
      else if (e.key === 'Enter' || e.key === ' ') next();
      else return;
      e.preventDefault();
    },
    onContextMenu: (e: React.MouseEvent) => e.preventDefault(),
  };
  // `pos` se lit au rendu ; le barillet ouvert, lui, suit la place à chaque image
  const opened: BarrelOpen | null = open ? { ...open, pos: live.current.pos } : null;
  return { bind, open: opened, held: !!open };
}

/**
 * Le barillet ouvert : la bande en arc, les choix posés dessus (celui sous la loupe grossit) et le nom du choix.
 * `render(i)` dessine le choix i ; `className` règle la taille et l'allure des choix selon le réglage.
 */
export function Barrel({ open, n, value, item, render, name, className }: {
  open: BarrelOpen;
  n: number;
  value: number;
  item: number;
  render: (i: number) => ReactNode;
  /** Le nom à montrer : fixe, ou celui du choix `i` sous la loupe. */
  name: ReactNode | ((i: number) => ReactNode);
  className?: string;
}) {
  const { at } = open;
  const [pos, setPos] = useState(open.live.pos);
  useEffect(() => {
    const f = (p: number) => setPos(p);
    open.live.subs.add(f);
    setPos(open.live.pos);
    return () => void open.live.subs.delete(f);
  }, [open.live]);
  const lens = lensOf(at.d);
  const half = at.span / 2;
  const pt = (a: number, r = at.r) => [at.cx + r * Math.cos(a), at.cy + r * Math.sin(a)] as const;
  // la bande : un arc épais aux bouts ronds, de l'ouverture choisie
  const [x0, y0] = pt(at.mid - half);
  const [x1, y1] = pt(at.mid + half);
  const band = `M${x0} ${y0} A${at.r} ${at.r} 0 ${at.span > Math.PI ? 1 : 0} 1 ${x1} ${y1}`;
  const [lx, ly] = pt(at.mid);
  // le nom, au-delà de la loupe dans la même direction, gardé dans l'écran
  const far = at.r + lens / 2 + 16;
  const W = window.innerWidth;
  const H = window.innerHeight;
  const nx = Math.max(60, Math.min(W - 60, at.cx + far * Math.cos(at.mid)));
  const ny = Math.max(14, Math.min(H - 14, at.cy + far * Math.sin(at.mid)));
  const items: ReactNode[] = [];
  for (let i = 0; i < n; i++) {
    const t = i - pos;
    // sens des aiguilles d'une montre = suivant : les choix d'après attendent dans l'autre sens
    const a = at.mid - along(t, item, lens) / at.r;
    const off = Math.abs(a - at.mid);
    if (off > half + 12 * DEG) continue;
    const fade = Math.max(0, Math.min(1, (half + 4 * DEG - off) / (14 * DEG)));
    const grow = 1 + (lens / item - 1) * 0.82 * Math.max(0, 1 - Math.abs(t));
    const [x, y] = pt(a);
    items.push(
      <span key={i} className={`br-it ${i === value ? 'on' : ''}`} style={{ left: x, top: y, width: item, height: item, opacity: fade, transform: `translate(-50%, -50%) scale(${grow})` }}>
        {render(i)}
      </span>,
    );
  }
  return createPortal(
    <div className={`barrel ${className ?? ''}`} aria-hidden>
      <svg className="br-band" width={W} height={H} viewBox={`0 0 ${W} ${H}`}>
        <path d={band} className="br-edge" strokeWidth={item + 14} />
        <path d={band} className="br-fill" strokeWidth={item + 12} />
        <line x1={at.cx} y1={at.cy} x2={lx} y2={ly} className="br-axle" />
      </svg>
      <span className="br-lens" style={{ left: lx, top: ly, width: lens, height: lens }} />
      {items}
      <b className="br-name" style={{ left: nx, top: ny }}>{typeof name === 'function' ? name(Math.max(0, Math.min(n - 1, Math.round(pos)))) : name}</b>
    </div>,
    document.body,
  );
}
