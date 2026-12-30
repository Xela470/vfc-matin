// Liaison facultative avec Mission Control, le tableau de bord d'Alex sur son Mac.
// Tant qu'aucune adresse n'est réglée, rien ne sort de l'appareil. Les battements ne partent que vers
// une adresse privée Tailscale (*.ts.net), et le calcul est refait là-bas avec sa propre méthode.
import { tout, reglages, regler, enDemo } from './db.js';
import { serie } from './readiness.js';
import { depuisElite } from './echanges.js';
import { enregistrerLot } from './import.js';
import { isoLocal, decaler, dateValide } from './outils.js';

const CHEMIN = '/mission-control/api/hyrox/vfc', JOURS = 14;

/** « mac.reseau.ts.net » à partir de ce qui est collé, ou null si ce n'est pas une adresse Tailscale. */
export function lireAdresse(texte) {
  const h = String(texte ?? '').trim().toLowerCase().replace(/^https:\/\//, '').replace(/\/.*$/, '');
  return /^[a-z0-9-]+\.[a-z0-9-]+\.ts\.net$/.test(h) ? h : null;
}

/** Jours à envoyer : { jours, cles }. Seulement les mesures faites ici, avec leurs battements complets. */
export function aEnvoyer(mesures, dejaEnvoyes, auj, avecIncomplet = true) {
  const ici = mesures.filter((m) => m.brut && m.rr && !String(m.id).startsWith('elite-'));
  const c = serie(ici, 'ceinture', 'allonge'), d = serie(ici, 'ceinture', 'debout'), jours = {}, cles = {};
  for (const j of Object.keys(c)) {
    if (j < decaler(auj, -JOURS) || j > auj) continue;
    if (!d[j] && j === auj && !avecIncomplet) continue;   // la mesure debout va peut-être suivre
    const cle = `${j} ${c[j].id} ${d[j]?.id ?? ''}`;
    if (dejaEnvoyes.includes(cle)) continue;
    const p = (m) => ({ heure: m.heure, rr: m.rr });
    jours[j] = { couche: p(c[j]), ...(d[j] ? { debout: p(d[j]) } : {}) };
    cles[j] = cle;
  }
  return { jours, cles };
}

async function appeler(adresse, corps) {
  let r;
  try {
    r = await fetch(`https://${adresse}${CHEMIN}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corps),
      credentials: 'omit', referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(15000) });
  } catch { throw new Error('Mission Control ne répond pas. Vérifie que le Mac est allumé et que Tailscale est actif sur le téléphone.'); }
  if (!r.ok) throw new Error(`Mission Control a refusé l'envoi (${r.status}).`);
  return r.json();
}

let enCours = null;
/**
 * Envoie ce qui ne l'a pas encore été. `elite` : récupère aussi les anciennes mesures Elite HRV.
 * null si la liaison n'est pas réglée. Un échec ne perd rien : le prochain passage renvoie.
 */
export function synchroniser(options = {}) {
  const suite = (enCours ?? Promise.resolve()).catch(() => {}).then(() => passer(options));
  enCours = suite;
  return suite;
}

async function passer({ elite = false, avecIncomplet = true }) {
  const R = await reglages();
  if (enDemo() || !R.liaison) return null;
  const { jours, cles } = aEnvoyer(await tout('mesures'), R.envoyes, isoLocal(), avecIncomplet);
  if (!elite && !Object.keys(jours).length) return { recus: [], refus: [], elite: null };
  const rep = await appeler(R.liaison, { jours, elite });
  const lus = Object.entries(rep?.jours ?? {}).filter(([j]) => cles[j]);
  await regler({ envoyes: [...R.envoyes, ...lus.map(([j]) => cles[j])].slice(-60), liaisonLe: new Date().toISOString() });
  let ajout = null;
  if (elite && Array.isArray(rep.elite)) {
    const fichiers = rep.elite.filter((x) => Array.isArray(x?.rr) && dateValide(String(x.debut).slice(0, 10)))
      .map((x) => ({ nom: `${x.debut.slice(0, 10)} ${x.debut.slice(11, 19).replaceAll(':', '-')}.txt`, texte: x.rr.map(Number).join('\n') }));
    ajout = fichiers.length ? await enregistrerLot({ ressentis: [], ...depuisElite(fichiers, R) }, R) : { m: 0, deja: 0 };
  }
  return { recus: lus.filter(([, x]) => x.statut === 'recu').map(([j]) => j), refus: lus.filter(([, x]) => x.statut === 'refus').map(([j, x]) => [j, String(x.raison ?? '')]), elite: ajout };
}
