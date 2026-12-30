// Tableau de bord : carte du jour, tendance, corrélations, comparaison avec Garmin.
import { tout, reglages, enDemo } from './db.js';
import { serie, analyser, alertes, lectureCommune, moyenne7, base, correlation, niveau, BASE_MIN } from './readiness.js';
import { choix } from './formulaires.js';
import { decaler, isoLocal, courtFr, jourFr, moyenne, nb, e, POSITIONS, CHOIX_POSITION } from './outils.js';

const C = { bleu: '#338ced', bande: 'rgba(51,140,237,.16)', point: '#a6a6a6', trait: '#2c2c2c', texte: '#a6a6a6', carte: '#191919' };
const axe = (titre, plus = {}) => ({ grid: { color: C.trait }, border: { display: false }, title: { display: true, text: titre, color: C.texte }, ticks: { color: C.texte, maxTicksLimit: 6, maxRotation: 0 }, ...plus });

export async function ecranTableau(zone) {
  const [mesures, ressentis, R] = await Promise.all([tout('mesures'), tout('ressentis'), reglages()]);
  const graphes = [], detruire = () => graphes.splice(0).forEach((g) => g.destroy());
  const auj = isoLocal();
  if (!mesures.some((m) => !m.exclue)) {
    zone.innerHTML = `<h1>Tableau de bord</h1><div class="carte"><p>Pas encore de mesure. Fais la première demain au réveil, ou importe ton historique dans <a href="#plus">Plus</a>.</p>${enDemo() ? '' : '<p><a href="?demo=1#tableau">Voir un exemple avec des données inventées</a></p>'}</div>`;
    return;
  }
  let jours = 30, position = R.position;
  zone.innerHTML = '<h1>Tableau de bord</h1><div class="pile" style="margin-bottom:14px"><div data-pos></div></div><div data-jour></div><div data-per style="margin-bottom:14px"></div><div data-reste></div>';
  zone.querySelector('[data-pos]').append(choix('Position', CHOIX_POSITION, position, (v) => { position = v; rendre(); }));
  zone.querySelector('[data-per]').append(choix('Période', [7, 30, 90].map((n) => [n, `${n} jours`]), jours, (v) => { jours = v; rendre(); }));

  function rendre() {
    detruire();
    // « Les deux » : lecture commune en haut, une courbe par position ; les nuages de points suivent allongé.
    const deux = position === 'deux', vues = deux ? ['allonge', 'debout'] : [position], principale = vues[0];
    const series = Object.fromEntries(vues.map((p) => [p, serie(mesures, 'ceinture', p)]));
    const s = series[principale], garmin = serie(mesures, 'garmin', 'nuit');
    // Sans mesure ce matin (démo comprise), on montre la dernière, avec sa date.
    const dernier = vues.flatMap((p) => Object.keys(series[p])).filter((j) => j <= auj).sort().at(-1);
    const a = dernier && analyser(s, dernier), lus = dernier ? vues.map((p) => [p, analyser(series[p], dernier)]) : [];
    const bloc = (liste) => `<div class="carte">${liste.map((x) => `<div class="alerte"><b class="etat ${x.niveau}">${e(x.titre)}</b><p class="doux">${e(x.texte)}</p></div>`).join('')}</div>`;
    const quand = dernier === auj ? "Aujourd'hui" : dernier ? 'Dernière mesure, ' + jourFr(dernier) : '';
    zone.querySelector('[data-jour]').innerHTML = !dernier ? `<div class="carte">Aucune mesure à la ceinture ${deux ? 'allongé ou debout' : `en position ${POSITIONS[position].toLowerCase()}`}.</div>`
      : deux ? `${bloc(lectureCommune(mesures, dernier, R.blessure))}<div class="carte"><p class="doux">${quand}</p>${lus.map(([p, x]) => `<h2 style="margin-top:12px">${POSITIONS[p]}</h2>${x ? `<dl class="valeurs"><div><dt>Préparation</dt><dd>${nb(x.score, 1)} <small>/10</small></dd></div><div><dt>RMSSD</dt><dd>${nb(x.mesure.rmssd)} <small>ms</small></dd></div><div><dt>FC, tendance</dt><dd>${nb(x.mesure.fcMoy)} ${x.tendance ?? ''}</dd></div></dl>${x.score == null ? `<p class="doux">Base en cours, ${Math.min(x.base.n + 1, BASE_MIN)} matins sur ${BASE_MIN}</p>` : ''}` : '<p class="doux">Pas mesuré ce jour-là.</p>'}`).join('')}</div>` : `<div class="carte">
      <p class="doux">${quand}</p>
      <div class="score"><strong>${nb(a.score, 1)}<small> /10</small></strong><span class="etat ${niveau(a.score)}">${a.score == null ? `Base en cours, ${Math.min(a.base.n + 1, BASE_MIN)} matins sur ${BASE_MIN}` : 'Score de préparation'}</span></div>
      <dl class="valeurs"><div><dt>RMSSD</dt><dd>${nb(a.mesure.rmssd)} <small>ms</small></dd></div><div><dt>FC de repos</dt><dd>${nb(a.mesure.fcMoy)}</dd></div><div><dt>Tendance 7 j</dt><dd>${a.tendance ?? '–'}</dd></div></dl></div>
      ${bloc(alertes(s, dernier, R.blessure))}`;

    const liste = Array.from({ length: jours }, (_, i) => decaler(auj, i - jours + 1));
    const parJour = Object.fromEntries(ressentis.map((r) => [r.date, r]));
    const paires = (champ) => liste.filter((j) => s[j] && parJour[j]?.[champ] != null).map((j) => ({ x: parJour[j][champ], y: Math.log(s[j].rmssd), j }));
    const charge = paires('charge'), sommeil = paires('sommeilH');
    const comp = liste.filter((j) => s[j] && garmin[j]).map((j) => ({ x: s[j].rmssd, y: garmin[j].rmssd, j }));
    const phrase = (p) => { const r = correlation(p); return r == null ? `${p.length} jour${p.length > 1 ? 's' : ''} sur la période : il en faut 10 pour chiffrer le lien.` : `Lien ${Math.abs(r) < 0.3 ? 'faible' : Math.abs(r) < 0.5 ? 'modéré' : 'fort'} (r = ${nb(r, 2)}, ${p.length} jours).`; };
    const ecart = comp.length ? moyenne(comp.map((p) => p.y - p.x)) : null;

    zone.querySelector('[data-reste]').innerHTML = `
      <section class="carte"><h2>Évolution de la VFC</h2>${vues.map((p) => `<p class="doux" style="margin-top:8px">${POSITIONS[p]}, ln(RMSSD)</p><div class="toile"><canvas id="g1-${p}" role="img" aria-label="Courbe de ln(RMSSD), ${POSITIONS[p].toLowerCase()}"></canvas></div>`).join('')}
        <p class="legende"><span><i style="background:${C.point};width:8px"></i>Mesure du jour</span><span><i style="background:${C.bleu};height:3px"></i>Moyenne 7 jours</span><span><i style="background:#1d3c5c"></i>Plage normale</span></p>
        ${vues.some((p) => base(series[p], auj).mu == null) ? `<p class="doux">La plage normale apparaît après ${BASE_MIN} matins.</p>` : ''}</section>
      <section class="carte"><h2>VFC et charge de la veille</h2><p class="doux">${deux ? 'Mesure allongé. ' : ''}${phrase(charge)}</p>${charge.length ? '<div class="toile"><canvas id="g2" role="img" aria-label="Nuage de points VFC et charge"></canvas></div>' : ''}</section>
      <section class="carte"><h2>VFC et sommeil</h2><p class="doux">${deux ? 'Mesure allongé. ' : ''}${phrase(sommeil)}</p>${sommeil.length ? '<div class="toile"><canvas id="g3" role="img" aria-label="Nuage de points VFC et sommeil"></canvas></div>' : ''}</section>
      <section class="carte"><h2>Ceinture et Garmin</h2><p class="doux">${ecart == null ? 'Saisis ou importe ta VFC de nuit Garmin pour la comparer.' : `Garmin donne en moyenne ${nb(Math.abs(ecart), 1)} ms de ${ecart < 0 ? 'moins' : 'plus'} que la ceinture (${comp.length} jour${comp.length > 1 ? 's' : ''}). Un écart est normal : la montre mesure toute la nuit, la ceinture quelques minutes au réveil. Compare surtout le sens d'évolution.`}</p>
        ${comp.length ? '<div class="toile"><canvas id="g4" role="img" aria-label="Nuage de points ceinture et Garmin"></canvas></div>' : ''}</section>`;

    const Chart = globalThis.Chart;
    const commun = { responsive: true, maintainAspectRatio: false, animation: false, plugins: { legend: { display: false } } };
    const ligne = (data, o) => ({ data, borderWidth: 0, pointRadius: 0, pointHitRadius: 0, spanGaps: false, ...o });
    for (const p of vues) {
      const sp = series[p], l = liste.map((j) => (sp[j] ? Math.log(sp[j].rmssd) : null)), m7 = liste.map((j) => moyenne7(sp, j)), b = liste.map((j) => base(sp, j));
      graphes.push(new Chart(document.getElementById(`g1-${p}`), { type: 'line',
      data: { labels: liste.map(courtFr), datasets: [
        ligne(m7, { borderColor: C.bleu, borderWidth: 2, borderJoinStyle: 'round', order: 2 }),
        ligne(l, { showLine: false, pointRadius: jours > 30 ? 3 : 4, backgroundColor: C.point, pointBackgroundColor: C.point, pointBorderColor: C.carte, pointBorderWidth: 1, order: 1 }),
        ligne(b.map((x) => x.haut ?? null), { order: 4 }),
        ligne(b.map((x) => x.bas ?? null), { fill: '-1', backgroundColor: C.bande, order: 3 })] },
      options: { ...commun, interaction: { mode: 'index', intersect: false }, scales: { x: axe('', { title: { display: false }, grid: { display: false } }), y: axe('ln(RMSSD)', { grace: '10%' }) },
        plugins: { legend: { display: false }, tooltip: { displayColors: false, filter: (t) => t.datasetIndex < 3 && t.raw != null, callbacks: { label: (t) => t.datasetIndex === 2 ? `Plage normale : ${nb(Math.exp(b[t.dataIndex].bas))} à ${nb(Math.exp(b[t.dataIndex].haut))} ms` : `${t.datasetIndex ? 'Mesure' : 'Moyenne 7 jours'} : ${nb(t.raw, 2)}, soit ${nb(Math.exp(t.raw))} ms` } } } } }));
    }
    const nuage = (id, points, x, y, unite, plus = []) => {
      const el = document.getElementById(id);
      if (el) graphes.push(new Chart(el, { type: 'scatter', data: { datasets: [{ data: points, backgroundColor: C.bleu, borderColor: C.carte, borderWidth: 1.5, pointRadius: 5, pointHoverRadius: 7 }, ...plus] },
        options: { ...commun, scales: { x: axe(x, id === 'g2' ? { beginAtZero: true } : { grace: '5%' }), y: axe(y, { grace: '5%' }) }, plugins: { legend: { display: false }, tooltip: { displayColors: false, filter: (t) => t.datasetIndex === 0, callbacks: { title: (t) => t[0] ? jourFr(t[0].raw.j) : '', label: (t) => unite(t.raw) } } } } }));
    };
    nuage('g2', charge, 'Charge de la veille (RPE × min)', 'ln(RMSSD)', (p) => `Charge ${nb(p.x)}, ${nb(Math.exp(p.y))} ms`);
    nuage('g3', sommeil, 'Heures de sommeil', 'ln(RMSSD)', (p) => `${nb(p.x, 1)} h, ${nb(Math.exp(p.y))} ms`);
    const v = comp.flatMap((p) => [p.x, p.y]), bout = [Math.min(...v), Math.max(...v)];
    nuage('g4', comp, 'Ceinture (ms)', 'Garmin nuit (ms)', (p) => `Ceinture ${nb(p.x)} ms, Garmin ${nb(p.y)} ms`,
      [{ type: 'line', data: bout.map((x) => ({ x, y: x })), borderColor: C.point, borderWidth: 1.5, borderDash: [6, 4], pointRadius: 0, pointHitRadius: 0 }]);
    if (comp.length) document.getElementById('g4').parentElement.insertAdjacentHTML('afterend', '<p class="legende">Pointillés : les deux appareils donneraient la même valeur.</p>');
  }
  rendre();
  return detruire;
}
