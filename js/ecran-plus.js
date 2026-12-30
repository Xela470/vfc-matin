// Import, export et réglages.
import { tout, reglages, regler, poserLots, enDemo } from './db.js';
import { recalculer } from './hrv.js';
import { versCsv, versJson, depuisCsv, depuisJson, depuisElite, lireZip, donnerFichier } from './echanges.js';
import { enregistrerLot } from './import.js';
import { lireAdresse, synchroniser } from './liaison.js';
import { lireMail } from './mail.js';
import { choix } from './formulaires.js';
import { preparerSon, arreterSon, sonnerDebout } from './direct.js';
import { annoncer, isoLocal, courtFr, nb, CHOIX_POSITION } from './outils.js';

export async function ecranPlus(zone) {
  const R = await reglages();
  zone.innerHTML = `<h1>Données et réglages</h1>
    <section class="carte pile"><div><h2>Sauvegarder</h2><p class="doux">Tes données ne sont que sur cet appareil et dans ce navigateur. La sauvegarde JSON contient tout, le CSV s'ouvre dans un tableur.</p></div>
      <button class="principal" data-json>Sauvegarde complète (JSON)</button><button data-csv>Exporter en CSV</button><button data-copie>Copier la sauvegarde</button></section>
    <section class="carte pile"><div><h2>Importer</h2><p class="doux">Export Elite HRV (.zip ou .txt), sauvegarde JSON, ou CSV avec au moins une colonne « date ». Rien n'est écrasé : les mesures déjà présentes sont ignorées.</p></div>
      <label>Un CSV sans colonne « source » contient<select data-defaut><option value="garmin|nuit">ma VFC de nuit Garmin</option><option value="ceinture|allonge">mes mesures ceinture, allongé</option></select></label>
      <label>Fichiers<input type="file" data-fichier multiple></label>
      <details><summary>Coller du texte (CSV ou sauvegarde)</summary><textarea data-colle rows="4" style="margin:10px 0"></textarea><button data-coller>Importer ce texte</button></details>
      <p data-bilan role="status"></p></section>
    ${enDemo() ? '' : `<section class="carte pile"><div><h2>Mission Control</h2><p class="doux">Envoie chaque mesure à ton Mac après l'enregistrement, et récupère tes anciens matins Elite HRV. Tailscale doit être actif sur le téléphone.</p></div>
      <label>Adresse Tailscale du Mac<input data-adresse inputmode="url" autocapitalize="off" autocorrect="off" spellcheck="false" placeholder="mac.reseau.ts.net"></label>
      <button data-lier>Relier et synchroniser</button><button data-delier hidden>Couper la liaison</button><p class="doux" data-etat role="status"></p></section>
    <section class="carte pile"><div><h2>Envoi par mail</h2><p class="doux">Si Tailscale est bloqué par un autre VPN. Après chaque mesure, l'accueil propose un mail déjà rempli : tu appuies sur Envoyer, ton Mac le lit entre 6 h et 10 h.</p></div>
      <label>Boîte lue par ton Mac<input data-boite type="email" autocapitalize="off" autocorrect="off" spellcheck="false" placeholder="prenom@exemple.com"></label>
      <button data-boite-ok>Enregistrer</button><p class="doux" data-boite-etat role="status"></p></section>`}
    <section class="carte pile"><h2>Réglages</h2>
      <div><p class="doux">Position suivie en priorité</p><div data-pos></div></div>
      <div><p class="doux">Début de mesure non compté (30 s au plus pour une mesure de 2 ou 3 min)</p><div data-ret></div></div>
      <div><p class="doux">Écart à partir duquel un battement est suspect</p><div data-seuil></div></div>
      <p class="doux">Changer l'un de ces deux réglages recalcule tout l'historique à partir des battements enregistrés. Les valeurs saisies ou corrigées à la main ne bougent pas.</p>
      <div><button data-son>Tester le signal sonore</button><p class="doux" style="margin-top:6px">Trois bips, prévus pour passer même en mode silencieux. Le volume de l'iPhone doit être monté.</p></div>
      <label>Blessure ou interdit en cours<input data-blessure maxlength="80" placeholder="ex. genou droit" value=""></label>
      <p class="doux">Tant que ce champ est rempli, l'application ne propose pas de séance de qualité.</p></section>
    <section class="carte pile"><div><h2>Mode démo</h2><p class="doux">90 jours inventés et une fausse ceinture, dans un espace séparé de tes vraies mesures.</p></div><a class="bouton" href="${enDemo() ? './' : '?demo=1#mesure'}">${enDemo() ? 'Quitter la démo' : 'Essayer la démo'}</a></section>
    <p class="doux">Outil personnel de suivi, pas un dispositif médical. En cas de malaise, de douleur dans la poitrine ou de palpitations, consulte un médecin.</p>`;
  const q = (s) => zone.querySelector(s);

  const sauvegarde = async () => versJson(...(await Promise.all([tout('mesures'), tout('ressentis'), tout('respirations')])));
  q('[data-json]').onclick = async () => {
    if (await donnerFichier(`vfc-matin-${isoLocal()}.json`, await sauvegarde(), 'application/json')) await regler({ sauvegarde: isoLocal() });
  };
  q('[data-csv]').onclick = async () => donnerFichier(`vfc-matin-${isoLocal()}.csv`, versCsv(await tout('mesures'), await tout('ressentis')), 'text/csv');
  q('[data-copie]').onclick = async () => {        // repli si le navigateur refuse les fichiers
    try { await navigator.clipboard.writeText(await sauvegarde()); await regler({ sauvegarde: isoLocal() }); annoncer('Copié. Colle-le dans Notes ou dans un mail.'); }
    catch { annoncer('Copie refusée par le navigateur.'); }
  };

  const enregistrer = (lot) => enregistrerLot(lot, R);
  const defaut = () => { const [source, position] = q('[data-defaut]').value.split('|'); return { source, position }; };
  const texteVers = (t) => (t.trimStart().startsWith('{') ? depuisJson(t) : depuisCsv(t, defaut()));
  const dire = (b) => { q('[data-bilan]').textContent = `${b.m} mesure${b.m > 1 ? 's' : ''} et ${b.r} ressenti${b.r > 1 ? 's' : ''} ajouté${b.m + b.r > 1 ? 's' : ''}.${b.c ? ` ${b.c} ancienne${b.c > 1 ? 's' : ''} complétée${b.c > 1 ? 's' : ''}.` : ''}${b.deja ? ` ${b.deja} déjà présents.` : ''}${b.ko ? ` ${b.ko} ligne${b.ko > 1 ? 's' : ''} ou fichier${b.ko > 1 ? 's' : ''} illisible${b.ko > 1 ? 's' : ''}.` : ''}`; };

  q('[data-fichier]').onchange = async (ev) => {
    if (!ev.target.files.length) return;
    const somme = { c: 0, m: 0, r: 0, deja: 0, ko: 0 }, elite = [];
    q('[data-bilan]').textContent = 'Lecture…';
    try {
      for (const f of ev.target.files) {
        if (/\.zip$/i.test(f.name)) elite.push(...(await lireZip(await f.arrayBuffer())));
        else if (/\.txt$/i.test(f.name)) elite.push({ nom: f.name, texte: await f.text() });
        else { const b = await enregistrer(texteVers(await f.text())); for (const k in somme) somme[k] += b[k]; }
      }
      if (elite.length) { const b = await enregistrer(depuisElite(elite, R)); for (const k in somme) somme[k] += b[k]; }
      dire(somme);
    } catch (err) { console.error(err); q('[data-bilan]').textContent = 'Import impossible : ' + err.message; }
    ev.target.value = '';
  };
  q('[data-coller]').onclick = async () => {
    try { dire(await enregistrer(texteVers(q('[data-colle]').value))); q('[data-colle]').value = ''; }
    catch (err) { q('[data-bilan]').textContent = 'Import impossible : ' + err.message; }
  };

  if (!enDemo()) {
    const dit = (t) => (q('[data-etat]').textContent = t), pl = (n) => (n > 1 ? 's' : '');
    const montrer = () => { q('[data-delier]').hidden = !R.liaison; };
    q('[data-adresse]').value = R.liaison; montrer();
    if (R.liaisonLe) dit(`Dernier échange le ${courtFr(isoLocal(new Date(R.liaisonLe)))}.`);
    q('[data-lier]').onclick = async (ev) => {
      const adresse = lireAdresse(q('[data-adresse]').value), b = ev.currentTarget;
      if (!adresse) return dit('Adresse attendue du type mac.reseau.ts.net.');
      b.disabled = true; dit('Échange en cours…');
      try {
        await note({ liaison: adresse }); montrer();
        const r = await synchroniser({ elite: true }), n = r.recus.length, k = r.elite?.m ?? 0;
        dit(`Relié. ${n} matin${pl(n)} envoyé${pl(n)}, ${k} ancienne${pl(k)} mesure${pl(k)} Elite HRV ajoutée${pl(k)}${r.elite?.deja ? ` (${r.elite.deja} déjà là)` : ''}.${r.refus.map(([j, t]) => ` ${courtFr(j)} non pris : ${t}.`).join('')}`);
      } catch (err) { console.error(err); dit(err.message); }
      b.disabled = false;
    };
    q('[data-boite]').value = R.mail;
    q('[data-boite-ok]').onclick = async () => {
      const saisi = q('[data-boite]').value.trim(), mail = saisi ? lireMail(saisi) : '';
      if (mail == null) return (q('[data-boite-etat]').textContent = 'Cette adresse ne semble pas valide.');
      await note({ mail });
      q('[data-boite-etat]').textContent = mail ? "C'est réglé. L'envoi est proposé sur l'accueil après chaque mesure." : 'Envoi par mail coupé.';
    };
    q('[data-delier]').onclick = async () => { await note({ liaison: '' }); q('[data-adresse]').value = ''; montrer(); dit('Liaison coupée. Plus rien ne part de ce téléphone.'); };
  }
  q('[data-son]').onclick = () => { preparerSon(); sonnerDebout(); arreterSon(); };
  const note = (modif) => { Object.assign(R, modif); return regler(modif); };
  let file = Promise.resolve();                    // un recalcul à la fois, dans l'ordre des appuis
  const refaire = (modif) => {
    file = file.then(async () => {
      await note(modif);
      const ms = (await tout('mesures')).filter((m) => m.rr && !m.corrigee), faites = ms.map((m) => recalculer(m, R)).filter(Boolean);
      await poserLots({ mesures: faites });
      const sansDebut = 'retrait' in modif ? ms.filter((m) => !m.brut).length : 0;
      annoncer(sansDebut ? `Début non modifiable sur ${sansDebut} ancienne${sansDebut > 1 ? 's' : ''} mesure${sansDebut > 1 ? 's' : ''} : réimporte ton export Elite HRV.` : `${faites.length} mesure${faites.length > 1 ? 's' : ''} recalculée${faites.length > 1 ? 's' : ''}`);
    }).catch((err) => { console.error(err); annoncer('Recalcul impossible : ' + err.message); });
  };
  q('[data-pos]').append(choix('Position suivie', CHOIX_POSITION, R.position, (position) => note({ position })));
  q('[data-ret]').append(choix('Début non compté', [[0, 'Rien'], [30, '30 s'], [60, '1 min']], R.retrait, (retrait) => refaire({ retrait })));
  q('[data-seuil]').append(choix('Seuil', [15, 20, 25, 30].map((n) => [n, nb(n) + ' %']), R.seuil, (seuil) => refaire({ seuil })));
  q('[data-blessure]').value = R.blessure;
  q('[data-blessure]').onchange = (ev) => note({ blessure: ev.target.value.trim() });
}
