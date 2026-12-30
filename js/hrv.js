// Calculs de VFC à partir des intervalles RR (en millisecondes).
// Un `null` dans la liste signale une coupure du signal : on ne compare jamais deux
// battements situés de part et d'autre.
import { moyenne, ecartType, mediane } from './outils.js';

export const BATTEMENTS_MIN = 60;

const loin = (a, b, seuil) => b == null || Math.abs(a - b) / b > seuil;

/**
 * Repère les artefacts. Un battement est écarté s'il est impossible (< 300 ou > 2500 ms), ou si :
 *   1. il s'éloigne de plus de `seuil` (20 %) de la médiane des 10 battements voisins,
 *   2. ET il sort nettement (4 fois) de la variation habituelle de cette mesure,
 *   3. ET il est isolé : plus de `seuil` d'écart avec le battement d'avant ET celui d'après
 *      (ou écart énorme, > 45 % : battement compté en double ou manqué).
 * La 3e condition est essentielle avec une VFC élevée : une inspiration profonde raccourcit
 * 2 ou 3 battements DE SUITE de 25 à 30 %. Sur de vraies mesures, le simple filtre à 20 %
 * effaçait ces battements normaux et faisait perdre jusqu'à 19 % de RMSSD.
 * @returns {boolean[]} true = battement gardé
 */
export function trierBattements(rr, seuil = 0.2) {
  const ecarts = rr.map((v, i) => {
    if (v == null) return null;
    const voisins = [];
    for (let j = i - 1; j >= 0 && j >= i - 5 && rr[j] != null; j--) voisins.push(rr[j]);
    for (let j = i + 1; j < rr.length && j <= i + 5 && rr[j] != null; j++) voisins.push(rr[j]);
    if (voisins.length < 3) return { rel: 0, abs: 0 };
    const med = mediane(voisins);
    return { rel: Math.abs(v - med) / med, abs: Math.abs(v - med) };
  });
  const reels = ecarts.filter(Boolean).map((x) => x.abs);
  const habituel = reels.length ? mediane(reels) : 0;
  return rr.map((v, i) => {
    if (v == null || v < 300 || v > 2500) return false;
    const { rel, abs } = ecarts[i];
    return !(rel > seuil && abs > 4 * habituel && (rel > 0.45 || (loin(v, rr[i - 1], seuil) && loin(v, rr[i + 1], seuil))));
  });
}

/** Tous les indicateurs d'une mesure. Lance une erreur lisible si le signal ne suffit pas. */
export function calculer(rr, seuil = 0.2) {
  const garde = trierBattements(rr, seuil);
  const total = rr.filter((v) => v != null).length;
  const bons = rr.filter((_, i) => garde[i]);
  if (bons.length < BATTEMENTS_MIN) throw new Error(`Seulement ${bons.length} battements exploitables : il en faut au moins ${BATTEMENTS_MIN}.`);

  // Écarts entre battements voisins : uniquement si les deux sont bons. Rien n'est inventé.
  const diffs = [];
  for (let i = 1; i < rr.length; i++) if (garde[i] && garde[i - 1]) diffs.push(rr[i] - rr[i - 1]);
  if (diffs.length < BATTEMENTS_MIN / 2) throw new Error('Signal trop haché pour calculer la VFC.');

  // FC min : moyenne sur 5 battements de suite, pour ne pas dépendre d'un seul battement.
  let fcMin = Infinity;
  for (let i = 4; i < rr.length; i++) {
    if ([0, 1, 2, 3, 4].every((k) => garde[i - k])) fcMin = Math.min(fcMin, 60000 / moyenne(rr.slice(i - 4, i + 1)));
  }
  const rmssd = Math.sqrt(moyenne(diffs.map((d) => d * d)));
  const fcMoy = 60000 / moyenne(bons);
  return {
    rmssd, lnrmssd: Math.log(rmssd), sdnn: ecartType(bons),
    pnn50: (100 * diffs.filter((d) => Math.abs(d) > 50).length) / diffs.length,
    fcMoy, fcMin: isFinite(fcMin) ? fcMin : fcMoy,
    artefacts: (100 * (total - bons.length)) / total, battements: total,
  };
}

/** Qualité d'après la part de battements écartés. */
export const qualite = (pct) =>
  pct <= 2 ? { cle: 'bon', texte: 'Signal bon' } : pct <= 10 ? { cle: 'moyen', texte: 'Signal moyen' } : { cle: 'mauvais', texte: 'Signal mauvais' };

/** Retire les `s` premières secondes d'une liste de RR (fichier importé, sans horodatage). */
export function retirerDebut(rr, s) {
  let t = 0;
  return rr.filter((v) => { t += (v ?? 0) / 1000; return t > s; });
}

/** Début à écarter, en secondes. Réduit sur une mesure courte, sinon il ne resterait rien. */
export const retraitPour = (minutes, reglage) => (minutes >= 3.5 ? reglage : Math.min(reglage, 30));
export const minutesDe = (rr) => rr.reduce((s, v) => s + (v ?? 0), 0) / 60000;

/**
 * Refait les calculs d'une mesure avec les réglages actuels, depuis ses battements d'origine.
 * Renvoie null s'il n'y a rien à refaire : valeur saisie ou corrigée à la main, ou signal insuffisant.
 * Sans `brut`, le début avait déjà été coupé à l'enregistrement : on ne coupe pas une 2e fois.
 */
export function recalculer(m, { retrait, seuil }) {
  if (!m.rr?.length || m.corrigee) return null;
  const utile = m.brut ? retirerDebut(m.rr, retraitPour(minutesDe(m.rr), retrait)) : m.rr;
  try {
    const r = calculer(utile, seuil / 100);
    return { ...m, ...r, duree: minutesDe(utile), exclue: m.exclue || r.artefacts > 10 };
  } catch { return null; }
}

/**
 * Cohérence cardiaque : part (en %) de la variation du cœur concentrée autour du rythme
 * respiratoire guidé (0,1 Hz = 6 cycles/min), sur l'ensemble 0,04–0,4 Hz.
 */
export function coherence(rr, cible = 0.1) {
  const garde = trierBattements(rr);
  const t = [], y = [];
  let h = 0;
  rr.forEach((v, i) => { h += (v ?? 0) / 1000; if (garde[i]) { t.push(h); y.push(v); } });
  if (y.length < BATTEMENTS_MIN || t.at(-1) - t[0] < 60) return null;
  // Rééchantillonnage régulier à 4 Hz, puis retrait de la pente et fenêtre de Hann.
  const pas = 0.25, z = [];
  for (let x = t[0], k = 0; x <= t.at(-1); x += pas) {
    while (k < t.length - 2 && t[k + 1] < x) k++;
    z.push(y[k] + ((y[k + 1] - y[k]) * (x - t[k])) / (t[k + 1] - t[k]));
  }
  const n = z.length, mz = moyenne(z), mi = (n - 1) / 2;
  let num = 0, den = 0;
  z.forEach((v, i) => { num += (i - mi) * (v - mz); den += (i - mi) ** 2; });
  const w = z.map((v, i) => (v - mz - (num / den) * (i - mi)) * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (n - 1))));
  const df = 1 / (n * pas);
  let proche = 0, tout = 0;
  for (let f = Math.ceil(0.04 / df) * df; f <= 0.4; f += df) {
    let re = 0, im = 0;
    for (let i = 0; i < n; i++) { const a = 2 * Math.PI * f * i * pas; re += w[i] * Math.cos(a); im -= w[i] * Math.sin(a); }
    const p = re * re + im * im;
    tout += p;
    if (Math.abs(f - cible) <= Math.max(0.015, 1.5 * df)) proche += p;
  }
  return tout ? (100 * proche) / tout : null;
}
