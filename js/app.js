// Point d'entrée : navigation entre les écrans (#mesure, #tableau…).
import { enDemo, preparer } from './db.js';
import { e } from './outils.js';
import { ecranMesure } from './ecran-mesure.js';
import { ecranTableau } from './ecran-tableau.js';
import { ecranRespirer } from './ecran-respirer.js';
import { ecranHistorique } from './ecran-historique.js';
import { ecranPlus } from './ecran-plus.js';
import { synchroniser } from './liaison.js';

const ECRANS = { mesure: ecranMesure, tableau: ecranTableau, respirer: ecranRespirer, historique: ecranHistorique, plus: ecranPlus };
let nettoyer = null, tour = 0;

/** Chaque écran reçoit un élément neuf et peut renvoyer une fonction de nettoyage. */
async function afficher() {
  const nom = Object.hasOwn(ECRANS, location.hash.slice(1)) ? location.hash.slice(1) : 'mesure', moi = ++tour;
  nettoyer?.(); nettoyer = null;
  document.body.classList.remove('plein');
  document.getElementById('fiche').close();
  document.querySelectorAll('nav a').forEach((a) => (a.hash === '#' + nom ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current')));
  const zone = document.createElement('div');
  document.getElementById('ecran').replaceChildren(zone);
  scrollTo(0, 0);
  try {
    const fin = await ECRANS[nom](zone);
    if (moi === tour) nettoyer = fin; else fin?.();   // écran quitté pendant son chargement
  } catch (err) {
    console.error(err);
    zone.innerHTML = `<h1>Écran indisponible</h1><p>${e(err.message)}</p>`;
  }
}

document.getElementById('demo').hidden = !enDemo();
try {
  await preparer();
  addEventListener('hashchange', afficher);
  await afficher();
  synchroniser({ avecIncomplet: false }).catch((err) => console.warn(err));   // ce qui n'était pas parti
} catch (err) {
  console.error(err);
  document.getElementById('ecran').innerHTML = `<h1>Stockage indisponible</h1><p>Ce navigateur refuse d'enregistrer des données (navigation privée ?). ${e(err?.message)}</p>`;
}
if ('serviceWorker' in navigator && location.hostname !== 'localhost') navigator.serviceWorker.register('sw.js').catch(() => {});
