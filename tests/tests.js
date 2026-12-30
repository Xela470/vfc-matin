// Ouvrir tests/ dans le navigateur : tout doit être vert.
import { lireAdresse, aEnvoyer } from '../js/liaison.js';
import { coder, lienMail, lireMail } from '../js/mail.js';
import { calculer, trierBattements, coherence, retirerDebut, recalculer, retraitPour } from '../js/hrv.js';
import { serie, analyser, alertes, lectureCommune, base, correlation } from '../js/readiness.js';
import { decoder } from '../js/ble.js';
import { hasard, donneesDemo } from '../js/demo.js';
import { versCsv, depuisCsv, versJson, depuisJson, depuisElite, sansDoublons, completer, validerMesure } from '../js/echanges.js';
import { decaler, dateValide, isoLocal, e } from '../js/outils.js';

const res = [];
const test = async (nom, fn) => { try { await fn(); res.push([nom, null]); } catch (err) { res.push([nom, err.message]); } };
const vaut = (a, b, tol = 1e-6) => { if (typeof b === 'number' ? !(Math.abs(a - b) <= tol) : JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`obtenu ${JSON.stringify(a)}, attendu ${JSON.stringify(b)}`); };
const leve = (fn, mot) => { try { fn(); } catch (err) { if (err.message.includes(mot)) return; throw err; } throw new Error('aucune erreur levée'); };
const alterne = (n, a = 980, b = 1020) => Array.from({ length: n }, (_, i) => (i % 2 ? b : a));

await test('RMSSD, FC, SDNN, pNN50 sur une série connue', () => {
  const r = calculer(alterne(300));
  vaut(r.rmssd, 40); vaut(r.fcMoy, 60); vaut(r.sdnn, 20, 0.1); vaut(r.pnn50, 0); vaut(r.lnrmssd, Math.log(40));
  vaut(calculer(alterne(300, 960, 1040)).pnn50, 100);
});
await test('Un artefact est écarté sans fausser le RMSSD', () => {
  const rr = alterne(300); rr[100] = 500; rr[200] = 1900;
  const r = calculer(rr);
  vaut(r.rmssd, 40); vaut(r.artefacts, 200 / 300, 1e-6);
});
await test('Une forte variation respiratoire n’est pas prise pour un artefact', () => {
  const rr = Array.from({ length: 300 }, (_, i) => 1250 + 350 * Math.sin((2 * Math.PI * i) / 7));
  vaut(trierBattements(rr).filter((x) => !x).length, 0);
});
await test('Inspirations profondes : 2 ou 3 battements courts de suite sont gardés', () => {
  const rr = Array.from({ length: 30 }, () => [1380, 1420, 1350, 1290, 1030, 950, 1080, 1440, 1400, 1370]).flat();
  vaut(trierBattements(rr).filter((x) => !x).length, 0);
});
await test('Extrasystole, battement manqué et battement compté en double sont écartés', () => {
  const ecartes = (...x) => { const rr = alterne(200); rr.splice(100, x.length, ...x); return trierBattements(rr).filter((g) => !g).length; };
  vaut(ecartes(650, 1350), 2); vaut(ecartes(2000), 1); vaut(ecartes(480, 520), 2);
});
await test('Une coupure du signal ne crée pas de faux écart', () => {
  vaut(calculer([...Array(100).fill(900), null, ...Array(100).fill(1000)]).rmssd, 0);
});
await test('Trop peu de battements : refus clair', () => leve(() => calculer(alterne(30)), 'exploitables'));
await test('La première minute est retirée', () => vaut(retirerDebut(Array(120).fill(1000), 60).length, 60));
await test('Cohérence : haute à 6 cycles/min, basse au hasard', () => {
  let t = 0; const h = hasard(1);
  const cale = Array.from({ length: 300 }, () => { const v = 1000 + 80 * Math.sin(2 * Math.PI * 0.1 * t); t += v / 1000; return v; });
  if (!(coherence(cale) > 85)) throw new Error('calé : ' + coherence(cale));
  const c = coherence(Array.from({ length: 300 }, () => 1000 + 40 * h.normal()));
  if (!(c < 30)) throw new Error('hasard : ' + c);
});
await test('Trame Bluetooth : 8 et 16 bits, RR multiples, contact', () => {
  const v = (...o) => new DataView(new Uint8Array(o).buffer);
  vaut(decoder(v(0x16, 60, 0, 4, 0, 2)), { fc: 60, rr: [1000, 500], contact: true });
  vaut(decoder(v(0x1d, 60, 0, 9, 9, 0, 4)), { fc: 60, rr: [1000], contact: false });
  vaut(decoder(v(0, 72)), { fc: 72, rr: [], contact: null });
});

const J = '2026-06-30';
const suite = (n, f = () => 60, extra = {}) => Array.from({ length: n }, (_, i) => ({ id: 'x' + i, date: decaler(J, -i), heure: '07:00', source: 'ceinture', position: 'allonge', rmssd: f(i), fcMoy: 48, ...extra }));
const S = (ms) => serie(ms, 'ceinture', 'allonge');
await test('Aucun score avant 14 matins, puis 7,5 pour un matin normal', () => {
  vaut(analyser(S(suite(14)), J).score, null);
  vaut(analyser(S(suite(15)), J).score, 7.5);
});
await test('Une chute fait baisser le score, le bonus est limité', () => {
  const v = (x) => analyser(S(suite(40, (i) => (i ? 60 + (i % 5) : x))), J).score;
  if (!(v(35) < 4.5)) throw new Error('chute : ' + v(35));
  vaut(v(300), v(250)); if (v(300) > 10) throw new Error('au-delà de 10');
});
await test('Le jour analysé ne compte pas dans sa base, ni les jours suivants', () => {
  vaut(base(S(suite(20, (i) => (i < 1 ? 5 : 60))), J).mu, Math.log(60));
  vaut(analyser(S(suite(30)), decaler(J, -20)).base.n, 9);
});
await test('Alerte : 3 matins bas de suite, pas 2, pas avec un trou', () => {
  const titre = (ms) => alertes(S(ms), J)[0].titre, f = (k) => (i) => (i < k ? 35 : 60 + (i % 5));
  vaut(titre(suite(40, f(3))), 'VFC basse 3 jours de suite');
  vaut(titre(suite(40, f(2))), 'VFC basse ce matin');
  vaut(titre(suite(40, f(3)).filter((_, i) => i !== 1)), 'VFC basse ce matin');
});
await test('Matin normal mais semaine basse : un message, sans feu vert', () => {
  const a = alertes(S(suite(40, (i) => (i > 0 && i < 7 ? 40 : 60 + (i % 5)))), J);
  vaut(a[0].titre, 'Matin dans ta norme');
});
await test('Une blessure notée remplace le feu vert pour la qualité', () => {
  const ms = suite(40, (i) => 60 + (i % 5) - 0.1);
  ms[0].rmssd = 62;
  if (!alertes(S(ms), J)[0].texte.includes('qualité')) throw new Error('feu vert attendu');
  const t = alertes(S(ms), J, 'genou droit')[0].texte;
  if (t.includes('qualité') || !t.includes('genou droit')) throw new Error(t);
});
await test('Positions séparées, mesures exclues ignorées, dernière du jour gardée', () => {
  const m = suite(1)[0];
  const s = serie([m, { ...m, id: 'b', heure: '07:20', rmssd: 70 }, { ...m, id: 'c', heure: '08:00', rmssd: 5, exclue: true }, { ...m, position: 'debout', heure: '09:00' }], 'ceinture', 'allonge');
  vaut(s[J].rmssd, 70);
});
await test('Corrélation : null sous 10 points, 1 sur une droite', () => {
  const p = (n) => Array.from({ length: n }, (_, i) => ({ x: i, y: 2 * i }));
  vaut(correlation(p(9)), null); vaut(correlation(p(10)), 1);
});

await test('CSV : aller-retour sans perte, note piégée comprise', () => {
  const m = validerMesure({ id: 'a', date: '2026-06-01', heure: '07:05', source: 'ceinture', position: 'debout', rmssd: 46.5, fcMoy: 77, note: '=A1;"x"\nfin', tags: ['alcool', 'voyage'], exclue: true });
  const r = { date: '2026-06-01', sommeilH: 7.5, sommeil: 4, fatigue: 3, courbatures: 3, stress: 2, humeur: 5, rpe: 6, duree: 50, charge: 300 };
  const l = depuisCsv(versCsv([m], [r]), {});
  vaut({ ...l.mesures[0], id: 'a' }, m); vaut(l.ressentis[0], r); vaut(l.refusees, 0);
});
await test('CSV extérieur : virgule décimale, date française, lignes absurdes refusées', () => {
  const l = depuisCsv('Date;HRV;FC repos;Sommeil\n01/06/2026;62,5;47;7,2\n02/06/2026;9999;47;\nn/a;60;;\n', { source: 'garmin', position: 'nuit' });
  vaut(l.mesures.length, 1); vaut(l.mesures[0].rmssd, 62.5); vaut(l.mesures[0].source, 'garmin'); vaut(l.ressentis[0].sommeilH, 7.2); vaut(l.refusees, 2);
  leve(() => depuisCsv('a;b\n1;2', {}), 'date');
});
await test('JSON : aller-retour, et refus d’un autre fichier', () => {
  const { mesures, ressentis } = donneesDemo();
  const l = depuisJson(versJson(mesures, ressentis, []));
  vaut(l.mesures.length, mesures.length); vaut(l.ressentis.length, ressentis.length); vaut(l.refusees, 0);
  leve(() => depuisJson('{"a":1}'), 'sauvegarde');
});
await test('Elite HRV : allongé puis debout, 1re minute retirée', () => {
  const f = (h, x) => ({ nom: `Nom/2026-06-01 ${h}.txt`, texte: x.join('\n') });
  const l = depuisElite([f('08-32-19', alterne(400, 740, 760)), f('08-26-50', alterne(300)), { nom: 'x/!About.txt', texte: 'x' }]);
  vaut(l.mesures.map((m) => m.position), ['allonge', 'debout']); vaut(l.mesures[0].rmssd, 40); vaut(l.mesures[0].duree, 4, 0.05); vaut(l.refusees, 1);
});
await test('Doublons écartés', () => { const m = suite(1); vaut(sansDoublons([{ ...m[0], id: 'autre' }, m[0]], m).length, 0); });
await test('Dates : jour impossible refusé, futur refusé, texte échappé', () => {
  vaut(dateValide('2026-02-30'), false); vaut(decaler('2026-03-01', -1), '2026-02-28');
  vaut(validerMesure({ date: decaler(isoLocal(), 1), rmssd: 50 }), null);
  vaut(e('<img onerror="x">'), '&lt;img onerror=&quot;x&quot;&gt;');
});

const deux = (fa, fd, fc = () => 48) => [...suite(40, fa, {}).map((m, i) => ({ ...m, fcMoy: fc(i) })), ...suite(40, fd, { position: 'debout', fcMoy: 75 }).map((m) => ({ ...m, id: 'd' + m.id }))];
await test('Lecture commune : chaque cas donne le bon message', () => {
  const n = (i) => 60 + (i % 5), b = (i) => (i ? n(i) : 35), lu = (...x) => lectureCommune(deux(...x), J)[0];
  const milieu = (i) => (i ? n(i) : 62);
  vaut(lu(milieu, milieu).titre, 'Dans ta norme, allongé et debout');
  vaut(lu(b, milieu).titre, 'VFC basse allongé seulement');
  vaut(lu(milieu, b).titre, 'VFC basse debout seulement');
  vaut(lu(b, b).titre, 'VFC basse dans les deux positions');
  vaut(lu(b, b, (i) => (i ? 48 : 60)).niveau, 'rouge');
  vaut(lu(milieu, milieu, (i) => (i ? 48 : 60)).niveau, 'orange');
  vaut(lu(milieu, (i) => (i < 3 ? 35 : n(i))).titre, 'VFC basse 3 jours de suite');
});
await test('Lecture commune : position ou base manquante, blessure', () => {
  const n = (i) => (i ? 60 + (i % 5) : 62), tous = deux(n, n);
  const sans = lectureCommune(tous.filter((m) => m.position !== 'debout' || m.date !== J), J)[0];
  if (!sans.texte.includes('debout manque')) throw new Error(sans.texte);
  vaut(lectureCommune(suite(5), J)[0].titre, 'Ta base se construit');
  if (!lectureCommune(tous, J, 'genou')[0].texte.includes('genou')) throw new Error('blessure oubliée');
  vaut(lectureCommune([], J), []);
});
await test('Recalcul : le début revient ou part, rien ne se perd', () => {
  const rr = [...Array.from({ length: 92 }, (_, i) => (i % 2 ? 700 : 600)), ...alterne(240)];
  const m = { id: 'a', rr, brut: true, rmssd: 1, note: 'n', exclue: false };
  const un = recalculer(m, { retrait: 60, seuil: 20 }), tout = recalculer(un, { retrait: 0, seuil: 20 });
  vaut(un.rmssd, 40, 1); vaut(un.note, 'n'); vaut(un.rr.length, 332);
  if (!(tout.rmssd > un.rmssd + 10)) throw new Error('début non repris');
  vaut(recalculer(tout, { retrait: 60, seuil: 20 }).rmssd, un.rmssd);
  vaut(recalculer({ ...m, corrigee: true }, { retrait: 60, seuil: 20 }), null);
  vaut(recalculer({ id: 'b', rmssd: 50 }, { retrait: 60, seuil: 20 }), null);
  vaut(recalculer({ ...m, rr: alterne(240), brut: undefined }, { retrait: 60, seuil: 20 }).battements, 240);
  vaut([retraitPour(5, 60), retraitPour(3.97, 60), retraitPour(2, 60)], [60, 60, 30]);
});
await test('Réimport : une ancienne mesure retrouve son début, garde note et étiquettes', () => {
  const vieille = { ...suite(1)[0], id: 'elite-x', rr: alterne(240), note: 'à moi', tags: ['alcool'] };
  const [c] = completer([{ ...vieille, note: '', tags: [], rr: alterne(300), brut: true }], [vieille]);
  vaut([c.rr.length, c.brut, c.note, c.tags], [300, true, 'à moi', ['alcool']]);
  vaut(completer([{ ...c }], [c]).length, 0);
});

await test('Liaison : adresse Tailscale seulement', () => {
  vaut(lireAdresse(' https://Mac.reseau-1.ts.net/x '), 'mac.reseau-1.ts.net');
  for (const x of ['', 'exemple.com', 'http://mac.reseau.ts.net', 'mac.reseau.ts.net.pirate.com', 'pirate.com/mac.reseau.ts.net', 'a@mac.reseau.ts.net', 'mac.reseau.ts.net:81']) vaut(lireAdresse(x), null);
});
await test('Liaison : seulement les mesures faites ici, une seule fois', () => {
  const m = (id, position, o = {}) => ({ id, date: J, heure: '08:00', source: 'ceinture', position, rmssd: 50, rr: [1000, null], brut: true, ...o });
  const tous = [m('a', 'allonge'), m('b', 'debout', { heure: '08:06' }), m('elite-x', 'allonge', { heure: '09:00' }), m('c', 'allonge', { date: decaler(J, -1), brut: undefined }), m('d', 'allonge', { date: decaler(J, -20) }), m('e', 'allonge', { date: decaler(J, -2), exclue: true })];
  const un = aEnvoyer(tous, [], J);
  vaut(un.jours, { [J]: { couche: { heure: '08:00', rr: [1000, null] }, debout: { heure: '08:06', rr: [1000, null] } } });
  vaut(aEnvoyer(tous, Object.values(un.cles), J).jours, {});
  vaut(aEnvoyer([tous[0]], [], J, false).jours, {});
  vaut(Object.keys(aEnvoyer([tous[0]], [], J).jours), [J]);
});

await test('Mail : texte complet, vérifiable, sans caractère à encoder', () => {
  const c = coder(J, { couche: { heure: '08:00', rr: [1000, null, 990] }, debout: { heure: '08:06', rr: [700] } });
  vaut(c, `VFC1_${J}_0800.1000.x.990_0806.700_S4.2690_FIN`);
  vaut(encodeURIComponent(c), c);
  vaut(new URL(lienMail('a@b.fr', c)).searchParams.get('body').includes(c), true);
  vaut(lireMail(' a.b+c@d.fr '), 'a.b+c@d.fr');
  for (const x of ['', 'a', 'a@b', 'a@b.fr?cc=x@y.fr', 'a@b.fr,c@d.fr']) vaut(lireMail(x), null);
});

const ko = res.filter((r) => r[1]);
document.getElementById('bilan').textContent = ko.length ? `${ko.length} échec(s) sur ${res.length}` : `${res.length} tests réussis`;
document.getElementById('liste').innerHTML = res.map(([n, x]) => `<p class="${x ? 'ko' : ''}">${x ? '✗' : '✓'} ${e(n)}${x ? ' : ' + e(x) : ''}</p>`).join('');
