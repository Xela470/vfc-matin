// Morceaux de formulaire réutilisés : choix sur une ligne, étiquettes, ressenti, fiche d'une mesure.
import { e, isoLocal, heureLocale, lireNombre, annoncer, nb, POSITIONS, SOURCES, TAGS } from './outils.js';
import { lire, poser, retirer } from './db.js';
import { validerMesure, validerRessenti } from './echanges.js';

/** options = [[valeur, texte], …]. Renvoie un élément dont .valeur suit le choix. */
export function choix(nom, options, valeur, auChange) {
  const d = document.createElement('div');
  d.className = 'choix'; d.setAttribute('role', 'group'); d.setAttribute('aria-label', nom);
  d.valeur = valeur;
  for (const [v, texte] of options) {
    const b = document.createElement('button');
    b.type = 'button'; b.textContent = texte; b.setAttribute('aria-pressed', v === valeur);
    b.onclick = () => { d.valeur = v; for (const x of d.children) x.setAttribute('aria-pressed', x === b); auChange?.(v); };
    d.append(b);
  }
  return d;
}

export function choixTags(actifs = []) {
  const d = document.createElement('div');
  d.className = 'tags'; d.setAttribute('role', 'group'); d.setAttribute('aria-label', 'Étiquettes');
  d.valeur = [...actifs];
  for (const t of new Set([...TAGS, ...actifs])) {
    const b = document.createElement('button');
    b.type = 'button'; b.textContent = t; b.setAttribute('aria-pressed', d.valeur.includes(t));
    b.onclick = () => { const on = !d.valeur.includes(t); d.valeur = on ? [...d.valeur, t] : d.valeur.filter((x) => x !== t); b.setAttribute('aria-pressed', on); };
    d.append(b);
  }
  return d;
}

// 5 est toujours le meilleur côté : les réponses se lisent et se comparent dans le même sens.
const QUESTIONS = [['sommeil', 'Sommeil', 'mauvais', 'excellent'], ['fatigue', 'Fatigue', 'épuisé', 'en forme'], ['courbatures', 'Courbatures', 'fortes', 'aucune'],
  ['stress', 'Stress', 'élevé', 'aucun'], ['humeur', 'Humeur', 'basse', 'très bonne']];

/** Valeur affichée dans un champ : une décimale, avec la virgule. */
const champ = (x) => (x == null ? '' : String(+x.toFixed(1)).replace('.', ','));
const fiche = () => document.getElementById('fiche');

export async function ouvrirRessenti(date, fini) {
  const r = (await lire('ressentis', date)) ?? {}, f = fiche(), champs = {};
  f.innerHTML = `<form class="pile"><h2>Ressenti du ${date.split('-').reverse().join('/')}</h2><div class="pile" data-q></div>
    <label>Heures de sommeil <input name="sommeilH" inputmode="decimal" placeholder="7,5" value="${champ(r.sommeilH)}"></label>
    <p class="doux">Entraînement de la veille (0 si repos)</p>
    <div class="deux"><label>Difficulté sur 10 (RPE)<input name="rpe" inputmode="decimal" value="${champ(r.rpe)}"></label>
    <label>Durée en minutes<input name="duree" inputmode="numeric" value="${e(r.duree ?? '')}"></label></div>
    <button class="principal">Enregistrer</button><button type="button" data-fermer>Plus tard</button></form>`;
  for (const [cle, nom, bas, haut] of QUESTIONS) {
    const d = document.createElement('div');
    d.innerHTML = `<div class="etiquette"><span>${nom}</span><span class="doux">1 ${bas} · 5 ${haut}</span></div>`;
    d.append((champs[cle] = choix(nom, [1, 2, 3, 4, 5].map((n) => [n, n]), r[cle])));
    f.querySelector('[data-q]').append(d);
  }
  f.querySelector('[data-fermer]').onclick = () => f.close();
  f.querySelector('form').onsubmit = async (ev) => {
    ev.preventDefault();
    const x = { date }, z = ev.target.elements;
    for (const c in champs) x[c] = champs[c].valeur;
    for (const c of ['sommeilH', 'rpe', 'duree']) x[c] = z[c].value;
    if (lireNombre(x.rpe) === 0) x.duree = lireNombre(x.duree) ?? 0;
    const v = validerRessenti(x);
    if (!v) return annoncer('Réponds à au moins une question.');
    for (const c of ['sommeilH', 'rpe', 'duree']) if (z[c].value.trim() && v[c] == null) { z[c].focus(); return annoncer('Cette valeur semble fausse.'); }
    await poser('ressentis', v);
    f.close(); annoncer('Ressenti enregistré'); fini?.();
  };
  f.showModal();
}

/** Saisie à la main (m vide) ou modification d'une mesure. */
export function ouvrirMesure(m, fini) {
  const neuve = !m, f = fiche();
  m ??= { date: isoLocal(), heure: heureLocale(), source: 'garmin', position: 'nuit', tags: [] };
  const opts = (o, v) => Object.entries(o).map(([k, t]) => `<option value="${k}"${k === v ? ' selected' : ''}>${t}</option>`).join('');
  f.innerHTML = `<form class="pile"><h2>${neuve ? 'Saisir une valeur' : 'Modifier la mesure'}</h2>
    <div class="deux"><label>Date<input type="date" name="date" max="${isoLocal()}" value="${m.date}" required></label><label>Heure<input type="time" name="heure" value="${e(m.heure)}"></label></div>
    <div class="deux"><label>Source<select name="source">${opts(SOURCES, m.source)}</select></label><label>Position<select name="position">${opts(POSITIONS, m.position)}</select></label></div>
    <div class="deux"><label>VFC, RMSSD en ms<input name="rmssd" inputmode="decimal" required value="${champ(m.rmssd)}"></label><label>FC de repos<input name="fcMoy" inputmode="decimal" value="${champ(m.fcMoy)}"></label></div>
    ${m.sdnn != null ? `<p class="doux">SDNN ${nb(m.sdnn)} ms · pNN50 ${nb(m.pnn50)} % · FC min ${nb(m.fcMin)} · ${nb(m.artefacts, 1)} % d'artefacts</p>` : ''}
    <div data-tags></div><label>Note<textarea name="note" rows="2" maxlength="500">${e(m.note)}</textarea></label>
    <label class="ligne"><input type="checkbox" name="exclue"${m.exclue ? ' checked' : ''}> Ne pas compter dans la tendance</label>
    <button class="principal">Enregistrer</button><button type="button" data-fermer>Annuler</button>${neuve ? '' : '<button type="button" class="danger" data-suppr>Supprimer</button>'}</form>`;
  const tags = choixTags(m.tags), form = f.querySelector('form'), z = form.elements;
  f.querySelector('[data-tags]').append(tags);
  if (neuve) z.source.onchange = () => { z.position.value = z.source.value === 'garmin' ? 'nuit' : 'allonge'; };
  f.querySelector('[data-fermer]').onclick = () => f.close();
  const sup = f.querySelector('[data-suppr]');
  if (sup) sup.onclick = async () => {               // deux appuis : pas de suppression par erreur
    if (!sup.dataset.sur) { sup.dataset.sur = 1; sup.textContent = 'Appuie encore pour supprimer'; return; }
    await retirer('mesures', m.id); f.close(); annoncer('Mesure supprimée'); fini?.();
  };
  form.onsubmit = async (ev) => {
    ev.preventDefault();
    // Une valeur non modifiée garde sa précision d'origine.
    const num = (c) => (m[c] != null && z[c].value === champ(m[c]) ? m[c] : z[c].value);
    const v = validerMesure({ ...m, date: z.date.value, heure: z.heure.value, source: z.source.value, position: z.position.value, rmssd: num('rmssd'), fcMoy: num('fcMoy'), note: z.note.value, tags: tags.valeur, exclue: z.exclue.checked });
    if (!v) return annoncer('Vérifie la date et la VFC (entre 1 et 400 ms).');
    if (m.rr && (v.rmssd !== m.rmssd || v.fcMoy !== m.fcMoy)) v.corrigee = true;
    if (z.fcMoy.value.trim() && v.fcMoy == null) return annoncer('La FC doit être entre 25 et 220.');
    await poser('mesures', v); f.close(); annoncer('Mesure enregistrée'); fini?.();
  };
  f.showModal();
}
