import { useEffect, useState } from 'react';

/**
 * Préférences › Tâches (administrateurs) : la file des tâches de fond du serveur (analyse des images
 * importées…), avec l'état, la progression, le rang dans la file, le propriétaire et le détail.
 * Actualisée toutes les deux secondes tant que l'onglet est ouvert.
 */

type JobState = 'queued' | 'running' | 'done' | 'failed' | 'cancelled';
interface JobRow {
  id: string;
  kind: string;
  title: string;
  state: JobState;
  progress: number;
  step?: string;
  error?: string;
  rank?: number;
  result?: Record<string, unknown>;
  createdAt: string;
  startedAt?: string;
  finishedAt?: string;
  owner: string;
  ownerName?: string;
  team?: string;
  key?: string;
}

const KINDS: Record<string, string> = { objets: 'Découpe des objets' };
const STATES: Record<JobState, string> = { queued: 'En attente', running: 'En cours', done: 'Terminée', failed: 'Échouée', cancelled: 'Annulée' };
const FILTERS = [
  ['all', 'Toutes'],
  ['live', 'Actives'],
  ['failed', 'Échouées'],
] as const;

const hhmm = (iso?: string) => (iso ? new Date(iso).toLocaleString('fr-FR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' }) : '—');
const dur = (a?: string, b?: string) => {
  if (!a) return '';
  const s = ((b ? Date.parse(b) : Date.now()) - Date.parse(a)) / 1000;
  return s < 60 ? `${s.toFixed(s < 10 ? 1 : 0)} s` : `${Math.floor(s / 60)} min ${Math.round(s % 60)} s`;
};

export function JobsPanel() {
  const [rows, setRows] = useState<JobRow[] | null>(null);
  const [model, setModel] = useState<boolean | null>(null);
  const [err, setErr] = useState('');
  const [filter, setFilter] = useState<(typeof FILTERS)[number][0]>('all');
  const [open, setOpen] = useState<string | null>(null);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    let live = true;
    const load = async () => {
      try {
        const r = await fetch('/api/taches', { credentials: 'same-origin' });
        if (!r.ok) throw new Error(((await r.json().catch(() => ({}))) as { error?: string }).error ?? `${r.status}`);
        const d = (await r.json()) as { model: boolean; jobs: JobRow[] };
        if (!live) return;
        setRows(d.jobs);
        setModel(d.model);
        setErr('');
      } catch (e) {
        if (live) setErr(`Tâches illisibles : ${(e as Error).message}`);
      }
    };
    void load();
    const t = window.setInterval(load, 2000);
    return () => {
      live = false;
      window.clearInterval(t);
    };
  }, [tick]);

  const act = async (id: string, how: 'cancel' | 'retry') => {
    const r = await fetch(how === 'cancel' ? `/api/taches/${id}` : `/api/taches/${id}/relancer`, { method: how === 'cancel' ? 'DELETE' : 'POST', credentials: 'same-origin' });
    if (!r.ok) setErr(((await r.json().catch(() => ({}))) as { error?: string }).error ?? `${r.status}`);
    setTick((n) => n + 1);
  };

  const [ask, setAsk] = useState(false);
  const [info, setInfo] = useState('');
  const reanalyse = async (mode: 'manquantes' | 'toutes') => {
    setAsk(false);
    setInfo('Mise en file…');
    try {
      const r = await fetch('/api/taches/reanalyser', { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ mode }) });
      const d = (await r.json().catch(() => ({}))) as { queued?: number; skipped?: number; error?: string };
      if (!r.ok) throw new Error(d.error ?? `${r.status}`);
      setInfo(`${d.queued ?? 0} image${(d.queued ?? 0) > 1 ? 's' : ''} en file${d.skipped ? `, ${d.skipped} déjà analysée${d.skipped > 1 ? 's' : ''}` : ''}`);
    } catch (e) {
      setInfo('');
      setErr(`Réanalyse impossible : ${(e as Error).message}`);
    }
    setTick((n) => n + 1);
  };

  const shown = (rows ?? []).filter((j) => (filter === 'all' ? true : filter === 'live' ? j.state === 'queued' || j.state === 'running' : j.state === 'failed'));
  const counts = { queued: 0, running: 0, failed: 0 };
  for (const j of rows ?? []) if (j.state in counts) counts[j.state as keyof typeof counts]++;

  return (
    <div className="pf-body jobs-panel">
      <p className="pf-note">
        {counts.running} en cours · {counts.queued} en attente · {counts.failed} échouée{counts.failed > 1 ? 's' : ''}
        {model === false && <span className="pf-err"> · modèle de découpe absent du serveur : les analyses échouent</span>}
      </p>
      {ask ? (
        <div className="pf-confirm">
          <span>Tout réanalyser ? Chaque image de la bibliothèque repasse dans la file, même déjà analysée : cela peut prendre longtemps.</span>
          <div className="pf-acts">
            <button className="pf-btn" onClick={() => setAsk(false)}>
              Annuler
            </button>
            <button className="pf-btn danger" onClick={() => void reanalyse('toutes')}>
              Tout réanalyser
            </button>
          </div>
        </div>
      ) : (
        <div className="pf-acts">
          <button className="pf-btn" onClick={() => void reanalyse('manquantes')} title="Met en file les images de la bibliothèque qui n'ont pas encore leurs objets découpés">
            Analyser les images manquantes
          </button>
          <button className="pf-btn" onClick={() => setAsk(true)} title="Refait l'analyse de toutes les images, par exemple après un changement de modèle">
            Tout réanalyser
          </button>
        </div>
      )}
      {info && <p className="pf-note">{info}</p>}
      <div className="seg jobs-filter">
        {FILTERS.map(([k, n]) => (
          <button key={k} className={filter === k ? 'on' : ''} onClick={() => setFilter(k)}>
            {n}
          </button>
        ))}
      </div>
      {err && <p className="pf-note pf-err">{err}</p>}
      {!rows && !err && <p className="pf-note">Chargement…</p>}
      {rows && !shown.length && <p className="pf-note">Aucune tâche.</p>}
      <ul className="jobs-list">
        {shown.map((j) => (
          <li key={j.id} className={`job ${j.state}`}>
            <button className="job-head" onClick={() => setOpen(open === j.id ? null : j.id)} aria-expanded={open === j.id}>
              <span className={`job-state ${j.state}`}>{STATES[j.state]}</span>
              <span className="job-title">
                <b>{j.title}</b>
                <small>
                  {KINDS[j.kind] ?? j.kind} · {j.ownerName ? `${j.ownerName} (${j.owner})` : j.owner}
                  {j.team ? ` · ${j.team}` : ''}
                </small>
              </span>
            </button>
            {(j.state === 'running' || j.state === 'queued') && (
              <div className="job-progress">
                {j.state === 'running' && (
                  <span className="job-bar">
                    <i style={{ width: `${Math.round(j.progress * 100)}%` }} />
                  </span>
                )}
                <small>{j.state === 'queued' ? (j.rank === 1 ? 'Prochaine dans la file' : `${j.rank ?? '?'}ᵉ dans la file`) : `${Math.round(j.progress * 100)} % · ${j.step ?? ''}`}</small>
              </div>
            )}
            {j.state === 'failed' && <p className="pf-note pf-err">{j.error}</p>}
            {j.state === 'done' && j.result && (
              <p className="pf-note">
                {Object.entries(j.result)
                  .map(([k, v]) => `${v} ${k}`)
                  .join(' · ')}
              </p>
            )}
            {open === j.id && (
              <dl className="pf-dl job-detail">
                <dt>Demandée</dt>
                <dd>{hhmm(j.createdAt)}</dd>
                <dt>Commencée</dt>
                <dd>{hhmm(j.startedAt)}</dd>
                <dt>Finie</dt>
                <dd>{hhmm(j.finishedAt)}</dd>
                <dt>Durée</dt>
                <dd>{dur(j.startedAt, j.finishedAt) || '—'}</dd>
                <dt>Attente</dt>
                <dd>{dur(j.createdAt, j.startedAt ?? (j.state === 'queued' ? undefined : j.finishedAt)) || '—'}</dd>
                <dt>Propriétaire</dt>
                <dd>{j.ownerName ? `${j.ownerName} · ${j.owner}` : j.owner}</dd>
                {j.team && (
                  <>
                    <dt>Équipe</dt>
                    <dd>{j.team}</dd>
                  </>
                )}
                <dt>Tâche</dt>
                <dd>
                  <small>{j.id}</small>
                </dd>
                {j.key && (
                  <>
                    <dt>Image</dt>
                    <dd>
                      <small>{j.key}</small>
                    </dd>
                  </>
                )}
              </dl>
            )}
            {(j.state === 'queued' || j.state === 'running' || j.state === 'failed' || j.state === 'cancelled') && (
              <div className="pf-acts">
                {(j.state === 'queued' || j.state === 'running') && (
                  <button className="pf-btn" onClick={() => void act(j.id, 'cancel')}>
                    Annuler
                  </button>
                )}
                {(j.state === 'failed' || j.state === 'cancelled') && (
                  <button className="pf-btn" onClick={() => void act(j.id, 'retry')}>
                    Relancer
                  </button>
                )}
              </div>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
