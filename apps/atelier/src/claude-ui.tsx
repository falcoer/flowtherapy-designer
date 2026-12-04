import { useEffect, useState } from 'react';
import { createClaudeToken, listClaudeTokens, revokeClaudeToken, type ClaudeToken } from './server';

const day = (iso?: string) => (iso ? new Date(iso).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' }) : '');

/**
 * Préférences › Claude : les jetons personnels qui laissent Claude lire l'activité (serveur MCP).
 * Un jeton agit au nom de la personne, dans l'activité active à sa création, en lecture seule.
 * Sa valeur ne s'affiche qu'une fois, à la création.
 */
export function ClaudePrefs() {
  const [state, setState] = useState<{ url: string; rendering: boolean; tokens: ClaudeToken[] } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [name, setName] = useState('Claude');
  const [fresh, setFresh] = useState<{ token: string; info: ClaudeToken } | null>(null);
  const [armed, setArmed] = useState<string | null>(null);
  const [copied, setCopied] = useState<string | null>(null);

  const load = () => listClaudeTokens().then(setState, (e: Error) => setErr(e.message));
  useEffect(() => void load(), []);

  const create = async () => {
    setErr(null);
    try {
      const r = await createClaudeToken(name.trim() || 'Claude');
      setFresh({ token: r.token, info: r.info });
      await load();
    } catch (e) {
      setErr((e as Error).message);
    }
  };
  const revoke = async (id: string) => {
    setArmed(null);
    try {
      await revokeClaudeToken(id);
      if (fresh?.info.id === id) setFresh(null);
      await load();
    } catch (e) {
      setErr((e as Error).message);
    }
  };
  const copy = (what: string, v: string) =>
    void navigator.clipboard?.writeText(v).then(
      () => (setCopied(what), setTimeout(() => setCopied((c) => (c === what ? null : c)), 1500)),
      () => {},
    );

  return (
    <div className="pf-body">
      <p className="pf-note">
        Claude peut lire ton activité (fiche, charte, campagnes, compositions) et voir les compositions en image, pour t'aider sur la mise en page, la charte et les campagnes. Il agit à ton nom, dans l'activité ouverte, en <b>lecture seule</b>.
      </p>
      <div className="pf-group">Brancher Claude</div>
      <p className="pf-note">
        Dans claude.ai : Personnaliser › Connecteurs › ＋ › Ajouter un connecteur personnalisé, avec cette adresse. Connexion : « Sans connexion » ; en-têtes de requête : <code>x-api-key</code> avec le jeton. Ailleurs (Claude Code…) : l'en-tête <code>Authorization: Bearer ftd_…</code>.
      </p>
      {state && (
        <div className="cl-copy">
          <code>{state.url}</code>
          <button className="pf-btn" onClick={() => copy('url', state.url)}>
            {copied === 'url' ? 'Copiée' : 'Copier'}
          </button>
        </div>
      )}
      {state && !state.rendering && <p className="pf-note">Sur ce serveur, l'atelier n'est pas compilé : Claude lira les données mais ne verra pas les compositions.</p>}
      {fresh && (
        <div className="cl-fresh">
          <b>Jeton « {fresh.info.name} » pour {fresh.info.teamName}</b>
          <small>Copie-le maintenant : il ne s'affichera plus.</small>
          <div className="cl-copy">
            <code>{fresh.token}</code>
            <button className="pf-btn" onClick={() => copy('token', fresh.token)}>
              {copied === 'token' ? 'Copié' : 'Copier'}
            </button>
          </div>
        </div>
      )}
      <div className="pf-group">Mes jetons</div>
      {state?.tokens.length ? (
        <div className="tm-list">
          {state.tokens.map((t) => (
            <div key={t.id} className="tm-row">
              <span className="pf-txt">
                <b>{t.name}</b>
                <small>
                  {t.teamName} · créé le {day(t.created)}
                  {t.used ? ` · utilisé le ${day(t.used)}` : ' · jamais utilisé'}
                </small>
              </span>
              <button className={`tm-remove${armed === t.id ? ' armed' : ''}`} onClick={() => (armed === t.id ? void revoke(t.id) : setArmed(t.id))} aria-label={`Retirer ${t.name}`}>
                {armed === t.id ? 'Retirer' : '×'}
              </button>
            </div>
          ))}
        </div>
      ) : (
        state && <p className="pf-note">Aucun jeton pour l'instant.</p>
      )}
      <div className="tm-invite">
        <input className="pf-input" value={name} maxLength={60} onChange={(e) => setName(e.target.value)} aria-label="Nom du jeton" />
        <button className="pf-btn" onClick={() => void create()}>
          Créer un jeton
        </button>
      </div>
      {err && <p className="pf-note pf-err">{err}</p>}
    </div>
  );
}
