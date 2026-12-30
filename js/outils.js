// Petites fonctions partagées : dates locales, nombres à la française, affichage sûr.

/** Date locale au format AAAA-MM-JJ (toISOString donnerait la date UTC, fausse après minuit). */
export const isoLocal = (d = new Date()) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const heureLocale = (d = new Date()) =>
  `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;

/** Décale une date AAAA-MM-JJ de n jours (calcul en UTC : insensible au changement d'heure). */
export const decaler = (jour, n) => {
  const d = new Date(jour + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
export const dateValide = (s) =>
  /^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(new Date(s + 'T00:00:00Z')) && decaler(s, 0) === s;
export const jourFr = (s) => new Date(s + 'T12:00:00').toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short' });
export const courtFr = (s) => `${s.slice(8)}/${s.slice(5, 7)}`;

export const nb = (x, dec = 0) =>
  x == null || !isFinite(x) ? '–' : x.toLocaleString('fr-FR', { minimumFractionDigits: dec, maximumFractionDigits: dec });

/** Lit « 46,5 » comme « 46.5 ». Renvoie null si vide ou illisible. */
export const lireNombre = (v) => {
  const s = String(v ?? '').trim().replace(/\s/g, '').replace(',', '.');
  if (s === '') return null;
  const x = Number(s);
  return isFinite(x) ? x : null;
};

/** Tout texte saisi ou importé passe par ici avant d'entrer dans la page. */
export const e = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export const moyenne = (xs) => xs.reduce((a, b) => a + b, 0) / xs.length;
export const ecartType = (xs) => {
  const m = moyenne(xs);
  return Math.sqrt(xs.reduce((a, x) => a + (x - m) ** 2, 0) / (xs.length - 1));
};
export const mediane = (xs) => {
  const t = [...xs].sort((a, b) => a - b), k = t.length >> 1;
  return t.length % 2 ? t[k] : (t[k - 1] + t[k]) / 2;
};

export const nouvelId = () =>
  globalThis.crypto?.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;

let minuterie;
/** Message bref en bas de l'écran. */
export function annoncer(texte) {
  const z = document.getElementById('annonce');
  z.textContent = texte;
  z.classList.add('visible');
  clearTimeout(minuterie);
  minuterie = setTimeout(() => z.classList.remove('visible'), 4000);
}

export const POSITIONS = { allonge: 'Allongé', assis: 'Assis', debout: 'Debout', nuit: 'Nuit' };
/** Choix proposés à l'écran : « Les deux » enchaîne et lit ensemble allongé et debout. */
export const CHOIX_POSITION = [['deux', 'Les deux'], ['allonge', 'Allongé'], ['assis', 'Assis'], ['debout', 'Debout']];
export const SOURCES = { ceinture: 'Ceinture', garmin: 'Garmin', autre: 'Autre' };
export const TAGS = ['maladie', 'blessure', 'voyage', 'compétition', 'alcool', 'mauvaise nuit', 'chaleur', 'stress'];
