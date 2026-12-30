// Stockage local (IndexedDB). Rien ne sort de l'appareil, sauf liaison réglée par Alex (liaison.js).
// La démo a sa propre base, pour ne jamais mélanger de fausses données aux vraies.
import { donneesDemo } from './demo.js';

export const enDemo = () => new URLSearchParams(location.search).has('demo');
const TABLES = { mesures: 'id', ressentis: 'date', respirations: 'id', reglages: 'cle' };
const DEFAUTS = { cle: 'r', duree: 5, retrait: 60, seuil: 20, position: 'deux', blessure: '', sauvegarde: null, liaison: '', mail: '', liaisonLe: null, envoyes: [] };

let ouverture;
function ouvrir() {
  return (ouverture ??= new Promise((ok, ko) => {
    const r = indexedDB.open(enDemo() ? 'vfc-demo' : 'vfc-matin', 1);
    r.onupgradeneeded = () => { for (const [t, cle] of Object.entries(TABLES)) r.result.createObjectStore(t, { keyPath: cle }); };
    r.onsuccess = () => ok(r.result);
    r.onerror = () => ko(r.error);
  }));
}

/** Une transaction = tout ou rien : un import interrompu ne laisse pas de moitié. */
async function agir(tables, mode, fn) {
  const db = await ouvrir();
  return new Promise((ok, ko) => {
    const tx = db.transaction(tables, mode), res = fn(tx);
    tx.oncomplete = () => ok(res?.result);
    tx.onerror = tx.onabort = () => ko(tx.error ?? new Error('Enregistrement interrompu'));
  });
}

export const tout = (table) => agir([table], 'readonly', (tx) => tx.objectStore(table).getAll());
export const lire = (table, cle) => agir([table], 'readonly', (tx) => tx.objectStore(table).get(cle));
export const poser = (table, objet) => agir([table], 'readwrite', (tx) => tx.objectStore(table).put(objet));
export const retirer = (table, cle) => agir([table], 'readwrite', (tx) => tx.objectStore(table).delete(cle));
/** lots = { mesures: [...], ressentis: [...] } */
export const poserLots = (lots) => {
  const noms = Object.keys(lots).filter((t) => t in TABLES);
  return agir(noms, 'readwrite', (tx) => { for (const t of noms) for (const o of lots[t]) tx.objectStore(t).put(o); });
};

export const reglages = async () => ({ ...DEFAUTS, ...(await lire('reglages', 'r')) });
export const regler = async (modif) => poser('reglages', { ...(await reglages()), ...modif });

export async function preparer() {
  if (enDemo()) {
    if (!(await tout('mesures')).length) await poserLots(donneesDemo());
  } else {
    await navigator.storage?.persist?.().catch(() => {}); // demande au navigateur de ne pas effacer
  }
}
