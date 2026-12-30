// Enregistrer un lot importé (fichier, texte collé ou Mission Control) sans rien écraser.
import { tout, poserLots } from './db.js';
import { recalculer } from './hrv.js';
import { sansDoublons, completer } from './echanges.js';

/** Renvoie { m, r, c, deja, ko } : mesures et ressentis ajoutés, mesures complétées, déjà là, refusés. */
export async function enregistrerLot(lot, R) {
  const [m, r, resp] = await Promise.all([tout('mesures'), tout('ressentis'), tout('respirations')]);
  const mesures = sansDoublons(lot.mesures, m), dates = new Set(r.map((x) => x.date)), ids = new Set(resp.map((x) => x.id));
  const ressentis = (lot.ressentis ?? []).filter((x) => !dates.has(x.date)), respirations = (lot.respirations ?? []).filter((x) => !ids.has(x.id));
  const completes = completer(lot.mesures, m).map((x) => recalculer(x, R) ?? x);
  await poserLots({ mesures: [...mesures, ...completes], ressentis, respirations });
  return { c: completes.length, m: mesures.length, r: ressentis.length, deja: lot.mesures.length - mesures.length + (lot.ressentis ?? []).length - ressentis.length, ko: lot.refusees ?? 0 };
}
