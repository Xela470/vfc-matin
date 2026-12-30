// Respiration guidée : 5 s d'inspiration, 5 s d'expiration (6 cycles par minute).
import { tout, poser } from './db.js';
import { coherence } from './hrv.js';
import { ceinturePossible, nouvelleCeinture, erreurConnexion, preparerSon, arreterSon, sonner } from './direct.js';
import { garderAllume, preparerVeille } from './veille.js';
import { choix } from './formulaires.js';
import { annoncer, isoLocal, heureLocale, moyenne, nb, nouvelId, courtFr } from './outils.js';

export async function ecranRespirer(zone) {
  let ceinture = null, veille = null, image = 0, S = null, quitte = false, minutes = 5;
  const fermer = () => { cancelAnimationFrame(image); ceinture?.fermer(); ceinture = null; veille?.relacher(); veille = null; arreterSon(); document.body.classList.remove('plein'); };

  async function accueil() {
    fermer();
    const passe = (await tout('respirations')).sort((a, b) => (b.date + b.heure).localeCompare(a.date + a.heure)).slice(0, 5);
    if (quitte) return;
    zone.innerHTML = `<h1>Respiration guidée</h1><p class="doux">Inspire 5 s par le nez, expire 5 s, sans forcer. Fais-la après ta mesure du matin, jamais avant : elle change la VFC.</p>
      <div class="pile" style="margin:20px 0"><div data-dur></div>${ceinturePossible() ? '<button class="principal" data-avec>Commencer avec la ceinture</button>' : ''}<button data-sans class="${ceinturePossible() ? '' : 'principal'}">Commencer sans ceinture</button></div>
      ${passe.length ? `<div class="carte"><h2>Dernières séances</h2>${passe.map((p) => `<p>${courtFr(p.date)} · ${nb(p.minutes)} min${p.coherence != null ? ` · cohérence ${nb(p.coherence)} %` : ''}</p>`).join('')}</div>` : ''}`;
    zone.querySelector('[data-dur]').append(choix('Durée', [5, 10, 15, 20].map((n) => [n, `${n} min`]), minutes, (v) => (minutes = v)));
    zone.querySelector('[data-sans]').onclick = () => { preparerVeille(); preparerSon(); lancer(); };
    const avec = zone.querySelector('[data-avec]');
    if (avec) avec.onclick = async () => {
      preparerVeille(); preparerSon(); avec.disabled = true; avec.textContent = 'Connexion…';
      S = { rr: [], fcs: [], derniere: 0 };
      const c = nouvelleCeinture(({ fc, rr }) => {
        const t = performance.now();
        if (S.derniere && t - S.derniere > 4000) S.rr.push(null);
        S.derniere = t; S.fc = fc; S.fcs.push(fc); S.rr.push(...rr);
      }, (etat) => { if (etat === 'perdue') S.rr.push(null); if (etat === 'arretee') { S.fc = null; annoncer('Ceinture perdue : la séance continue sans elle.'); } }, { vitesse: 1, fc: 58 });
      try { await c.connecter(); } catch (err) {
        c.fermer(); if (quitte) return;
        const m = erreurConnexion(err); if (m) annoncer(m);
        avec.disabled = false; avec.textContent = 'Commencer avec la ceinture'; return;
      }
      if (quitte) return c.fermer();
      ceinture = c; lancer();
    };
  }

  async function lancer() {
    if (!ceinture) S = { rr: [], fcs: [] };
    veille = await garderAllume(preparerSon);
    if (quitte) return fermer();
    S.rr = []; S.fcs = [];
    document.body.classList.add('plein');
    zone.innerHTML = `<div class="direct" style="padding-bottom:0"><p class="doux" data-reste></p></div><div class="bulle"><i></i><b data-mot></b></div>
      <p style="text-align:center;font-size:22px;min-height:33px" data-fc></p><button data-stop style="margin-top:28px">Terminer</button>`;
    const debut = performance.now(), rond = zone.querySelector('.bulle i'), mot = zone.querySelector('[data-mot]'), reste = zone.querySelector('[data-reste]'), fc = zone.querySelector('[data-fc]');
    let phase = -1;
    const boucle = () => {
      const t = (performance.now() - debut) / 1000;
      if (t >= minutes * 60) return bilan(t);
      const p = Math.floor(t / 5) % 2, u = (1 - Math.cos((Math.PI * (t % 5)) / 5)) / 2;
      rond.style.transform = `scale(${0.45 + 0.55 * (p ? 1 - u : u)})`;
      if (p !== phase) { phase = p; mot.textContent = p ? 'Expire' : 'Inspire'; }
      const r = Math.ceil(minutes * 60 - t);
      reste.textContent = `Reste ${Math.floor(r / 60)}:${String(r % 60).padStart(2, '0')}`;
      if (ceinture) fc.textContent = S.fc ? `FC ${S.fc}` : 'En attente du signal';
      image = requestAnimationFrame(boucle);
    };
    zone.querySelector('[data-stop]').onclick = () => bilan((performance.now() - debut) / 1000);
    boucle();
  }

  async function bilan(s) {
    const avec = !!ceinture, { rr, fcs } = S;
    fermer();
    if (s < 60) { annoncer('Séance de moins d’une minute : non enregistrée.'); return accueil(); }
    sonner(520, 1);
    const c = avec ? coherence(rr) : null, fcMoy = fcs.length ? moyenne(fcs) : null;
    await poser('respirations', { id: nouvelId(), date: isoLocal(), heure: heureLocale(), minutes: Math.round(s / 60), coherence: c, fcMoy });
    if (quitte) return;
    zone.innerHTML = `<h1>Séance terminée</h1><dl class="carte valeurs"><div><dt>Durée</dt><dd>${nb(s / 60)} <small>min</small></dd></div><div><dt>FC moyenne</dt><dd>${nb(fcMoy)}</dd></div><div><dt>Cohérence</dt><dd>${c == null ? '–' : nb(c) + ' <small>%</small>'}</dd></div></dl>
      <p class="doux">${c == null ? (avec ? 'Signal insuffisant pour calculer la cohérence.' : 'La cohérence demande la ceinture.') : 'Part des variations de ton cœur qui suit le rythme de ta respiration. Compare-la à tes propres séances, pas à une autre application.'}</p><button class="principal" data-ok style="margin-top:20px">Fini</button>`;
    zone.querySelector('[data-ok]').onclick = accueil;
  }

  await accueil();
  return () => { quitte = true; fermer(); };
}
