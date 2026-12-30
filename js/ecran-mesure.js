// Écran principal : « Mesurer maintenant », puis direct → compte à rebours → résultat → ressenti.
import { tout, reglages, regler, poser, enDemo } from './db.js';
import { serie, analyser, niveau } from './readiness.js';
import { calculer, qualite, trierBattements } from './hrv.js';
import { ceinturePossible, nouvelleCeinture, erreurConnexion, garderAllume, preparerSon, sonner, tracer } from './direct.js';
import { choix, choixTags, ouvrirMesure, ouvrirRessenti } from './formulaires.js';
import { validerMesure } from './echanges.js';
import { annoncer, isoLocal, heureLocale, nb, nouvelId, POSITIONS, decaler } from './outils.js';

const minSec = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
/** Début écarté, le temps que le cœur se pose. Réduit sur une mesure courte, sinon il ne resterait rien. */
const retraitPour = (min, reglage) => (min >= 4 ? reglage : Math.min(reglage, 30));

export async function ecranMesure(zone) {
  const R = await reglages();
  let ceinture = null, veille = null, horloge = null, S = null, quitte = false;

  const toutFermer = () => {
    clearInterval(horloge); horloge = null;
    ceinture?.fermer(); ceinture = null;
    veille?.relacher(); veille = null;
    document.body.classList.remove('plein');
  };

  // ── Accueil ──
  async function accueil() {
    toutFermer();
    const [mesures, ressentis] = await Promise.all([tout('mesures'), tout('ressentis')]);
    if (quitte) return;
    const auj = isoLocal(), a = analyser(serie(mesures, 'ceinture', R.position), auj), fait = ressentis.some((r) => r.date === auj);
    const vieux = !enDemo() && mesures.length >= 7 && (!R.sauvegarde || R.sauvegarde < decaler(auj, -14));
    const possible = ceinturePossible();
    zone.innerHTML = `<h1>VFC du matin</h1>
      ${a ? `<a class="bouton carte" href="#tableau"><span class="etat ${niveau(a.score)}">${a.score == null ? 'Mesure du jour faite' : `Préparation ${nb(a.score, 1)} sur 10`}</span><br><span class="doux">${POSITIONS[R.position]} : ${nb(a.mesure.rmssd)} ms, FC ${nb(a.mesure.fcMoy)}</span></a>` : ''}
      ${possible ? `<div class="pile"><div data-pos></div><div data-dur></div><button class="principal geant" data-go>Mesurer maintenant</button>
        <p class="doux" data-aide></p></div>`
      : `<div class="carte"><h2>Ce navigateur ne peut pas lire la ceinture</h2><p>Sur iPhone, ouvre cette page dans l'application <b>Bluefy</b>. Sur Android, Mac ou PC, utilise Chrome.</p>
         <p>Sinon, saisis ta valeur à la main ou importe ton export Elite HRV dans <a href="#plus">Plus</a>.</p></div>`}
      <div class="pile" style="margin-top:20px"><button data-ressenti>${fait ? 'Modifier mon ressenti' : 'Remplir mon ressenti (30 s)'}</button><button data-main>Saisir une valeur à la main</button></div>
      ${vieux ? '<p class="doux" style="margin-top:16px">Pense à sauvegarder : tes données ne sont que sur cet appareil. <a href="#plus">Exporter</a></p>' : ''}`;
    zone.querySelector('[data-ressenti]').onclick = () => ouvrirRessenti(auj, accueil);
    zone.querySelector('[data-main]').onclick = () => ouvrirMesure(null, accueil);
    if (!possible) return;
    const aide = () => { const s = retraitPour(dur.valeur, R.retrait); zone.querySelector('[data-aide]').textContent = `Au réveil, après les toilettes. Mouille les électrodes.${s ? ` Les ${s} premières secondes ne comptent pas.` : ''}`; };
    const pos = choix('Position', ['allonge', 'assis', 'debout'].map((p) => [p, POSITIONS[p]]), R.position);
    const dur = choix('Durée', [2, 3, 4, 5].map((n) => [n, `${n} min`]), R.duree, (v) => { R.duree = v; regler({ duree: v }); aide(); });
    zone.querySelector('[data-pos]').append(pos); zone.querySelector('[data-dur]').append(dur);
    aide();
    zone.querySelector('[data-go]').onclick = (ev) => { preparerSon(); connecter(ev.currentTarget, pos.valeur); };
  }

  // ── Connexion ──
  async function connecter(bouton, position) {
    bouton.disabled = true; bouton.textContent = 'Connexion…';
    const c = nouvelleCeinture(surTrame, surEtat);
    S = { position, rr: [], derniere: 0, etat: 'connectee', debut: null };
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
    veille = await garderAllume();
    if (quitte) return toutFermer();
    direct();
  }

  function surEtat(etat) {
    if (!S) return;
    S.etat = etat;
    if (etat === 'perdue') S.rr.push(null);
    if (etat === 'arretee' && !quitte) { annoncer('Ceinture perdue. Vérifie-la puis recommence.'); accueil(); }
  }

  function surTrame({ fc, rr, contact }) {
    if (!S) return;
    const t = performance.now();
    // Plus de 4 s sans rien (écran verrouillé, coupure) : on marque un trou.
    if (!enDemo() && S.derniere && t - S.derniere > 4000) S.rr.push(null);
    Object.assign(S, { derniere: t, fc, contact, recues: (S.recues ?? 0) + 1 });
    const ecoule = S.debut ? ((t - S.debut) / 1000) * ceinture.vitesse : -1;
    if (S.debut && ecoule < S.retrait) return dessiner();
    S.rr.push(...rr);
    if (!S.debut && S.rr.length > 60) S.rr.splice(0, S.rr.length - 60);
    dessiner();
  }

  // ── Direct : avant puis pendant la mesure ──
  function direct() {
    document.body.classList.add('plein');
    S.debut = null; S.rr = []; S.recues = 0;
    zone.innerHTML = `<h1>${POSITIONS[S.position]}</h1><div class="direct"><div class="grand" data-grand>–</div><p class="doux" data-sous>battements par minute</p></div>
      <canvas class="trace" aria-label="Derniers intervalles entre battements"></canvas>
      <p style="text-align:center;margin:12px 0 20px"><span class="etat" data-q>En attente du signal</span></p>
      <div class="pile"><button class="principal geant" data-depart disabled>Démarrer</button><button data-annuler>Annuler</button></div>
      ${veille.actif ? '' : '<p class="doux" style="margin-top:16px">Ton navigateur ne peut pas garder l\'écran allumé. Règle le verrouillage automatique de l\'iPhone sur « Jamais » pendant la mesure, sinon elle s\'interrompt.</p>'}`;
    zone.querySelector('[data-annuler]').onclick = accueil;
    zone.querySelector('[data-depart]').onclick = demarrer;
  }

  function demarrer() {
    Object.assign(S, { debut: performance.now(), rr: [], date: isoLocal(), heure: heureLocale(), minutes: R.duree, retrait: retraitPour(R.duree, R.retrait) });
    zone.querySelector('[data-depart]').hidden = true;
    sonner();
    horloge = setInterval(() => {
      const reste = S.minutes * 60 - ((performance.now() - S.debut) / 1000) * ceinture.vitesse;
      if (reste <= 0) return terminer();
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

  // ── Résultat ──
  function terminer() {
    clearInterval(horloge); horloge = null;
    sonner(880, 0.9);
    const { position, date, heure, minutes, retrait } = S, rr = S.rr.map((v) => (v == null ? null : Math.round(v)));
    S.debut = null;
    let r;
    try { r = calculer(rr, R.seuil / 100); } catch (err) {
      zone.innerHTML = `<h1>Mesure inexploitable</h1><p>${err.message}</p><div class="pile" style="margin-top:20px"><button class="principal" data-re>Recommencer</button><button data-stop>Arrêter</button></div>`;
      zone.querySelector('[data-re]').onclick = direct; zone.querySelector('[data-stop]').onclick = accueil;
      return;
    }
    const couvert = rr.reduce((s, v) => s + (v ?? 0), 0) / 1000 / (minutes * 60 - retrait);
    const q = qualite(r.artefacts), aprem = +heure.slice(0, 2) >= 12, douteuse = q.cle === 'mauvais' || couvert < 0.7;
    const exclue = aprem || douteuse;
    zone.innerHTML = `<h1>${POSITIONS[position]}, ${heure}</h1>
      <dl class="carte valeurs"><div><dt>RMSSD</dt><dd>${nb(r.rmssd, 1)} <small>ms</small></dd></div><div><dt>ln(RMSSD)</dt><dd>${nb(r.lnrmssd, 2)}</dd></div><div><dt>SDNN</dt><dd>${nb(r.sdnn, 1)} <small>ms</small></dd></div>
      <div><dt>pNN50</dt><dd>${nb(r.pnn50)} <small>%</small></dd></div><div><dt>FC moyenne</dt><dd>${nb(r.fcMoy, 1)}</dd></div><div><dt>FC min</dt><dd>${nb(r.fcMin, 1)}</dd></div></dl>
      <div class="carte"><span class="etat ${q.cle}">${q.texte}</span><p class="doux">${nb(r.artefacts, 1)} % de battements écartés sur ${r.battements}.${couvert < 0.9 ? ` Il manque ${nb(100 * (1 - couvert))} % du signal.` : ''}</p>
      ${exclue ? `<p>${douteuse ? 'Signal insuffisant' : 'Mesure faite après midi'} : elle sera gardée mais ne comptera pas dans ta tendance.</p>` : ''}</div>
      <div class="pile"><div data-tags></div><label>Note<textarea rows="2" maxlength="500"></textarea></label>
      <button class="principal" data-ok>Enregistrer</button>${position === 'allonge' ? '<button data-debout>Enregistrer, puis mesurer debout</button>' : ''}<button data-re>Recommencer sans enregistrer</button><button data-stop>Abandonner</button></div>`;
    const tags = choixTags(); zone.querySelector('[data-tags]').append(tags);
    const garder = async (bouton) => {
      bouton.disabled = true;
      try { await poser('mesures', validerMesure({ ...r, id: nouvelId(), date, heure, source: 'ceinture', position, duree: minutes - retrait / 60, rr, note: zone.querySelector('textarea').value, tags: tags.valeur, exclue })); return true; }
      catch (err) { console.error(err); annoncer('Enregistrement impossible : ' + err.message); bouton.disabled = false; return false; }
    };
    zone.querySelector('[data-ok]').onclick = async (ev) => { if (await garder(ev.currentTarget)) { annoncer('Mesure enregistrée'); await accueil(); ouvrirRessenti(isoLocal(), accueil); } };
    const deb = zone.querySelector('[data-debout]');
    if (deb) deb.onclick = async () => { if (await garder(deb)) { S.position = 'debout'; direct(); annoncer('Enregistré. Lève-toi, puis démarre.'); } };
    zone.querySelector('[data-re]').onclick = direct;
    zone.querySelector('[data-stop]').onclick = accueil;
  }

  await accueil();
  return () => { quitte = true; toutFermer(); };
}
