/**
 * Dialogue du ＋ : en haut, les onglets (Bibliothèque, Texte, Photo, Vidéo, Modèle) et les imports (fichier,
 * lien) ; en bas, le contenu de l'onglet choisi. La bibliothèque est faite de sections de blocs : un double
 * toucher pose le bloc, un glisser le pose où on le lâche, et ce qu'on y dépose (objet de la page, pastille des
 * attributs, couleur ou palette) forme une nouvelle section, ou rejoint celle sur laquelle on le lâche.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { Icon } from './icons';
import { listObjets, patchObjet, removeObjet, type ObjetEntry } from './objets';
import { BLOCK_WORD } from './library-blocks';

export type AddTab = 'biblio' | 'texte' | 'photo' | 'video' | 'modele';
export const ADD_TABS: Array<[AddTab, string, string]> = [
  ['biblio', 'Bibliothèque', 'library'],
  ['texte', 'Texte', 'tab-text'],
  ['photo', 'Photo', 'photo'],
  ['video', 'Vidéo', 'film'],
  ['modele', 'Modèle', 'model'],
];
/** Section des objets rangés avant les sections. */
export const OLD_SECTION = 'Objets';
export const sectionOf = (e: ObjetEntry) => e.section || OLD_SECTION;

/** La cible d'un dépôt dans le dialogue : une section existante, ou une nouvelle (section vide). */
export function libraryAim(x: number, y: number): { section: string } | null {
  const el = (document.elementFromPoint(x, y) as HTMLElement | null)?.closest<HTMLElement>('[data-lib-section], .lib-drop');
  if (!el) return null;
  return { section: el.dataset.libSection ?? '' };
}
/** Le bouton ＋ sous le doigt : un glisser qui s'y arrête ouvre le dialogue sur la bibliothèque. */
export const overPlus = (x: number, y: number) => !!(document.elementFromPoint(x, y) as HTMLElement | null)?.closest('.plus-big');

/** Éclaire la cible d'un dépôt pendant un glisser (null : plus rien). */
let hot: HTMLElement | null = null;
export function heatLibrary(x: number | null, y = 0) {
  let el: HTMLElement | null = null;
  if (x !== null) el = (document.elementFromPoint(x, y) as HTMLElement | null)?.closest<HTMLElement>('[data-lib-section], .lib-drop') ?? null;
  if (el?.classList.contains('lib-drop')) el = el.querySelector<HTMLElement>('.lib-new') ?? el;
  if (hot === el) return;
  hot?.classList.remove('lib-hot');
  el?.classList.add('lib-hot');
  hot = el;
}

export function AddDialog({
  tab,
  onTab,
  reload,
  dragging,
  onImportFiles,
  onImportLink,
  onInsert,
  onDragState,
  onToast,
  texte,
  photo,
  modele,
  extra,
  band = 0,
  peek = false,
}: {
  /** Ouvert en passant pendant un glisser venu d'une autre bulle : il passe devant elle. */
  peek?: boolean;
  /** Hauteur du volet des attributs ouvert en bas : le dialogue s'arrête au-dessus. */
  band?: number;
  tab: AddTab;
  onTab: (t: AddTab) => void;
  reload: number;
  /** Un glisser venu de la page : le dialogue s'efface à demi, sauf sa partie basse qui reçoit. */
  dragging: boolean;
  onImportFiles: (files: File[]) => void;
  onImportLink: (url: string) => Promise<void>;
  /** Pose un bloc : au centre (double toucher) ou au point lâché (sur la page, ou sur un objet pour un réglage). */
  onInsert: (e: ObjetEntry, at?: { x: number; y: number }) => void;
  onDragState: (on: boolean) => void;
  onToast: (msg: string) => void;
  texte: React.ReactNode;
  photo: React.ReactNode;
  modele: React.ReactNode;
  /** Sections fournies par l'atelier, en lecture seule, sous celles de l'équipe (logos, formes). */
  extra: Array<{ title: string; body: React.ReactNode }>;
}) {
  const [link, setLink] = useState<string | null>(null);
  const [linkBusy, setLinkBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  return (
    <div className={`bubble add-dialog ${dragging ? 'dragging' : ''} ${peek ? 'peek' : ''}`} style={band ? { height: `min(720px, calc(100dvh - 76px - ${band}px))` } : undefined}>
      <div className="plus-top">
        <div className="plus-tabs" role="tablist">
          {ADD_TABS.map(([k, label, icon]) => (
            <button key={k} role="tab" aria-selected={tab === k} className={tab === k ? 'on' : ''} onClick={() => onTab(k)} title={label}>
              <Icon name={icon} />
              <span>{label}</span>
            </button>
          ))}
        </div>
        <div className="plus-imports">
          <button className="plus-import" onClick={() => fileRef.current?.click()} title="Importer un fichier : photo, image, SVG, personnage (.zip ou plusieurs vues)" aria-label="Importer un fichier">
            <Icon name="file-add" />
          </button>
          <button className={`plus-import ${link !== null ? 'on' : ''}`} onClick={() => setLink(link === null ? '' : null)} title="Importer un lien : l’adresse d’une image, ou d’une page qui en montre une" aria-label="Importer un lien">
            <Icon name="link-add" />
          </button>
          <input
            ref={fileRef}
            type="file"
            hidden
            multiple
            accept="image/jpeg,image/png,image/webp,image/gif,image/heic,image/heif,image/svg+xml,.svg,.zip,application/zip"
            onChange={(e) => {
              const list = [...(e.target.files ?? [])];
              e.target.value = '';
              if (list.length) onImportFiles(list);
            }}
          />
        </div>
      </div>
      {link !== null && (
        <form
          className="plus-link"
          onSubmit={(e) => {
            e.preventDefault();
            if (!link.trim() || linkBusy) return;
            setLinkBusy(true);
            void onImportLink(link.trim())
              .then(() => setLink(null))
              .finally(() => setLinkBusy(false));
          }}
        >
          <Icon name="link" />
          <input autoFocus type="url" inputMode="url" placeholder="https://… (image, ou page qui en montre une)" value={link} onChange={(e) => setLink(e.target.value)} />
          <button type="submit" className="btn small" disabled={!link.trim() || linkBusy}>
            {linkBusy ? 'Import…' : 'Importer'}
          </button>
        </form>
      )}
      <div className="plus-body">
        {tab === 'biblio' && <Blocks reload={reload} onInsert={onInsert} onDragState={onDragState} onToast={onToast} extra={extra} />}
        {tab === 'texte' && texte}
        {tab === 'photo' && photo}
        {tab === 'modele' && modele}
        {tab === 'video' && (
          <div className="lib-empty plus-soon">
            <Icon name="film" />
            <p>Les vidéos arrivent bientôt : un calque vidéo à poser dans la scène, comme une photo.</p>
          </div>
        )}
      </div>
    </div>
  );
}

/** La bibliothèque de l'équipe : ses sections de blocs, puis les sections de l'atelier. */
function Blocks({
  reload,
  onInsert,
  onDragState,
  onToast,
  extra,
}: {
  reload: number;
  onInsert: (e: ObjetEntry, at?: { x: number; y: number }) => void;
  onDragState: (on: boolean) => void;
  onToast: (msg: string) => void;
  extra: Array<{ title: string; body: React.ReactNode }>;
}) {
  const [items, setItems] = useState<ObjetEntry[] | null>(null);
  const [picked, setPicked] = useState<string | null>(null);
  const [naming, setNaming] = useState<{ id: string; sec?: boolean; v: string } | null>(null);
  const [confirm, setConfirm] = useState<string | null>(null);
  const [ghost, setGhost] = useState<{ e: ObjetEntry; x: number; y: number } | null>(null);
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const press = useRef<{ e: ObjetEntry; x: number; y: number; drag: boolean } | null>(null);
  const lastTap = useRef<{ id: string; t: number } | null>(null);
  const load = () => void listObjets().then(setItems);
  useEffect(load, [reload]);

  // sections : la plus récemment remplie en haut
  const sections = useMemo(() => {
    const by = new Map<string, ObjetEntry[]>();
    for (const e of items ?? []) by.set(sectionOf(e), [...(by.get(sectionOf(e)) ?? []), e]);
    const newest = (l: ObjetEntry[]) => l.reduce((m, e) => (e.updated > m ? e.updated : m), '');
    return [...by.entries()].sort((a, b) => newest(b[1]).localeCompare(newest(a[1])));
  }, [items]);

  const rename = async (e: ObjetEntry, title: string) => {
    const t = title.trim();
    setNaming(null);
    if (!t || t === e.title) return;
    try {
      await patchObjet(e, { title: t });
      setItems((l) => (l ?? []).map((x) => (x.id === e.id ? { ...x, title: t } : x)));
    } catch (err) {
      onToast(`Renommage impossible : ${(err as Error).message}`);
    }
  };
  const renameSection = async (from: string, to: string) => {
    const t = to.trim();
    setNaming(null);
    if (!t || t === from) return;
    const list = (items ?? []).filter((x) => sectionOf(x) === from);
    try {
      await Promise.all(list.map((e) => patchObjet(e, { section: t })));
      setItems((l) => (l ?? []).map((x) => (sectionOf(x) === from ? { ...x, section: t } : x)));
    } catch (err) {
      onToast(`Renommage impossible : ${(err as Error).message}`);
      load();
    }
  };
  const remove = async (list: ObjetEntry[], what: string) => {
    setConfirm(null);
    try {
      await Promise.all(list.map((e) => removeObjet(e)));
      const gone = new Set(list.map((e) => e.id));
      setItems((l) => (l ?? []).filter((x) => !gone.has(x.id)));
      onToast(`${what} retiré${list.length > 1 ? 's' : ''} de la bibliothèque`);
    } catch (err) {
      onToast(`Suppression impossible : ${(err as Error).message}`);
    }
  };
  const moveTo = async (e: ObjetEntry, section: string) => {
    try {
      await patchObjet(e, { section });
      setItems((l) => (l ?? []).map((x) => (x.id === e.id ? { ...x, section } : x)));
      onToast(`« ${e.title} » rangé dans « ${section} »`);
    } catch (err) {
      onToast(`Déplacement impossible : ${(err as Error).message}`);
    }
  };

  const tile = (e: ObjetEntry) => {
    const on = picked === e.id;
    return (
      <div key={e.id} className={`lib-block ${on ? 'on' : ''}`}>
        <button
          className="lib-tile"
          title={`${e.title}${e.block && e.block !== 'objet' ? ` (${BLOCK_WORD[e.block]})` : ''}\nDouble toucher : poser ; glisser : poser à l’endroit voulu${e.block && e.block !== 'objet' ? ' ou sur un objet' : ''}`}
          onPointerDown={(ev) => {
            if (ev.button !== 0) return;
            (ev.currentTarget as Element).setPointerCapture(ev.pointerId);
            press.current = { e, x: ev.clientX, y: ev.clientY, drag: false };
          }}
          onPointerMove={(ev) => {
            const p = press.current;
            if (!p) return;
            if (!p.drag && Math.hypot(ev.clientX - p.x, ev.clientY - p.y) > 10) {
              p.drag = true;
              onDragState(true);
            }
            if (p.drag) {
              setGhost({ e: p.e, x: ev.clientX, y: ev.clientY });
              heatLibrary(ev.clientX, ev.clientY);
            }
          }}
          onPointerUp={(ev) => {
            const p = press.current;
            press.current = null;
            setGhost(null);
            heatLibrary(null);
            if (!p) return;
            if (!p.drag) {
              // double toucher : poser ; un toucher : choisir (renommer, supprimer)
              const t = performance.now();
              const l = lastTap.current;
              if (l && l.id === e.id && t - l.t < 380) {
                lastTap.current = null;
                return onInsert(e);
              }
              lastTap.current = { id: e.id, t };
              setPicked(on ? null : e.id);
              setConfirm(null);
              return;
            }
            onDragState(false);
            const aim = libraryAim(ev.clientX, ev.clientY);
            if (aim) {
              // lâché dans le dialogue : sur une autre section, il y est rangé
              if (aim.section && aim.section !== sectionOf(e)) void moveTo(e, aim.section);
              return;
            }
            const el = document.elementFromPoint(ev.clientX, ev.clientY);
            if (el?.tagName === 'CANVAS') onInsert(e, { x: ev.clientX, y: ev.clientY });
          }}
          onPointerCancel={() => {
            press.current = null;
            setGhost(null);
            heatLibrary(null);
            onDragState(false);
          }}
        >
          <span className={`lib-thumb kind-${e.block ?? 'objet'}`}>
            <img src={e.thumb} alt="" draggable={false} loading="lazy" />
          </span>
          {naming?.id === e.id && !naming.sec ? null : <span className="lib-name">{e.title}</span>}
        </button>
        {naming?.id === e.id && !naming.sec && (
          <input
            className="lib-rename"
            autoFocus
            value={naming.v}
            onChange={(ev) => setNaming({ ...naming, v: ev.target.value })}
            onBlur={() => void rename(e, naming.v)}
            onKeyDown={(ev) => {
              if (ev.key === 'Enter') void rename(e, naming.v);
              if (ev.key === 'Escape') setNaming(null);
            }}
          />
        )}
        {on && naming?.id !== e.id && (
          <div className="lib-block-acts">
            <button onClick={() => setNaming({ id: e.id, v: e.title })} title="Renommer" aria-label="Renommer">
              <Icon name="pen" />
            </button>
            <button
              className={confirm === e.id ? 'danger on' : 'danger'}
              onClick={() => (confirm === e.id ? void remove([e], `« ${e.title} »`) : setConfirm(e.id))}
              title={confirm === e.id ? 'Toucher encore pour retirer ce bloc' : 'Retirer de la bibliothèque'}
              aria-label="Supprimer"
            >
              <Icon name="trash" />
            </button>
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="lib-drop">
      <div className="lib-sections">
        <div className="lib-new" data-lib-section="">
          <Icon name="plus" />
          <span>Glisse ici un objet de la page, une pastille des attributs (couleur, matière, bord, volume) ou une couleur de la palette : une nouvelle section se crée.</span>
        </div>
        {!items && <div className="lib-empty">Chargement de la bibliothèque…</div>}
        {sections.map(([name, list]) => {
          const key = `s:${name}`;
          return (
            <section key={name} className="lib-section" data-lib-section={name}>
              <header>
                {naming?.id === key ? (
                  <input
                    className="lib-rename"
                    autoFocus
                    value={naming.v}
                    onChange={(ev) => setNaming({ ...naming, v: ev.target.value })}
                    onBlur={() => void renameSection(name, naming.v)}
                    onKeyDown={(ev) => {
                      if (ev.key === 'Enter') void renameSection(name, naming.v);
                      if (ev.key === 'Escape') setNaming(null);
                    }}
                  />
                ) : (
                  <button className="lib-sec-name" onClick={() => setNaming({ id: key, sec: true, v: name })} title="Renommer la section">
                    {name}
                    <Icon name="pen" />
                  </button>
                )}
                <span className="lib-count">{list.length}</span>
                <button
                  className={`lib-sec-del ${confirm === key ? 'on' : ''}`}
                  onClick={() => (confirm === key ? void remove(list, `La section « ${name} » et ses ${list.length} bloc`) : setConfirm(key))}
                  title={confirm === key ? `Toucher encore pour retirer la section et ses ${list.length} blocs` : 'Supprimer la section'}
                  aria-label="Supprimer la section"
                >
                  <Icon name="trash" />
                </button>
              </header>
              <div className="lib-row">{list.map(tile)}</div>
            </section>
          );
        })}
        {extra.map((s) => (
          <section key={s.title} className={`lib-section fixed ${open[s.title] ? 'open' : ''}`}>
            <header>
              <button className="lib-sec-name" onClick={() => setOpen((o) => ({ ...o, [s.title]: !o[s.title] }))} aria-expanded={!!open[s.title]}>
                {s.title}
                <Icon name={open[s.title] ? 'up' : 'down'} />
              </button>
            </header>
            {open[s.title] && <div className="lib-fixed-body">{s.body}</div>}
          </section>
        ))}
      </div>
      {ghost && <img className="lib-ghost" src={ghost.e.thumb} alt="" style={{ left: ghost.x, top: ghost.y }} />}
    </div>
  );
}
