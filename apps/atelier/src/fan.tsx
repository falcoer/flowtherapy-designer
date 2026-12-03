/**
 * Éventail : une barre qui se déploie depuis le bouton de sélection, chaque élément arrivant l'un
 * après l'autre. Un toucher sur un élément le choisit et referme. Au-delà de 8 éléments, la barre
 * défile (doigt, molette ou trackpad) et s'ouvre sur l'élément choisi. Quand les éléments portent une
 * famille, l'éventail les range en lignes, une par famille, son nom en tête : tout se voit d'un coup.
 */
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';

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
    const first = items.filter((it) => !it.row);
    const heads = [...new Set(first.map((it) => it.group ?? ''))];
    return (
      <div ref={ref} className={`fan fan-${dir} fan-stacked`} style={style} role="menu" onPointerDown={(e) => e.stopPropagation()}>
        <div className="fan-col">
          {heads.map((g, r) => (
            <div key={g} className="fan-fam" role="group" aria-label={g}>
              <span className="fan-head"><span>{g}</span></span>
              <div className="fan-cells">{first.filter((it) => (it.group ?? '') === g).map((it, i) => item(it, r + i))}</div>
            </div>
          ))}
        </div>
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
          if (b && (open === null || active !== undefined) && items.some((it) => it.group)) {
            const r = b.getBoundingClientRect();
            const H = window.innerHeight;
            const want = r.top + r.height / 2 - 34; // haut de l'éventail sans correction (translateY(-34px))
            const top = Math.max(56, Math.min(want, H - 48 - Math.min(360, H - 96))); // sous la barre du haut
            setFit({ top: top - want, maxHeight: H - 48 - top });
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
