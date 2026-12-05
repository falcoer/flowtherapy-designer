/**
 * Zone d'écriture d'un texte avec ses champs en pastilles : on tape le texte, on pose un champ par
 * les boutons du bas (ou en tapant {date} / [date]) ; toucher une pastille ouvre sa forme et sa casse,
 * et la valeur quand la campagne ne la connaît pas encore.
 */
import { createContext, useContext, useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import { createPortal } from 'react-dom';
import { CASES, EXAMPLE_SOURCE, FIELD_DEFS, FIELD_RE, MAIN_FIELDS, fieldDef, fieldValue, normalizeTyped, parseToken, tokenText, type FieldSource, type FieldToken } from './fields';

export interface FieldsEnv {
  src: FieldSource;
  /** La composition appartient à une campagne : une valeur manquante peut y être saisie. */
  campaign?: string;
  setValue?: (key: string, value: string) => Promise<void> | void;
}
export const FieldsCtx = createContext<FieldsEnv>({ src: EXAMPLE_SOURCE });

const chipLabel = (t: FieldToken) => fieldDef(t.key)?.label ?? t.key;

/** Construit le contenu éditable : texte, pastilles (non éditables) et retours à la ligne. */
function fill(el: HTMLElement, raw: string, src: FieldSource) {
  el.textContent = '';
  const add = (s: string) =>
    s.split('\n').forEach((part, i) => {
      if (i) el.appendChild(document.createElement('br'));
      if (part) el.appendChild(document.createTextNode(part));
    });
  let at = 0;
  for (const m of raw.matchAll(FIELD_RE)) {
    const t = parseToken(m[1]!);
    if (!t) continue;
    add(raw.slice(at, m.index));
    el.appendChild(chip(t, src));
    at = m.index! + m[0].length;
  }
  add(raw.slice(at));
  // un retour à la ligne final ne se voit qu'avec un second <br>
  if (raw.endsWith('\n')) el.appendChild(document.createElement('br'));
}
function chip(t: FieldToken, src: FieldSource) {
  const c = document.createElement('span');
  c.className = `fa-chip${fieldValue(t, src) ? '' : ' missing'}`;
  c.contentEditable = 'false';
  c.dataset.tok = tokenText(t);
  c.textContent = fieldValue(t, src) ? chipLabel(t) : `${chipLabel(t)} ?`;
  return c;
}
/** Le texte écrit, champs compris, lu dans le contenu éditable. */
function read(el: HTMLElement): string {
  let s = '';
  const walk = (n: Node, top: boolean) => {
    n.childNodes.forEach((c, i) => {
      if (c.nodeType === Node.TEXT_NODE) s += (c.textContent ?? '').replace(/ /g, ' ');
      else if (c instanceof HTMLElement) {
        if (c.dataset.tok) s += c.dataset.tok;
        else if (c.tagName === 'BR') {
          // le <br> qui ferme le contenu après un retour à la ligne n'en ajoute pas un second
          if (!(top && i === n.childNodes.length - 1 && s.endsWith('\n'))) s += '\n';
        } else {
          // Safari et Chrome enveloppent parfois une nouvelle ligne dans un <div>
          if (c.tagName === 'DIV' && s && !s.endsWith('\n')) s += '\n';
          walk(c, false);
        }
      }
    });
  };
  walk(el, true);
  return s;
}

export function FieldArea({
  value,
  onChange,
  className,
  style,
  disabled,
  placeholder,
  focusNow,
}: {
  value: string;
  onChange: (raw: string) => void;
  className?: string;
  style?: CSSProperties;
  disabled?: boolean;
  placeholder?: string;
  /** Prendre le clavier et tout choisir (texte qu'on vient de poser, double toucher). */
  focusNow?: number;
}) {
  const env = useContext(FieldsCtx);
  const box = useRef<HTMLDivElement>(null);
  const last = useRef<string | null>(null);
  const range = useRef<Range | null>(null);
  const [menu, setMenu] = useState<{ el: HTMLElement; tok: FieldToken } | null>(null);
  const [more, setMore] = useState(false);
  const [empty, setEmpty] = useState(!value);

  // valeur venue d'ailleurs (annuler, autre texte, champs remplis) : on reconstruit
  useLayoutEffect(() => {
    const el = box.current;
    if (!el || value === last.current) return;
    fill(el, value, env.src);
    last.current = value;
    setEmpty(!value);
  }, [value, env.src]);
  // les pastilles suivent la campagne (valeur manquante ou non)
  useEffect(() => {
    box.current?.querySelectorAll<HTMLElement>('.fa-chip').forEach((c) => {
      const t = parseToken(c.dataset.tok!.slice(1, -1));
      if (t) c.replaceWith(chip(t, env.src));
    });
  }, [env.src]);
  useEffect(() => {
    if (!focusNow || disabled) return;
    const id = setTimeout(() => {
      const el = box.current;
      if (!el || document.activeElement === el) return;
      el.focus();
      const r = document.createRange();
      r.selectNodeContents(el);
      const sel = getSelection();
      sel?.removeAllRanges();
      sel?.addRange(r);
    }, 60);
    return () => clearTimeout(id);
  }, [focusNow, disabled]);
  // garde la place du curseur : les boutons d'ajout prennent le toucher
  useEffect(() => {
    const keep = () => {
      const sel = getSelection();
      const el = box.current;
      if (sel?.rangeCount && el?.contains(sel.anchorNode)) range.current = sel.getRangeAt(0).cloneRange();
    };
    document.addEventListener('selectionchange', keep);
    return () => document.removeEventListener('selectionchange', keep);
  }, []);

  /** Un champ reconnu resté en texte (hors des pastilles) ? */
  const plainTokens = (el: HTMLElement) => {
    const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    for (let n = w.nextNode(); n; n = w.nextNode()) {
      if ((n.parentElement as HTMLElement | null)?.closest('[data-tok]')) continue;
      for (const m of (n.nodeValue ?? '').matchAll(FIELD_RE)) if (parseToken(m[1]!)) return true;
    }
    return false;
  };
  const emit = () => {
    const el = box.current!;
    const raw = read(el);
    const norm = normalizeTyped(raw);
    // {date} tapé ou collé tel quel (déjà dans sa forme écrite) : reste du texte tant qu'on ne le refait pas
    if (norm !== raw || plainTokens(el)) {
      // {date} ou [date] tapé : devient une pastille, le curseur après elle
      const before = norm.length - (raw.length - caretOffset(el));
      fill(el, norm, env.src);
      placeCaret(el, before);
    }
    last.current = norm;
    setEmpty(!norm);
    onChange(norm);
  };
  const insert = (key: string) => {
    const el = box.current;
    if (!el || disabled) return;
    const t: FieldToken = { key, form: '' };
    const c = chip(t, env.src);
    let r = range.current && el.contains(range.current.startContainer) ? range.current : null;
    if (!r) {
      r = document.createRange();
      r.selectNodeContents(el);
      r.collapse(false);
    }
    r.deleteContents();
    r.insertNode(c);
    // un espace après la pastille, pour continuer à écrire
    const sp = document.createTextNode(' ');
    c.after(sp);
    const after = document.createRange();
    after.setStartAfter(sp);
    after.collapse(true);
    range.current = after;
    el.focus();
    const sel = getSelection();
    sel?.removeAllRanges();
    sel?.addRange(after);
    setMore(false);
    emit();
  };
  const patchChip = (el: HTMLElement, t: FieldToken | null) => {
    if (t) el.replaceWith(chip(t, env.src));
    else el.remove();
    setMenu(null);
    emit();
  };

  return (
    <div className={`fa ${className ?? ''} ${disabled ? 'fa-off' : ''}`}>
      <div
        ref={box}
        className="fa-edit"
        contentEditable={!disabled}
        suppressContentEditableWarning
        role="textbox"
        aria-multiline="true"
        aria-label="Texte"
        spellCheck
        data-empty={empty || undefined}
        data-placeholder={placeholder}
        style={style}
        onInput={emit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            document.execCommand('insertLineBreak');
          }
        }}
        onPaste={(e) => {
          e.preventDefault();
          document.execCommand('insertText', false, e.clipboardData.getData('text/plain'));
        }}
        onClick={(e) => {
          const c = (e.target as HTMLElement).closest<HTMLElement>('.fa-chip');
          const t = c && parseToken(c.dataset.tok!.slice(1, -1));
          if (c && t && !disabled) setMenu({ el: c, tok: t });
        }}
      />
      {!disabled && (
        <div className="fa-adds" onPointerDown={(e) => e.preventDefault()}>
          {MAIN_FIELDS.map((k) => (
            <button key={k} className="fa-add" onClick={() => insert(k)}>
              ＋ {fieldDef(k)!.short ?? fieldDef(k)!.label}
            </button>
          ))}
          <button className={`fa-add ${more ? 'on' : ''}`} onClick={() => setMore((m) => !m)} aria-label="Autres champs">
            …
          </button>
          {more &&
            FIELD_DEFS.filter((d) => !MAIN_FIELDS.includes(d.key)).map((d) => (
              <button key={d.key} className="fa-add" onClick={() => insert(d.key)}>
                ＋ {d.short ?? d.label}
              </button>
            ))}
        </div>
      )}
      {menu && <ChipMenu at={menu.el} tok={menu.tok} env={env} onPick={(t) => patchChip(menu.el, t)} onClose={() => setMenu(null)} />}
    </div>
  );
}

function caretOffset(el: HTMLElement): number {
  const sel = getSelection();
  if (!sel?.rangeCount) return read(el).length;
  const r = sel.getRangeAt(0).cloneRange();
  r.selectNodeContents(el);
  r.setEnd(sel.getRangeAt(0).endContainer, sel.getRangeAt(0).endOffset);
  const tmp = document.createElement('div');
  tmp.appendChild(r.cloneContents());
  return read(tmp).length;
}
function placeCaret(el: HTMLElement, offset: number) {
  // parcourt texte et pastilles jusqu'à la position écrite voulue
  let left = offset;
  const r = document.createRange();
  for (const c of Array.from(el.childNodes)) {
    const len = c.nodeType === Node.TEXT_NODE ? (c.textContent ?? '').length : c instanceof HTMLElement && c.dataset.tok ? c.dataset.tok.length : c instanceof HTMLElement && c.tagName === 'BR' ? 1 : 0;
    if (left <= len) {
      if (c.nodeType === Node.TEXT_NODE) r.setStart(c, left);
      else r.setStartAfter(c);
      r.collapse(true);
      const sel = getSelection();
      sel?.removeAllRanges();
      sel?.addRange(r);
      return;
    }
    left -= len;
  }
  r.selectNodeContents(el);
  r.collapse(false);
  getSelection()?.removeAllRanges();
  getSelection()?.addRange(r);
}

/** Menu d'une pastille : sa forme, sa casse, sa valeur quand elle manque, la retirer. */
function ChipMenu({ at, tok, env, onPick, onClose }: { at: HTMLElement; tok: FieldToken; env: FieldsEnv; onPick: (t: FieldToken | null) => void; onClose: () => void }) {
  const def = fieldDef(tok.key)!;
  const [pos, setPos] = useState<{ x: number; y: number } | null>(null);
  const [typed, setTyped] = useState('');
  const me = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    // sous la pastille, sinon au-dessus quand le bas de l'écran manque de place
    const b = at.getBoundingClientRect();
    const h = me.current?.offsetHeight ?? 0;
    const y = b.bottom + 6 + h > innerHeight - 8 ? Math.max(8, b.top - 6 - h) : b.bottom + 6;
    setPos({ x: Math.max(8, Math.min(innerWidth - 248, b.left)), y });
  }, [at, pos === null]);
  useEffect(() => {
    const out = (e: PointerEvent) => !me.current?.contains(e.target as Node) && !at.contains(e.target as Node) && onClose();
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    addEventListener('pointerdown', out, true);
    addEventListener('keydown', esc);
    return () => {
      removeEventListener('pointerdown', out, true);
      removeEventListener('keydown', esc);
    };
  }, [at, onClose]);
  const missing = !fieldValue(tok, env.src);
  const kind = def.edit === 'date' ? 'date' : def.edit === 'time' ? 'time' : def.edit === 'contact.email' ? 'email' : def.edit === 'contact.phone' ? 'tel' : 'text';
  const save = async () => {
    if (!typed.trim() || !env.setValue) return;
    await env.setValue(tok.key, typed);
    onClose();
  };
  return createPortal(
    <div ref={me} className="fa-menu" role="menu" style={pos ? { left: pos.x, top: pos.y } : { left: -9999, top: 0, visibility: 'hidden' }}>
      {missing && env.campaign && def.edit && env.setValue ? (
        <form
          className="fa-value"
          onSubmit={(e) => {
            e.preventDefault();
            void save();
          }}
        >
          <input autoFocus type={kind} value={typed} onChange={(e) => setTyped(e.target.value)} placeholder={def.label} aria-label={def.label} />
          <button type="submit" disabled={!typed.trim()}>
            OK
          </button>
        </form>
      ) : null}
      {def.forms.length > 1 &&
        def.forms.map((f) => {
          const v = fieldValue({ ...tok, form: f }, env.src.example || !missing ? env.src : EXAMPLE_SOURCE);
          return (
            <button key={f} role="menuitemradio" aria-checked={tok.form === f} className={`fa-opt ${tok.form === f ? 'on' : ''}`} onClick={() => onPick({ ...tok, form: f })}>
              {v ? (f === 'jours' ? `${v} (jours restants)` : v) : '—'}
            </button>
          );
        })}
      <div className="seg fa-case">
        {CASES.map((c) => (
          <button key={c} className={(tok.case ?? '') === c ? 'on' : ''} onClick={() => onPick({ ...tok, case: tok.case === c ? undefined : c })}>
            {c}
          </button>
        ))}
      </div>
      <button className="fa-opt fa-drop" onClick={() => onPick(null)}>
        Retirer
      </button>
    </div>,
    document.body,
  );
}
