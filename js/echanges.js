// Export et import : CSV, JSON (sauvegarde complète) et export brut d'Elite HRV (.zip ou .txt).
import { dateValide, isoLocal, lireNombre, nouvelId, POSITIONS, SOURCES } from './outils.js';
import { calculer, retirerDebut, retraitPour, minutesDe } from './hrv.js';

// ── Contrôle de tout ce qui entre ────────────────────────────────────────────
const BORNES = { rmssd: [1, 400], sdnn: [0, 500], pnn50: [0, 100], fcMoy: [25, 220], fcMin: [20, 220], artefacts: [0, 100], duree: [0, 60] };
const BORNES_R = { sommeilH: [0, 16], sommeil: [1, 5], fatigue: [1, 5], courbatures: [1, 5], stress: [1, 5], humeur: [1, 5], rpe: [0, 10], duree: [0, 1440], charge: [0, 14400] };
const dans = (v, [a, b]) => { const x = lireNombre(v); return x != null && x >= a && x <= b ? x : null; };

/** Renvoie une mesure propre, ou null si la date ou le RMSSD manque ou est absurde. */
export function validerMesure(m) {
  const date = String(m?.date ?? '');
  if (!dateValide(date) || date > isoLocal()) return null;
  const o = { id: String(m.id || nouvelId()).slice(0, 80), date, heure: /^([01]\d|2[0-3]):[0-5]\d$/.test(m.heure) ? m.heure : '' };
  o.source = Object.hasOwn(SOURCES, m.source) ? m.source : 'autre';
  o.position = Object.hasOwn(POSITIONS, m.position) ? m.position : 'allonge';
  for (const k in BORNES) o[k] = dans(m[k], BORNES[k]);
  if (o.rmssd == null) return null;
  o.note = String(m.note ?? '').slice(0, 500);
  o.tags = (Array.isArray(m.tags) ? m.tags : String(m.tags ?? '').split('|')).map((t) => String(t).trim().slice(0, 30)).filter(Boolean).slice(0, 12);
  o.exclue = m.exclue === true || /^(1|oui|true)$/i.test(m.exclue ?? '');
  if (m.brut === true) o.brut = true;           // rr contient aussi le début écarté
  if (m.corrigee === true) o.corrigee = true;   // valeur changée à la main : jamais recalculée
  if (Array.isArray(m.rr)) o.rr = m.rr.slice(0, 5000).map((v) => (v == null ? null : dans(v, [1, 10000])));
  return o;
}

export function validerRessenti(r) {
  const date = String(r?.date ?? '');
  if (!dateValide(date) || date > isoLocal()) return null;
  const o = { date };
  for (const k in BORNES_R) o[k] = dans(r[k], BORNES_R[k]);
  if (o.rpe != null && o.duree != null) o.charge = o.rpe * o.duree;
  return Object.values(o).filter((v) => v != null).length > 1 ? o : null;
}

// ── CSV ──────────────────────────────────────────────────────────────────────
// [en-tête, table, champ]
const COLONNES = [
  ['date', '*', 'date'], ['heure', 'm', 'heure'], ['source', 'm', 'source'], ['position', 'm', 'position'],
  ['rmssd', 'm', 'rmssd'], ['ln_rmssd', 'm', 'ln'], ['sdnn', 'm', 'sdnn'], ['pnn50', 'm', 'pnn50'],
  ['fc_moyenne', 'm', 'fcMoy'], ['fc_min', 'm', 'fcMin'], ['artefacts_pct', 'm', 'artefacts'], ['duree_min', 'm', 'duree'],
  ['sommeil_h', 'r', 'sommeilH'], ['sommeil_note', 'r', 'sommeil'], ['fatigue', 'r', 'fatigue'], ['courbatures', 'r', 'courbatures'],
  ['stress', 'r', 'stress'], ['humeur', 'r', 'humeur'], ['rpe_veille', 'r', 'rpe'], ['entrainement_min', 'r', 'duree'], ['charge_veille', 'r', 'charge'],
  ['tags', 'm', 'tags'], ['note', 'm', 'note'], ['exclue', 'm', 'exclue']];
// Autres noms acceptés à l'import (sans accents ni espaces)
const ALIAS = { jour: 'date', time: 'heure', hrv: 'rmssd', vfc: 'rmssd', vfcms: 'rmssd', fc: 'fcmoyenne', fcrepos: 'fcmoyenne', hr: 'fcmoyenne', restinghr: 'fcmoyenne',
  sommeil: 'sommeilh', sleep: 'sommeilh', charge: 'chargeveille', notes: 'note' };
const cle = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');
const VERS = Object.fromEntries(COLONNES.map(([n, t, c]) => [cle(n), [t, c]]));

export function versCsv(mesures, ressentis) {
  const parJour = Object.fromEntries(ressentis.map((r) => [r.date, r]));
  const vus = new Set(), lignes = [];
  const val = (v) => v == null ? '' : typeof v === 'number' ? String(+v.toFixed(3)) : v === true ? 'oui' : v === false ? '' : Array.isArray(v) ? v.join('|') : String(v);
  // Une cellule de texte qui commence par = + - @ serait exécutée comme formule par un tableur.
  const cellule = (v) => { let s = val(v); if (typeof v === 'string' && /^[=+\-@]/.test(s)) s = "'" + s; return /[;"\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  const ligne = (date, m, r) => lignes.push(COLONNES.map(([, t, c]) => cellule(t === '*' ? date : t === 'r' ? r?.[c] : c === 'ln' ? m && Math.log(m.rmssd) : m?.[c])).join(';'));
  for (const m of [...mesures].sort((a, b) => (a.date + a.heure).localeCompare(b.date + b.heure))) {
    ligne(m.date, m, vus.has(m.date) ? null : parJour[m.date]);   // le ressenti n'est écrit qu'une fois par jour
    vus.add(m.date);
  }
  for (const r of ressentis) if (!vus.has(r.date)) ligne(r.date, null, r);
  return '\ufeff' + COLONNES.map((c) => c[0]).join(';') + '\n' + lignes.join('\n') + '\n';
}

function decouper(texte, sep) {
  const lignes = [[]];
  let c = '', dansG = false;
  for (let i = 0; i < texte.length; i++) {
    const x = texte[i];
    if (dansG) { if (x === '"') { if (texte[i + 1] === '"') { c += '"'; i++; } else dansG = false; } else c += x; }
    else if (x === '"' && c === '') dansG = true;
    else if (x === sep) { lignes.at(-1).push(c); c = ''; }
    else if (x === '\n') { lignes.at(-1).push(c); c = ''; lignes.push([]); }
    else if (x !== '\r') c += x;
  }
  lignes.at(-1).push(c);
  return lignes.filter((l) => l.some((v) => v.trim()));
}

/** 2026-12-30, 30/12/2026 ou 2026-12-30 07:10 → [date, heure] */
function lireDate(s) {
  let m = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}:\d{2}))?/.exec(s.trim());
  if (m) return [`${m[1]}-${m[2]}-${m[3]}`, m[4] || ''];
  m = /^(\d{1,2})[/.](\d{1,2})[/.](\d{4})(?:[T ](\d{2}:\d{2}))?/.exec(s.trim());
  return m ? [`${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`, m[4] || ''] : ['', ''];
}

/** defaut = { source, position } pour les fichiers qui n'ont pas ces colonnes. */
export function depuisCsv(texte, defaut) {
  texte = texte.replace(/^\ufeff/, '');
  const tete = texte.split('\n', 1)[0];
  const sep = [';', '\t', ','].sort((a, b) => tete.split(b).length - tete.split(a).length)[0];
  const [entetes, ...lignes] = decouper(texte, sep);
  const champs = entetes.map((x) => { const k = cle(x); return VERS[ALIAS[k] ?? k]; });
  if (!champs.some((c) => c?.[1] === 'date')) throw new Error('Il manque une colonne « date » dans ce fichier.');
  const mesures = [], ressentis = {};
  let refusees = 0;
  for (const l of lignes) {
    const m = { ...defaut }, r = {};
    let d = ['', ''];
    champs.forEach((c, i) => {
      const v = (l[i] ?? '').trim();
      if (!c || v === '') return;
      if (c[1] === 'date') d = lireDate(v);
      else (c[0] === 'r' ? r : m)[c[1]] = v.replace(/^'(?=[=+\-@])/, '');
    });
    m.date = r.date = d[0];
    m.heure ||= d[1];
    const mv = m.rmssd != null ? validerMesure(m) : null, rv = validerRessenti(r);
    if (mv) mesures.push(mv);
    if (rv) ressentis[rv.date] = { ...ressentis[rv.date], ...Object.fromEntries(Object.entries(rv).filter(([, v]) => v != null)) };
    if ((m.rmssd != null && !mv) || (!mv && !rv)) refusees++;
  }
  return { mesures, ressentis: Object.values(ressentis), refusees };
}

// ── JSON ─────────────────────────────────────────────────────────────────────
export const versJson = (mesures, ressentis, respirations) =>
  JSON.stringify({ application: 'vfc-matin', version: 1, exporte: new Date().toISOString(), mesures, ressentis, respirations });

export function depuisJson(texte) {
  let d;
  try { d = JSON.parse(texte); } catch { throw new Error('Ce fichier JSON est illisible.'); }
  if (d?.application !== 'vfc-matin' || !Array.isArray(d.mesures)) throw new Error("Ce fichier n'est pas une sauvegarde de cette application.");
  const mesures = d.mesures.map(validerMesure), ressentis = (d.ressentis ?? []).map(validerRessenti);
  const respirations = (Array.isArray(d.respirations) ? d.respirations : []).filter((r) => r && dateValide(String(r.date)))
    .map((r) => ({ id: String(r.id || nouvelId()).slice(0, 80), date: r.date, heure: String(r.heure ?? '').slice(0, 5), minutes: dans(r.minutes, [0, 60]), coherence: dans(r.coherence, [0, 100]), fcMoy: dans(r.fcMoy, [25, 220]) }));
  return { mesures: mesures.filter(Boolean), ressentis: ressentis.filter(Boolean), respirations, refusees: [...mesures, ...ressentis].filter((x) => !x).length };
}

// ── Elite HRV ────────────────────────────────────────────────────────────────
// L'export contient un fichier par mesure, « AAAA-MM-JJ HH-MM-SS.txt », un intervalle RR (ms) par ligne.
const NOM_ELITE = /(\d{4}-\d{2}-\d{2}) (\d{2})-(\d{2})-(\d{2})\.txt$/;

/** Lecture minimale d'un .zip : [{nom, texte}] pour les seuls fichiers de mesures. */
export async function lireZip(tampon) {
  const v = new DataView(tampon), u = new Uint8Array(tampon), out = [];
  let fin = v.byteLength - 22;
  while (fin >= 0 && v.getUint32(fin, true) !== 0x06054b50) fin--;
  if (fin < 0) throw new Error("Ce fichier .zip est illisible.");
  let p = v.getUint32(fin + 16, true);
  for (let n = v.getUint16(fin + 10, true); n > 0; n--) {
    const methode = v.getUint16(p + 10, true), taille = v.getUint32(p + 20, true), reelle = v.getUint32(p + 24, true);
    const ln = v.getUint16(p + 28, true), le = v.getUint16(p + 30, true), lc = v.getUint16(p + 32, true), loc = v.getUint32(p + 42, true);
    const nom = new TextDecoder().decode(u.subarray(p + 46, p + 46 + ln));
    p += 46 + ln + le + lc;
    if (!NOM_ELITE.test(nom) || reelle > 1e6) continue;
    const debut = loc + 30 + v.getUint16(loc + 26, true) + v.getUint16(loc + 28, true), brut = u.slice(debut, debut + taille);
    const flux = methode === 0 ? new Blob([brut]).stream() : new Blob([brut]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
    out.push({ nom, texte: await new Response(flux).text() });
  }
  return out;
}

/** Deux mesures à moins de 30 min d'écart = allongé puis debout (la FC debout doit être plus haute). */
export function depuisElite(fichiers, { retrait = 60, seuil = 20 } = {}) {
  const prises = [], mesures = [];
  let refusees = 0;
  for (const { nom, texte } of fichiers) {
    const m = NOM_ELITE.exec(nom);
    if (!m) { refusees++; continue; }
    try {
      const rr = texte.split(/\s+/).filter(Boolean).map(Number);
      if (rr.some((x) => !isFinite(x))) throw new Error('illisible');
      const utile = retirerDebut(rr, retraitPour(minutesDe(rr), retrait)), r = calculer(utile, seuil / 100);
      prises.push({ r, rr, duree: minutesDe(utile), date: m[1], heure: `${m[2]}:${m[3]}`, min: +m[2] * 60 + +m[3] });
    } catch { refusees++; }
  }
  prises.sort((a, b) => (a.date + a.heure).localeCompare(b.date + b.heure));
  prises.forEach((p, i) => {
    const av = prises[i - 1];
    p.debout = !!av && !av.debout && av.date === p.date && p.min - av.min <= 30 && p.r.fcMoy > av.r.fcMoy + 5;
    mesures.push(validerMesure({ ...p.r, id: `elite-${p.date}-${p.heure}`, date: p.date, heure: p.heure, source: 'ceinture', position: p.debout ? 'debout' : 'allonge',
      duree: p.duree, rr: p.rr.map(Math.round), brut: true, note: 'Import Elite HRV', exclue: p.min >= 720 || p.r.artefacts > 10 }));
  });
  return { mesures: mesures.filter(Boolean), ressentis: [], refusees };
}

/** Écarte ce qui est déjà enregistré : même identifiant, ou même moment, source et position. */
export function sansDoublons(nouvelles, existantes) {
  const k = (m) => `${m.date}|${m.heure}|${m.source}|${m.position}`;
  const vus = new Set(existantes.flatMap((m) => [m.id, k(m)]));
  return nouvelles.filter((m) => !vus.has(m.id) && !vus.has(k(m)) && vus.add(m.id) && vus.add(k(m)));
}

/** Anciennes mesures sans leur début : on leur rend les battements complets d'un nouvel import. */
export function completer(nouvelles, existantes) {
  const k = (m) => `${m.date}|${m.heure}|${m.source}|${m.position}`;
  const par = new Map(nouvelles.filter((m) => m.brut && m.rr).flatMap((m) => [[m.id, m], [k(m), m]]));
  return existantes.filter((m) => m.source === 'ceinture' && !m.brut).flatMap((m) => {
    const n = par.get(m.id) ?? par.get(k(m));
    return n ? [{ ...m, rr: n.rr, brut: true }] : [];
  });
}

/** Partage iOS si possible, sinon téléchargement. Renvoie false si rien n'a marché. */
export async function donnerFichier(nom, contenu, type) {
  const f = new File([contenu], nom, { type });
  if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [f] })) {
    try { await navigator.share({ files: [f] }); return true; } catch (err) { if (err.name === 'AbortError') return false; }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(f); a.download = nom;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  return true;
}
