// Lecture du matin : moyenne 7 jours, base 60 jours, bande de normalité, score et alertes.
// Chaque série (source + position) a SA base : allongé, debout et nuit ne se mélangent jamais.
// Aucun calcul ne regarde le futur du jour analysé.
import { decaler, moyenne, ecartType, nb } from './outils.js';

export const BASE_JOURS = 60, BASE_MIN = 14, BANDE = 0.75;
const SD_MIN = 0.05; // une base trop régulière ne doit pas rendre le score hypersensible
const borner = (x, a, b) => Math.min(b, Math.max(a, x));

/** {jour: mesure} pour une série. Si on a refait la mesure, la dernière du jour compte. */
export function serie(mesures, source, position) {
  const s = {};
  for (const m of mesures) {
    if (m.source !== source || m.position !== position || m.exclue || !(m.rmssd > 0)) continue;
    if (!s[m.date] || (m.heure || '') >= (s[m.date].heure || '')) s[m.date] = m;
  }
  return s;
}

const entre = (s, debut, fin) => Object.keys(s).filter((j) => j >= debut && j <= fin).map((j) => s[j]);
const lnDe = (ms) => ms.map((m) => Math.log(m.rmssd));

/** Moyenne glissante sur 7 jours (en ln), jour compris. null avant 3 mesures. */
export function moyenne7(s, jour) {
  const v = lnDe(entre(s, decaler(jour, -6), jour));
  return v.length >= 3 ? moyenne(v) : null;
}

/** Base des 60 jours AVANT ce jour. mu et sd sont null avant 14 matins. */
export function base(s, jour) {
  const ms = entre(s, decaler(jour, -BASE_JOURS), decaler(jour, -1));
  if (ms.length < BASE_MIN) return { n: ms.length, mu: null, sd: null };
  const v = lnDe(ms), mu = moyenne(v), sd = Math.max(SD_MIN, ecartType(v));
  const fc = ms.map((m) => m.fcMoy).filter((x) => x > 0);
  return { n: ms.length, mu, sd, bas: mu - BANDE * sd, haut: mu + BANDE * sd,
    fcMu: fc.length >= BASE_MIN ? moyenne(fc) : null, fcSd: fc.length >= BASE_MIN ? ecartType(fc) : null };
}

/**
 * Score sur 10. 7,5 = un matin normal.
 *   + 1,5 point par écart-type entre aujourd'hui et la moyenne des 7 jours précédents
 *   + 1 point par écart-type entre cette moyenne et la base de 60 jours
 * Le bonus s'arrête à +1 écart-type : une VFC très haute n'est pas toujours bon signe.
 */
export function analyser(s, jour) {
  const m = s[jour];
  if (!m) return null;
  const b = base(s, jour), l = Math.log(m.rmssd), m7 = moyenne7(s, jour);
  const avant = lnDe(entre(s, decaler(jour, -7), decaler(jour, -1)));
  const r = { mesure: m, ln: l, base: b, m7, score: null, etat: 'inconnu', tendance: null, fcHaute: false };
  const m7avant = moyenne7(s, decaler(jour, -7));
  if (b.mu == null) return r;
  if (m7 != null && m7avant != null) r.tendance = m7 - m7avant > 0.5 * b.sd ? '↑' : m7 - m7avant < -0.5 * b.sd ? '↓' : '→';
  r.etat = l < b.bas ? 'bas' : l > b.haut ? 'haut' : 'normal';
  r.fcHaute = b.fcMu != null && m.fcMoy > 0 && m.fcMoy - b.fcMu > Math.max(b.fcSd, 2);
  const ref = avant.length >= 3 ? moyenne(avant) : b.mu;   // semaine trouée : on compare à la base
  r.score = borner(7.5 + 1.5 * borner((l - ref) / b.sd, -3, 1) + borner((ref - b.mu) / b.sd, -2, 1), 1, 10);
  return r;
}

export const niveau = (score) => score == null ? 'gris' : score >= 7 ? 'vert' : score >= 4.5 ? 'orange' : 'rouge';

/** Alertes du jour : [{niveau, titre, texte}]. `blessure` = texte libre des réglages. */
export function alertes(s, jour, blessure = '') {
  const a = analyser(s, jour);
  if (!a) return [];
  if (a.base.mu == null) {
    const reste = BASE_MIN - a.base.n;
    return [{ niveau: 'gris', titre: 'Ta base se construit', texte: `Premier score dans ${reste} matin${reste > 1 ? 's' : ''} de mesure. D'ici là, ne change rien à ta journée d'après ces chiffres.` }];
  }
  const out = [], bas = [0, -1, -2].map((n) => analyser(s, decaler(jour, n))?.etat === 'bas');
  if (bas.every(Boolean)) out.push({ niveau: 'rouge', titre: 'VFC basse 3 jours de suite', texte: 'Sous ta plage normale depuis 3 matins : privilégie la récupération.' });
  else if (bas[0]) out.push({ niveau: 'orange', titre: 'VFC basse ce matin', texte: 'Un seul matin ne suffit pas à conclure. Fie-toi à tes sensations et regarde demain.' });
  if (a.fcHaute) out.push({ niveau: 'orange', titre: 'FC plus haute que d’habitude', texte: `${nb(a.mesure.fcMoy)} contre ${nb(a.base.fcMu)} en moyenne. Chaleur, manque d'eau, stress, mauvaise nuit ou début de maladie possibles.` });
  if (a.etat === 'haut') out.push({ niveau: 'gris', titre: 'VFC plus haute que d’habitude', texte: 'Bon signe si tu te sens frais. Avec les jambes lourdes après une grosse période, cela peut aussi accompagner une surcharge.' });
  if (!out.length && a.m7 != null && a.m7 >= a.base.bas && a.m7 <= a.base.haut) {
    out.push(blessure
      ? { niveau: 'vert', titre: 'VFC stable', texte: `Rien à signaler côté récupération. Ta blessure passe d'abord : ${blessure}.` }
      : { niveau: 'vert', titre: 'VFC stable', texte: 'Séance de qualité possible, si tu n’as ni douleur ni blessure.' });
  }
  // Matin normal, mais semaine hors de la plage : on le dit, sans donner de feu vert.
  if (!out.length) out.push({ niveau: 'gris', titre: 'Matin dans ta norme', texte: `Ta moyenne sur 7 jours est ${a.m7 == null ? 'incomplète' : a.m7 < a.base.bas ? 'plus basse' : 'plus haute'}${a.m7 == null ? '' : ' que ta plage habituelle'}. Regarde l'évolution des prochains matins.` });
  return out;
}

/**
 * Lecture commune allongé + debout : le même matin vu sous deux angles.
 * S'il manque une position ou sa base de 14 matins, on lit celle qui est prête.
 */
export function lectureCommune(mesures, jour, blessure = '') {
  const sc = serie(mesures, 'ceinture', 'allonge'), sd = serie(mesures, 'ceinture', 'debout');
  const c = analyser(sc, jour), d = analyser(sd, jour);
  if (!c || !d || c.base.mu == null || d.base.mu == null) {
    const s = c && (c.base.mu != null || !d || d.base.mu == null) ? sc : sd;
    const manque = c && d ? '' : c ? 'La mesure debout manque.' : d ? 'La mesure allongé manque.' : '';
    return alertes(s, jour, blessure).map((x, i) => (i || !manque ? x : { ...x, texte: `${x.texte} ${manque}` }));
  }
  const out = [], bas3 = (s) => [0, -1, -2].every((n) => analyser(s, decaler(jour, n))?.etat === 'bas');
  const c3 = bas3(sc), d3 = bas3(sd), fc = c.fcHaute || d.fcHaute, cb = c.etat === 'bas', db = d.etat === 'bas';
  const dire = (niveau, titre, texte) => out.push({ niveau, titre, texte });
  if (c3 || d3) dire('rouge', 'VFC basse 3 jours de suite', `${c3 && d3 ? 'Allongé et debout' : c3 ? 'Allongé' : 'Debout'}, sous ta plage normale depuis 3 matins : privilégie la récupération.`);
  if (cb && db && fc) dire('rouge', 'Les deux positions baissent, FC en hausse', "C'est le signal le plus net de ce test : séance facile ou repos, et surveille une maladie qui commence.");
  else if (cb && db) dire('orange', 'VFC basse dans les deux positions', "Ta FC n'a pas bougé. Allège si tes sensations vont dans le même sens, et regarde demain.");
  else if (cb) dire('orange', 'VFC basse allongé seulement', 'Se voit surtout après de la musculation dure. Un seul matin ne suffit pas : à confirmer demain.');
  else if (db) dire('orange', 'VFC basse debout seulement', "Ton corps encaisse moins bien le passage debout : fatigue, nuit courte ou manque d'eau possibles. À confirmer demain.");
  else if (fc) dire('orange', 'VFC normale, FC plus haute que d’habitude', "Chaleur, manque d'eau, stress, douleur ou mauvaise nuit peuvent suffire. À confirmer demain.");
  else if (c.etat === 'haut') dire('gris', 'VFC allongé plus haute que d’habitude', 'Bon signe si tu te sens frais. Avec les jambes lourdes après une grosse période, cela peut aussi accompagner une surcharge.');
  else dire('vert', 'Dans ta norme, allongé et debout', blessure ? `Rien à signaler côté récupération. Ta blessure passe d'abord : ${blessure}.` : 'Séance de qualité possible, si tu n’as ni douleur ni blessure.');
  return out;
}

/** Corrélation de Pearson. null avant 10 points : en dessous, le chiffre ne veut rien dire. */
export function correlation(points) {
  if (points.length < 10) return null;
  const mx = moyenne(points.map((p) => p.x)), my = moyenne(points.map((p) => p.y));
  let xy = 0, xx = 0, yy = 0;
  for (const { x, y } of points) { xy += (x - mx) * (y - my); xx += (x - mx) ** 2; yy += (y - my) ** 2; }
  return xx && yy ? xy / Math.sqrt(xx * yy) : null;
}
