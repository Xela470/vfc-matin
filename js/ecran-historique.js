// Toutes les mesures, de la plus récente à la plus ancienne. Un appui ouvre la fiche.
import { tout } from './db.js';
import { ouvrirMesure, ouvrirRessenti } from './formulaires.js';
import { e, jourFr, nb, POSITIONS, SOURCES } from './outils.js';

export async function ecranHistorique(zone) {
  let limite = 30; // en jours
  async function rendre() {
    const [mesures, ressentis] = await Promise.all([tout('mesures'), tout('ressentis')]);
    const parJour = {};
    for (const m of mesures) (parJour[m.date] ??= []).push(m);
    const R = Object.fromEntries(ressentis.map((r) => [r.date, r]));
    const jours = [...new Set([...Object.keys(parJour), ...Object.keys(R)])].sort().reverse();
    const parId = Object.fromEntries(mesures.map((m) => [m.id, m]));
    const rang = (m) => `<button class="rang${m.exclue ? ' exclue' : ''}" data-id="${e(m.id)}"><span>${SOURCES[m.source]} · ${POSITIONS[m.position]}</span><b>${nb(m.rmssd)} ms</b>
      <span class="doux">${[m.heure, m.fcMoy != null && `FC ${nb(m.fcMoy)}`, m.exclue && 'hors tendance', ...m.tags, m.note].filter(Boolean).map(e).join(' · ')}</span></button>`;
    zone.innerHTML = `<h1>Historique</h1><button data-neuf>Saisir une valeur à la main</button>
      ${jours.length ? '' : '<p class="doux" style="margin-top:20px">Aucune mesure pour le moment.</p>'}
      ${jours.slice(0, limite).map((j) => `<h2 class="jour">${jourFr(j)}</h2>${(parJour[j] ?? []).sort((a, b) => a.heure.localeCompare(b.heure)).map(rang).join('')}
        <button class="rang" data-jour="${j}"><span>Ressenti</span><b>${R[j] ? 'Voir' : 'Ajouter'}</b><span class="doux">${R[j] ? [R[j].sommeilH != null && `${nb(R[j].sommeilH, 1)} h de sommeil`, R[j].charge != null && `charge ${nb(R[j].charge)}`].filter(Boolean).join(' · ') : ''}</span></button>`).join('')}
      ${jours.length > limite ? '<button data-suite style="margin-top:16px">Voir plus</button>' : ''}`;
    zone.querySelector('[data-neuf]').onclick = () => ouvrirMesure(null, rendre);
    zone.querySelectorAll('[data-id]').forEach((b) => (b.onclick = () => ouvrirMesure(parId[b.dataset.id], rendre)));
    zone.querySelectorAll('[data-jour]').forEach((b) => (b.onclick = () => ouvrirRessenti(b.dataset.jour, rendre)));
    const suite = zone.querySelector('[data-suite]');
    if (suite) suite.onclick = () => { limite += 30; rendre(); };
  }
  await rendre();
}
