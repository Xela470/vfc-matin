// Envoi facultatif par mail : l'application prépare le message, Alex appuie sur Envoyer.
// Sert quand la liaison directe est impossible (deux VPN ne cohabitent pas). Le relevé du matin lit ce mail.
import { tout, reglages, regler, enDemo } from './db.js';
import { aEnvoyer } from './liaison.js';
import { isoLocal, decaler, courtFr, annoncer } from './outils.js';

const OBJET = 'VFC du matin', JOURS = 2;

export const lireMail = (t) => { const s = String(t ?? '').trim(); return /^[a-z0-9._+-]+@[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}$/i.test(s) ? s : null; };

/** VFC1_date_hhmm.rr.rr…_hhmm.rr…_Snombre.somme_FIN : x = coupure. Aucun caractère à encoder, et la somme révèle un mail tronqué. */
export function coder(jour, { couche, debout }) {
  const prises = [couche, debout].filter(Boolean), tous = prises.flatMap((p) => p.rr);
  const bloc = (p) => [p.heure.replace(':', ''), ...p.rr.map((v) => (v == null ? 'x' : Math.round(v)))].join('.');
  return `VFC1_${jour}_${prises.map(bloc).join('_')}_S${tous.length}.${tous.reduce((a, v) => a + Math.round(v ?? 0), 0)}_FIN`;
}
const corps = (code) => `Mesure pour Mission Control. Envoie ce mail sans le modifier.\r\n\r\n${code}\r\n`;
export const lienMail = (adresse, code) => `mailto:${adresse}?subject=${encodeURIComponent(OBJET)}&body=${encodeURIComponent(corps(code))}`;

/** Carte « à envoyer » de l'accueil : le matin le plus récent qui n'est pas parti. Rien si l'envoi par mail n'est pas réglé. */
export async function carteMail(zone) {
  const R = await reglages();
  zone.replaceChildren();
  if (enDemo() || !R.mail) return;
  const auj = isoLocal(), { jours, cles } = aEnvoyer(await tout('mesures'), R.envoyes, auj);
  const jour = Object.keys(jours).filter((j) => j >= decaler(auj, -JOURS)).sort().at(-1);
  if (!jour) return;
  const code = coder(jour, jours[jour]);
  zone.innerHTML = `<div class="carte pile"><div><h2>Mesure du ${courtFr(jour)} à envoyer</h2><p class="doux">Le mail est déjà rempli : appuie sur Envoyer dans Mail, puis reviens ici.</p></div>
    <a class="bouton principal" data-ouvrir>Envoyer par mail</a><button data-parti hidden>C'est envoyé</button><button data-copier hidden>Le mail ne s'ouvre pas : copier le texte</button></div>`;
  const q = (s) => zone.querySelector(s);
  q('[data-ouvrir]').href = lienMail(R.mail, code);
  q('[data-ouvrir]').onclick = () => { q('[data-parti]').hidden = q('[data-copier]').hidden = false; };
  q('[data-copier]').onclick = async () => {
    try { await navigator.clipboard.writeText(corps(code)); annoncer(`Copié. Colle-le dans un mail à ta boîte, objet : ${OBJET}`); } catch { annoncer('Copie refusée par le navigateur.'); }
  };
  q('[data-parti]').onclick = async () => { await regler({ envoyes: [...(await reglages()).envoyes, cles[jour]].slice(-60) }); carteMail(zone); };
}
