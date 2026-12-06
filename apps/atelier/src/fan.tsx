/**
 * Éventail : une barre qui se déploie depuis le bouton de sélection, chaque élément arrivant l'un
 * après l'autre. Un toucher sur un élément le choisit et referme. Au-delà de 8 éléments, la barre
 * défile (doigt, molette ou trackpad) et s'ouvre sur l'élément choisi. Quand les éléments portent une
 * famille, l'éventail les range en lignes, une par famille, son nom en tête : tout se voit d'un coup.
 */
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';

export interface FanItem {
  key: string;
  icon: ReactNode;
  label: string;
  hint?: string;
  on?: boolean;
  /** Famille : les éléments d'une même famille partagent une ligne. */
  group?: string;
  /** Second niveau, plus précis : rangé en rangée sous la colonne du premier niveau. */
  row?: boolean;
  /** Choisir cet élément laisse l'éventail ouvert (il se referme au choix du second niveau). */
  stay?: boolean;
  /** Choisir cet élément laisse l'éventail ouvert, sans outil retenu : le second niveau s'encadre et attend le choix. */
  ask?: boolean;
}

/** La barre seule ; `dir` : côté vers lequel elle s'ouvre. */
export function Fan({ items, onPick, dir, style, toolsLabel, asking }: { items: FanItem[]; onPick: (key: string) => void; dir: 'left' | 'right'; style?: CSSProperties; toolsLabel?: string; asking?: boolean }) {
  // avec un second niveau (`toolsLabel`), la boîte garde toujours la même forme : sans outil à choisir, la rangée reste là, vide
  const stacked = !!toolsLabel || items.some((it) => it.row);
  const groups = !stacked && items.some((it) => it.group) ? [...new Set(items.map((it) => it.group ?? ''))] : null;
  const scroll = !stacked && !groups && items.length > 8;
  const ref = useRef<HTMLDivElement>(null);
  const first = items.filter((it) => !it.row);
  const heads = [...new Set(first.map((it) => it.group ?? ''))];
  /** Les familles ne tiennent pas toutes dans la largeur utile (téléphone) : une seule à la fois, les titres défilent au-dessus. */
  const [paged, setPaged] = useState(false);
  const [fam, setFam] = useState(() => Math.max(0, heads.indexOf(first.find((it) => it.on)?.group ?? heads[0])));
  const pages = useRef<HTMLDivElement>(null);
  const tabs = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (!stacked || paged || heads.length < 2) return;
    const col = ref.current?.querySelector<HTMLElement>('.fan-col');
    if (col && col.scrollWidth > col.clientWidth + 2) setPaged(true);
  });
  // ouvre sur la famille de l'élément choisi
  useLayoutEffect(() => {
    if (!paged) return;
    const p = pages.current?.children[fam] as HTMLElement | undefined;
    if (p && pages.current) pages.current.scrollLeft = p.offsetLeft;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [paged]);
  // le titre de la famille montrée reste en vue dans la bande des titres
  useEffect(() => {
    const t = tabs.current?.children[fam] as HTMLElement | undefined;
    const bar = tabs.current;
    if (t && bar) bar.scrollTo({ left: t.offsetLeft - (bar.clientWidth - t.offsetWidth) / 2, behavior: 'smooth' });
  }, [fam, paged]);
  const showFam = (i: number) => {
    setFam(i);
    const p = pages.current?.children[i] as HTMLElement | undefined;
    if (p && pages.current) pages.current.scrollTo({ left: p.offsetLeft, behavior: 'smooth' });
  };
  useEffect(() => {
    const el = ref.current;
    if (!scroll || !el) return;
    // ouvre sur l'élément choisi
    const on = el.querySelector<HTMLElement>('.fan-item.on');
    if (on) el.scrollLeft = on.offsetLeft - el.clientWidth / 2 + on.offsetWidth / 2;
    // la molette verticale fait défiler la barre
    const wheel = (e: WheelEvent) => {
      if (Math.abs(e.deltaY) <= Math.abs(e.deltaX)) return;
      e.preventDefault();
      el.scrollLeft += e.deltaY;
    };
    el.addEventListener('wheel', wheel, { passive: false });
    return () => el.removeEventListener('wheel', wheel);
  }, [scroll]);
  const item = (it: FanItem, i: number, line = false) => (
    <button
      key={it.key}
      role="menuitemradio"
      aria-checked={!!it.on}
      className={`fan-item ${line ? 'line' : ''} ${it.on ? 'on' : ''}`}
      style={{ '--i': Math.min(i, 10) } as CSSProperties}
      title={it.hint ? `${it.label} : ${it.hint}` : it.label}
      onClick={() => onPick(it.key)}
    >
      <span className="fan-ico">{it.icon}</span>
      <small>{it.label}</small>
    </button>
  );
  if (stacked) {
    // deux niveaux : le premier en colonnes (une par famille, titre incliné à 45°), le second en rangée dessous, séparé
    return (
      <div ref={ref} className={`fan fan-${dir} fan-stacked ${paged ? 'paged' : ''}`} style={style} role="menu" onPointerDown={(e) => e.stopPropagation()}>
        {paged ? (
          <>
            <div ref={tabs} className="fan-tabs" role="tablist">
              {heads.map((g, i) => (
                <button key={g} role="tab" aria-selected={i === fam} className={`fan-tab ${i === fam ? 'on' : ''}`} onClick={() => showFam(i)}>
                  <span>{g}</span>
                </button>
              ))}
            </div>
            <div
              ref={pages}
              className="fan-pages"
              onScroll={(e) => {
                // glisser d'une famille à l'autre : le titre suit
                const el = e.currentTarget;
                const kids = [...el.children] as HTMLElement[];
                let best = 0;
                kids.forEach((k, i) => {
                  if (Math.abs(k.offsetLeft - el.scrollLeft) < Math.abs(kids[best].offsetLeft - el.scrollLeft)) best = i;
                });
                if (best !== fam) setFam(best);
              }}
            >
              {heads.map((g, r) => (
                <div key={g} className="fan-page" role="group" aria-label={g}>
                  <div className="fan-cells">{first.filter((it) => (it.group ?? '') === g).map((it, i) => item(it, r === fam ? i : 0))}</div>
                </div>
              ))}
            </div>
          </>
        ) : (
        <div className="fan-col">
          {heads.map((g, r) => (
            <div key={g} className="fan-fam" role="group" aria-label={g}>
              <span className="fan-head"><span>{g}</span></span>
              <div className="fan-cells">{first.filter((it) => (it.group ?? '') === g).map((it, i) => item(it, r + i))}</div>
            </div>
          ))}
        </div>
        )}
        <div className={`fan-tools ${asking ? 'ask' : ''}`} role="group" aria-label={toolsLabel ?? items.find((it) => it.row)?.group}>
          <span className="fan-head"><span>{toolsLabel ?? items.find((it) => it.row)?.group}</span></span>
          <div className="fan-trow">{items.filter((it) => it.row).map((it, i) => item(asking ? { ...it, on: false } : it, i))}</div>
        </div>
      </div>
    );
  }
  if (groups)
    return (
      <div ref={ref} className={`fan fan-${dir} fan-groups`} style={style} role="menu" onPointerDown={(e) => e.stopPropagation()}>
        {groups.map((g, r) => (
          <div key={g} className="fan-row" role="group" aria-label={g}>
            <span className="fan-group">{g}</span>
            {items.filter((it) => (it.group ?? '') === g).map((it, i) => item(it, r + i))}
          </div>
        ))}
      </div>
    );
  return (
    <div ref={ref} className={`fan fan-${dir} ${scroll ? 'fan-scroll' : ''}`} style={style} role="menu" onPointerDown={(e) => e.stopPropagation()}>
      {items.map((it, i) => item(it, i))}
    </div>
  );
}

/** Ferme quand on touche ailleurs que dans `keep`. */
export function useOutside(open: boolean, keep: Array<React.RefObject<HTMLElement | null>>, close: () => void) {
  const cb = useRef(close);
  cb.current = close;
  useEffect(() => {
    if (!open) return;
    const down = (e: PointerEvent) => {
      const t = e.target as Node;
      if (keep.some((r) => r.current?.contains(t))) return;
      cb.current();
    };
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && cb.current();
    // au tour suivant : le toucher qui ouvre ne referme pas
    const id = window.setTimeout(() => {
      window.addEventListener('pointerdown', down, true);
      window.addEventListener('keydown', esc);
    });
    return () => {
      clearTimeout(id);
      window.removeEventListener('pointerdown', down, true);
      window.removeEventListener('keydown', esc);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);
}

/**
 * Largeur utile pour un éventail ouvert depuis `b` : de sa barre jusqu'à la barre d'en face (ou les boutons des coins),
 * pour ne jamais passer sous l'une ou l'autre.
 */
function usefulWidth(b: HTMLElement, dir: 'left' | 'right') {
  const own = b.closest<HTMLElement>('.side') ?? b;
  const o = own.getBoundingClientRect();
  const W = window.innerWidth;
  const gap = 8;
  const root = b.closest('.atelier') ?? document;
  const others = [...root.querySelectorAll<HTMLElement>('.side, .corner-btn')]
    .filter((el) => el !== own && !own.contains(el))
    .map((el) => el.getBoundingClientRect())
    .filter((r) => r.width > 0 && r.height > 0);
  if (dir === 'left') {
    // s'ouvre vers la gauche : bornée par ce qui est collé au bord gauche
    const from = o.left - gap;
    const stop = Math.max(0, ...others.filter((r) => r.right <= o.left && r.left + r.width / 2 < W / 2).map((r) => r.right));
    return Math.max(160, Math.round(from - stop - gap));
  }
  const from = o.right + gap;
  const stop = Math.min(W, ...others.filter((r) => r.left >= o.right && r.left + r.width / 2 > W / 2).map((r) => r.left));
  return Math.max(160, Math.round(stop - gap - from));
}

/** Bouton de la barre latérale qui déploie son éventail vers la page. */
export function FanButton({ face, title, items, onPick, dir, className, active, onActivate, toolsLabel }: { toolsLabel?: string; face: ReactNode; title: string; items: FanItem[]; onPick: (key: string) => void; dir: 'left' | 'right'; className?: string; active?: boolean; onActivate?: () => void }) {
  const [open, setOpen] = useState<number | null>(null);
  /** Éventail en familles : décalé vers le haut et borné pour tenir dans l'écran, quel que soit l'endroit du bouton. */
  const [fit, setFit] = useState<CSSProperties | undefined>();
  const btn = useRef<HTMLButtonElement>(null);
  const fan = useRef<HTMLDivElement>(null);
  /** Un élément à outils vient d'être choisi : l'éventail reste ouvert, sans outil retenu, jusqu'au choix. */
  const [asking, setAsking] = useState(false);
  const shut = () => {
    setOpen(null);
    setAsking(false);
  };
  useOutside(open !== null, [btn, fan], shut);
  // la largeur utile est mesurée à l'ouverture : si l'écran change de largeur (rotation), l'éventail se replie
  useEffect(() => {
    if (open === null) return;
    const w0 = window.innerWidth;
    const resize = () => window.innerWidth !== w0 && shut();
    window.addEventListener('resize', resize);
    return () => window.removeEventListener('resize', resize);
  }, [open]);
  return (
    <>
      <button
        ref={btn}
        className={`btn small ${className ?? ''} ${open !== null ? 'on' : ''}`}
        title={title}
        aria-haspopup="menu"
        aria-expanded={open !== null}
        onClick={() => {
          const b = btn.current;
          // bouton d'un outil pas encore pris : le toucher prend l'outil et ouvre aussitôt son choix
          if (active === false) onActivate?.();
          setAsking(false);
          if (b && (open === null || active !== undefined)) {
            const w = usefulWidth(b, dir);
            const wide = { maxWidth: w, '--fan-w': `${w}px` } as CSSProperties;
            if (items.some((it) => it.group)) {
              const r = b.getBoundingClientRect();
              const H = window.innerHeight;
              const want = r.top + r.height / 2 - 34; // haut de l'éventail sans correction (translateY(-34px))
              const top = Math.max(56, Math.min(want, H - 48 - Math.min(360, H - 96))); // sous la barre du haut
              setFit({ ...wide, top: top - want, maxHeight: H - 48 - top });
            } else setFit(wide);
          } else setFit(undefined);
          // bouton d'outil (active défini) : toucher reprend l'outil courant et déploie son choix, qui se replie en touchant ailleurs
          setOpen(!b || (open !== null && active === undefined) ? null : b.offsetTop + b.offsetHeight / 2);
        }}
      >
        {face}
      </button>
      {open !== null && (
        <div ref={fan} className="fan-at" style={{ top: open }}>
          <Fan
            items={items}
            dir={dir}
            style={fit}
            toolsLabel={toolsLabel}
            asking={asking}
            onPick={(k) => {
              onPick(k);
              const it = items.find((x) => x.key === k);
              if (it?.ask) setAsking(true);
              else if (!it?.stay) shut();
            }}
          />
        </div>
      )}
    </>
  );
}
