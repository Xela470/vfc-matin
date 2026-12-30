// Écran principal : « Mesurer maintenant », puis direct → compte à rebours → résultat → ressenti.
import { tout, reglages, regler, poser, retirer, enDemo } from './db.js';
import { serie, analyser, niveau, lectureCommune } from './readiness.js';
import { calculer, qualite, trierBattements, retirerDebut, retraitPour, minutesDe } from './hrv.js';
import { ceinturePossible, nouvelleCeinture, erreurConnexion, preparerSon, arreterSon, sonner, sonnerDebout, tracer } from './direct.js';
import { garderAllume, preparerVeille } from './veille.js';
import { synchroniser } from './liaison.js';
import { carteMail } from './mail.js';
import { choix, choixTags, ouvrirMesure, ouvrirRessenti } from './formulaires.js';
import { validerMesure } from './echanges.js';
import { annoncer, isoLocal, heureLocale, nb, nouvelId, e, POSITIONS, CHOIX_POSITION, decaler } from './outils.js';

const minSec = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

export async function ecranMesure(zone) {
  const R = await reglages();
  let ceinture = null, veille = null, horloge = null, S = null, quitte = false;

  const toutFermer = () => {
    clearInterval(horloge); horloge = null;
    ceinture?.fermer(); ceinture = null;
    veille?.relacher(); veille = null;
    arreterSon();
    document.body.classList.remove('plein');
  };

  // ── Accueil ──
  async function accueil() {
    toutFermer();
    const [mesures, ressentis] = await Promise.all([tout('mesures'), tout('ressentis')]);
    if (quitte) return;
    const auj = isoLocal(), fait = ressentis.some((r) => r.date === auj);
    const vieux = !enDemo() && mesures.length >= 7 && (!R.sauvegarde || R.sauvegarde < decaler(auj, -14));
    const possible = ceinturePossible();
    zone.innerHTML = `<h1>VFC du matin</h1>
      ${resumeDuJour(mesures, auj)}<div data-mail></div>
      ${possible ? `<div class="pile"><div data-pos></div><div data-dur></div><button class="principal geant" data-go>Mesurer maintenant</button>
        <p class="doux" data-aide></p></div>`
      : `<div class="carte"><h2>Ce navigateur ne peut pas lire la ceinture</h2><p>Sur iPhone, ouvre cette page dans l'application <b>Bluefy</b>. Sur Android, Mac ou PC, utilise Chrome.</p>
         <p>Sinon, saisis ta valeur à la main ou importe ton export Elite HRV dans <a href="#plus">Plus</a>.</p></div>`}
      <div class="pile" style="margin-top:20px"><button data-ressenti>${fait ? 'Modifier mon ressenti' : 'Remplir mon ressenti (30 s)'}</button><button data-main>Saisir une valeur à la main</button></div>
      ${vieux ? '<p class="doux" style="margin-top:16px">Pense à sauvegarder : tes données ne sont que sur cet appareil. <a href="#plus">Exporter</a></p>' : ''}`;
    carteMail(zone.querySelector('[data-mail]')).catch((err) => console.error(err));
    zone.querySelector('[data-ressenti]').onclick = () => ouvrirRessenti(auj, accueil);
    zone.querySelector('[data-main]').onclick = () => ouvrirMesure(null, accueil);
    if (!possible) return;
    const aide = () => { const s = retraitPour(dur.valeur, R.retrait); zone.querySelector('[data-aide]').textContent = `${pos.valeur === 'deux' ? `${dur.valeur} min allongé, un signal sonore, puis ${dur.valeur} min debout. Monte le volume. ` : ''}Mesure au réveil, après les toilettes, électrodes mouillées.${s ? ` Les ${s} premières secondes de chaque position ne comptent pas.` : ''}`; };
    const pos = choix('Position', CHOIX_POSITION, R.position, () => aide());
    const dur = choix('Durée', [2, 3, 4, 5].map((n) => [n, `${n} min`]), R.duree, (v) => { R.duree = v; regler({ duree: v }); aide(); });
    zone.querySelector('[data-pos]').append(pos); zone.querySelector('[data-dur]').append(dur);
    aide();
    zone.querySelector('[data-go]').onclick = (ev) => { preparerVeille(); preparerSon(); connecter(ev.currentTarget, pos.valeur); };
  }

  function resumeDuJour(mesures, auj) {
    const lire = (p) => analyser(serie(mesures, 'ceinture', p), auj);
    const vus = (R.position === 'deux' ? ['allonge', 'debout'] : [R.position]).map((p) => [p, lire(p)]).filter(([, a]) => a);
    if (!vus.length) return '';
    const a = vus[0][1], l = R.position === 'deux' ? lectureCommune(mesures, auj, R.blessure)[0] : null;
    const titre = l ? l.titre : a.score == null ? 'Mesure du jour faite' : `Préparation ${nb(a.score, 1)} sur 10`;
    return `<a class="bouton carte" href="#tableau"><span class="etat ${l ? l.niveau : niveau(a.score)}">${e(titre)}</span>${vus.map(([p, x]) => `<br><span class="doux">${POSITIONS[p]} : ${nb(x.mesure.rmssd)} ms, FC ${nb(x.mesure.fcMoy)}</span>`).join('')}</a>`;
  }

  // ── Connexion ──
  async function connecter(bouton, position) {
    bouton.disabled = true; bouton.textContent = 'Connexion…';
    const c = nouvelleCeinture(surTrame, surEtat);
    S = { deux: position === 'deux', position: position === 'deux' ? 'allonge' : position, faits: [], rr: [], derniere: 0, etat: 'connectee', debut: null };
    try { await c.connecter(); } catch (err) {
      c.fermer(); console.warn(err);
      if (quitte) return;
      const texte = erreurConnexion(err);
      if (texte) annoncer(texte);
      bouton.disabled = false; bouton.textContent = 'Mesurer maintenant';
      return;
    }
    if (quitte) return c.fermer();
    ceinture = c;
    veille = await garderAllume(preparerSon);
    if (quitte) return toutFermer();
    direct();
  }

  function surEtat(etat) {
    if (!S) return;
    S.etat = etat;
    if (etat === 'perdue') S.rr.push(null);
    if (etat !== 'arretee' || quitte) return;
    annoncer('Ceinture perdue. Vérifie-la puis recommence.');
    if (S.faits.length) { S.debut = null; clearInterval(horloge); resultat(); } else accueil();
  }

  function surTrame({ fc, rr, contact }) {
    if (!S) return;
    const t = performance.now();
    // Plus de 4 s sans rien (écran verrouillé, coupure) : on marque un trou.
    if (!enDemo() && S.derniere && t - S.derniere > 4000) S.rr.push(null);
    Object.assign(S, { derniere: t, fc, contact, recues: (S.recues ?? 0) + 1 });
    S.rr.push(...rr);
    if (!S.debut && S.rr.length > 60) S.rr.splice(0, S.rr.length - 60);
    dessiner();
  }

  // ── Direct : avant puis pendant la mesure ──
  /** `auto` : passage debout sans toucher le téléphone. */
  function direct(auto = false) {
    document.body.classList.add('plein');
    S.debut = null; S.rr = []; S.recues = 0;
    zone.innerHTML = `<h1>${auto ? 'Lève-toi doucement' : POSITIONS[S.position]}</h1><div class="direct"><div class="grand" data-grand>–</div><p class="doux" data-sous>battements par minute</p></div>
      <canvas class="trace" aria-label="Derniers intervalles entre battements"></canvas>
      <p style="text-align:center;margin:12px 0 20px"><span class="etat" data-q>En attente du signal</span></p>
      <div class="pile"><button class="principal geant" data-depart disabled>Démarrer</button><button data-annuler>${auto ? 'Arrêter et garder la mesure allongé' : 'Annuler'}</button></div>
      ${veille.actif ? '<p class="doux" style="margin-top:16px;text-align:center">L\'écran reste allumé tout seul. Pose le téléphone sans le verrouiller.</p>' : `<p class="doux" style="margin-top:16px">Ton navigateur ne peut pas garder l'écran allumé. Règle le verrouillage automatique de l'iPhone sur « Jamais » pendant la mesure, sinon elle s'interrompt.</p>`}`;
    zone.querySelector('[data-annuler]').onclick = auto ? () => { clearInterval(horloge); S.debut = null; resultat(); } : accueil;
    zone.querySelector('[data-depart]').onclick = demarrer;
    if (auto) demarrer();
  }

  function demarrer() {
    clearInterval(horloge);
    Object.assign(S, { debut: performance.now(), rr: [], date: isoLocal(), heure: heureLocale(), minutes: R.duree, retrait: retraitPour(R.duree, R.retrait) });
    zone.querySelector('[data-depart]').hidden = true;
    if (S.faits.length && S.deux) sonnerDebout(); else { preparerSon(); sonner(); }
    horloge = setInterval(() => {
      const reste = S.minutes * 60 - ((performance.now() - S.debut) / 1000) * ceinture.vitesse;
      if (reste <= 0) return finPhase();
      dessiner(reste);
    }, 250);
    dessiner(S.minutes * 60);
  }

  function dessiner(reste) {
    const g = zone.querySelector('[data-grand]');
    if (!g) return;
    if (!S.debut) g.textContent = nb(S.fc);
    else {
      if (reste != null) g.textContent = minSec(Math.ceil(reste));
      zone.querySelector('[data-sous]').textContent = `FC ${nb(S.fc)}`;
    }
    const q = zone.querySelector('[data-q]'), fin = S.rr.slice(-30).filter((v) => v != null);
    const muette = performance.now() - S.derniere > 4000;
    let etat;
    if (S.etat === 'perdue' || (muette && !enDemo())) etat = { cle: 'mauvais', texte: 'Signal perdu, reconnexion…' };
    else if (S.contact === false) etat = { cle: 'mauvais', texte: 'La ceinture ne touche pas la peau' };
    else if (S.debut && reste != null && (S.minutes * 60 - reste) < S.retrait) etat = { cle: 'bon', texte: 'Le cœur se pose, pas encore compté' };
    else if (fin.length < 5) etat = S.recues > 12 && !S.debut ? { cle: 'mauvais', texte: 'Cette ceinture n’envoie pas les intervalles entre battements' } : { cle: '', texte: 'En attente du signal' };
    else etat = qualite((100 * trierBattements(fin, R.seuil / 100).filter((x) => !x).length) / fin.length);
    if (reste != null || !S.debut) { q.className = 'etat ' + etat.cle; q.textContent = etat.texte; }
    if (!S.debut) zone.querySelector('[data-depart]').disabled = fin.length < 5;
    tracer(zone.querySelector('.trace'), S.rr);
  }

  // ── Fin d'une position ──
  function finPhase() {
    clearInterval(horloge); horloge = null;
    const { position, date, heure, minutes, retrait } = S, rr = S.rr.map((v) => (v == null ? null : Math.round(v)));
    S.debut = null;
    const f = { position, heure };
    try {
      const utile = retirerDebut(rr, retrait), r = calculer(utile, R.seuil / 100);
      f.couvert = minutesDe(rr) / minutes;
      f.douteuse = r.artefacts > 10 || f.couvert < 0.75;
      f.mesure = validerMesure({ ...r, id: nouvelId(), date, heure, source: 'ceinture', position, duree: minutesDe(utile), rr, brut: true, exclue: +heure.slice(0, 2) >= 12 || f.douteuse });
    } catch (err) { f.erreur = err.message; }
    S.faits.push(f);
    if (!(S.deux && position === 'allonge')) { sonner(880, 0.9); arreterSon(); return resultat(); }
    // Enregistrée tout de suite : si l'application se ferme debout, rien n'est perdu.
    if (f.mesure) poser('mesures', f.mesure).then(() => (f.enregistree = true)).catch((err) => { console.error(err); annoncer('Enregistrement impossible : ' + err.message); });
    S.position = 'debout';
    if (enDemo()) ceinture.fc = 76;                // la fausse ceinture « se lève » aussi
    direct(true);
  }

  /** Envoi à Mission Control, si la liaison est réglée. Un échec ne perd rien : nouvel essai à l'ouverture suivante. */
  async function envoyer() {
    try {
      const r = await synchroniser();
      if (r?.refus.length) annoncer('Mission Control n’a pas pris la mesure : ' + r.refus.at(-1)[1]);
      else if (r?.recus.length) annoncer('Envoyé à Mission Control');
    } catch (err) { console.warn(err); annoncer('Pas encore envoyé à Mission Control. Nouvel essai à la prochaine ouverture.'); }
  }

  // ── Résultat : une ou deux positions ──
  function resultat() {
    const { faits, deux } = S, bonnes = faits.filter((f) => f.mesure);
    /** Retire la mesure allongé enregistrée d'avance si on ne garde rien. */
    const oublier = async () => { for (const f of bonnes) await retirer('mesures', f.mesure.id); };
    const refaire = async () => { await oublier(); S.faits = []; S.position = deux ? 'allonge' : S.position; direct(); };
    const carte = ({ position, heure, mesure: m, erreur, couvert, douteuse }) => {
      if (!m) return `<div class="carte"><h2>${POSITIONS[position]}</h2><p>Mesure inexploitable. ${e(erreur)}</p></div>`;
      const q = qualite(m.artefacts);
      return `<div class="carte"><h2>${POSITIONS[position]}, ${heure}</h2><dl class="valeurs" style="margin:10px 0"><div><dt>RMSSD</dt><dd>${nb(m.rmssd, 1)} <small>ms</small></dd></div><div><dt>ln(RMSSD)</dt><dd>${nb(Math.log(m.rmssd), 2)}</dd></div><div><dt>SDNN</dt><dd>${nb(m.sdnn, 1)} <small>ms</small></dd></div>
        <div><dt>pNN50</dt><dd>${nb(m.pnn50)} <small>%</small></dd></div><div><dt>FC moyenne</dt><dd>${nb(m.fcMoy, 1)}</dd></div><div><dt>FC min</dt><dd>${nb(m.fcMin, 1)}</dd></div></dl>
        <span class="etat ${q.cle}">${q.texte}</span><p class="doux">${nb(m.artefacts, 1)} % de battements écartés.${couvert < 0.9 ? ` Il manque ${nb(100 * (1 - couvert))} % du signal.` : ''}</p>
        ${m.exclue ? `<p>${douteuse ? 'Signal insuffisant' : 'Mesure faite après midi'} : elle sera gardée mais ne comptera pas dans ta tendance.</p>` : ''}</div>`;
    };
    if (!bonnes.length) {
      zone.innerHTML = `<h1>Mesure inexploitable</h1>${faits.map(carte).join('')}<div class="pile"><button class="principal" data-re>Recommencer</button><button data-stop>Arrêter</button></div>`;
      zone.querySelector('[data-re]').onclick = refaire; zone.querySelector('[data-stop]').onclick = accueil;
      return;
    }
    const suite = !deux && faits[0].position === 'allonge';
    zone.innerHTML = `<h1>Résultat</h1>${faits.map(carte).join('')}
      <div class="pile"><div data-tags></div><label>Note<textarea rows="2" maxlength="500"></textarea></label>
      <button class="principal" data-ok>Enregistrer</button>${suite ? '<button data-debout>Enregistrer, puis mesurer debout</button>' : ''}<button data-re>Recommencer sans enregistrer</button><button data-stop>Abandonner</button></div>`;
    scrollTo(0, 0);
    const tags = choixTags(); zone.querySelector('[data-tags]').append(tags);
    const garder = async (bouton) => {
      bouton.disabled = true;
      try { for (const f of bonnes) await poser('mesures', validerMesure({ ...f.mesure, note: zone.querySelector('textarea').value, tags: tags.valeur })); return true; }
      catch (err) { console.error(err); annoncer('Enregistrement impossible : ' + err.message); bouton.disabled = false; return false; }
    };
    zone.querySelector('[data-ok]').onclick = async (ev) => { if (await garder(ev.currentTarget)) { annoncer(bonnes.length > 1 ? 'Mesures enregistrées' : 'Mesure enregistrée'); await accueil(); ouvrirRessenti(isoLocal(), accueil); envoyer(); } };
    const deb = zone.querySelector('[data-debout]');
    if (deb) deb.onclick = async () => { if (await garder(deb)) { S.faits = []; S.position = 'debout'; direct(); annoncer('Enregistré. Lève-toi, puis démarre.'); } };
    zone.querySelector('[data-re]').onclick = refaire;
    zone.querySelector('[data-stop]').onclick = async () => { await oublier(); accueil(); };
  }

  await accueil();
  return () => { quitte = true; toutFermer(); };
}
