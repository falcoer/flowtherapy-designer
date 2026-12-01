import { useEffect, useState } from "react";

/*
 * Statistiques de rendu (administrateurs) : chaque image de l'espace de travail note son temps de dessin (le code qui
 * peint la page) et le retard qu'elle impose à la peinture du canevas par le navigateur. Le panneau en tire la durée
 * d'une image, le nombre d'images par seconde qu'on peut en attendre, et une petite courbe des dernières images.
 */

export type RenderSample = { at: number; draw: number; paint: number };

const MAX = 120;
const samples: RenderSample[] = [];
let count = 0;

/** Note une image : `draw` le dessin (ms), `paint` le retard de la peinture qui suit (ms). */
export function noteRender(draw: number, paint: number) {
  samples.push({ at: performance.now(), draw, paint });
  if (samples.length > MAX) samples.shift();
  count++;
}

const median = (xs: number[]) => {
  if (!xs.length) return 0;
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
};
const ms = (x: number) =>
  x >= 100 ? `${Math.round(x)}` : x >= 10 ? x.toFixed(0) : x.toFixed(1);

const PREF = "ftd-render-stats";
export const statsPref = () => {
  try {
    return localStorage.getItem(PREF) === "1";
  } catch {
    return false;
  }
};
export const setStatsPref = (on: boolean) => {
  try {
    if (on) localStorage.setItem(PREF, "1");
    else localStorage.removeItem(PREF);
  } catch {
    /* stockage indisponible */
  }
};

/**
 * Panneau flottant : il se relit quatre fois par seconde (son propre état, l'atelier n'est pas redessiné), et
 * reste ouvert pendant qu'on travaille.
 */
export function RenderStats(p: { onClose: () => void }) {
  const [, tick] = useState(0);
  useEffect(() => {
    let seen = -1;
    const t = window.setInterval(() => {
      if (count !== seen) {
        seen = count;
        tick((n) => n + 1);
      }
    }, 250);
    return () => clearInterval(t);
  }, []);
  const S = samples;
  const last = S[S.length - 1];
  const tot = S.map((s) => s.draw + s.paint);
  // les 30 dernières images : assez pour lisser, assez court pour suivre un geste
  const recent = tot.slice(-30);
  const med = median(recent);
  const worst = recent.length ? Math.max(...recent) : 0;
  // une image ne s'affiche pas plus vite que l'écran (60 i/s)
  const fps = med > 0 ? Math.min(60, 1000 / Math.max(med, 1000 / 60)) : 0;
  const W = 240;
  const H = 56;
  // échelle sur le gros des images (90 %) : un chargement de plusieurs secondes ne tasse pas la courbe, il sort par le haut
  const top = Math.max(
    1000 / 24,
    1.25 *
      (tot.length
        ? [...tot].sort((a, b) => a - b)[Math.floor(0.9 * (tot.length - 1))]!
        : 0),
  );
  const y = (v: number) => H - 2 - (Math.min(v, top) / top) * (H - 6);
  // les images les plus récentes à droite
  const x = (i: number) => W - ((S.length - 1 - i) * W) / (MAX - 1);
  const line = (vs: number[]) =>
    vs
      .map((v, i) => `${i ? "L" : "M"}${x(i).toFixed(1)} ${y(v).toFixed(1)}`)
      .join("");
  const area = tot.length
    ? `${line(tot)}L${x(tot.length - 1).toFixed(1)} ${H}L${x(0).toFixed(1)} ${H}Z`
    : "";
  const tone = fps >= 50 ? "good" : fps >= 24 ? "mid" : "bad";
  return (
    <div
      className="rs-panel"
      onPointerDown={(e) => e.stopPropagation()}
      role="dialog"
      aria-label="Statistiques de rendu"
    >
      <div className="rs-head">
        <b>Rendu</b>
        <small>
          {count
            ? `${count} image${count > 1 ? "s" : ""}`
            : "en attente d’une image"}
        </small>
        <button
          className="lamp-close"
          onClick={p.onClose}
          title="Fermer les statistiques"
          aria-label="Fermer"
        >
          ×
        </button>
      </div>
      <div className="rs-nums">
        <div className={`rs-fps rs-${tone}`}>
          <b>{count ? Math.round(fps) : "–"}</b>
          <small>i/s</small>
        </div>
        <div className="rs-ms">
          <span>
            Image <b>{count ? ms(med) : "–"}</b> ms
          </span>
          <small>
            dernière {last ? ms(last.draw + last.paint) : "–"} · pire{" "}
            {count ? ms(worst) : "–"}
          </small>
          <small>
            dessin {last ? ms(last.draw) : "–"} · peinture{" "}
            {last ? ms(last.paint) : "–"}
          </small>
        </div>
      </div>
      <svg
        className="rs-curve"
        viewBox={`0 0 ${W} ${H}`}
        width={W}
        height={H}
        aria-label="Temps de rendu des dernières images"
      >
        {/* repères : 60 et 30 images par seconde */}
        {[1000 / 60, 1000 / 30].map((v) => (
          <g key={v}>
            <line x1={0} x2={W} y1={y(v)} y2={y(v)} className="rs-grid" />
            {/* 60 à gauche, 30 à droite : proches l'un de l'autre, les deux libellés ne se chevauchent pas */}
            <text
              x={v < 20 ? 2 : W - 2}
              y={y(v) - 2}
              textAnchor={v < 20 ? "start" : "end"}
              className="rs-lab"
            >
              {Math.round(1000 / v)} i/s
            </text>
          </g>
        ))}
        {area && <path d={area} className="rs-area" />}
        {tot.length > 1 && <path d={line(tot)} className="rs-line" />}
      </svg>
      <small className="rs-note">
        Temps d’une image de l’espace de travail (médiane des 30 dernières),
        projeté en images par seconde.
      </small>
    </div>
  );
}
