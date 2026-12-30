// Mode démo : fausse ceinture et 90 jours de données inventées.
// Ces données vivent dans une base séparée (voir db.js) : elles ne touchent jamais les vraies.
import { isoLocal, decaler } from './outils.js';

/** Générateur aléatoire reproductible : la démo est la même à chaque fois. */
export function hasard(graine) {
  let a = graine;
  const u = () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return { u, normal: () => Math.sqrt(-2 * Math.log(1 - u())) * Math.cos(2 * Math.PI * u()) };
}

/** Même interface que Ceinture. `vitesse` 10 : une mesure de 5 min dure 30 s. */
export class CeintureDemo {
  constructor(surTrame, surEtat, { vitesse = 10, fc = 50 } = {}) {
    Object.assign(this, { surTrame, surEtat, vitesse, fc, nom: 'Ceinture démo', t: 0, h: hasard(Date.now() | 0) });
  }
  async connecter() { this.surEtat('connectee'); this.#battre(); }
  #battre = () => {
    const base = 60000 / this.fc;
    let rr = base * (1 + 0.085 * Math.sin(2 * Math.PI * 0.1 * this.t)) + 18 * this.h.normal();
    if (this.h.u() < 0.004) rr *= 0.6;                 // un artefact de temps en temps
    this.t += rr / 1000;
    this.minuterie = setTimeout(() => {
      this.surTrame({ fc: Math.round(60000 / rr), rr: [rr], contact: true });
      this.#battre();
    }, rr / this.vitesse);
  };
  fermer() { clearTimeout(this.minuterie); }
}

export function donneesDemo(aujourdhui = isoLocal()) {
  const h = hasard(2026), mesures = [], ressentis = [];
  let fatigue = 0;
  for (let n = 89; n >= 1; n--) {
    const date = decaler(aujourdhui, -n);
    const repos = h.u() < 0.25, rpe = repos ? 0 : 3 + Math.floor(h.u() * 7), duree = repos ? 0 : 40 + Math.round(h.u() * 8) * 10;
    const charge = rpe * duree, sommeil = Math.min(9.5, Math.max(4.5, 7.4 + 0.8 * h.normal()));
    fatigue = 0.75 * fatigue + charge / 1000 - 0.08 * (sommeil - 7.4);
    const l = 4.25 - 0.16 * (fatigue - 1) + 0.07 * h.normal();
    const fc = 48 + 2.5 * (fatigue - 1) + h.normal();
    const mes = (source, position, rmssd, fcMoy, heure) => mesures.push({
      id: `demo-${source}-${position}-${n}`, date, heure, source, position, rmssd: +rmssd.toFixed(1), fcMoy: +fcMoy.toFixed(1),
      fcMin: null, sdnn: null, pnn50: null, artefacts: null, duree: null, note: '', tags: [], exclue: false });
    if (h.u() > 0.07) {
      mes('ceinture', 'allonge', Math.exp(l), fc, '07:10');
      mes('ceinture', 'debout', Math.exp(l - 0.85 + 0.08 * h.normal()), fc + 25 + 3 * h.normal(), '07:16');
    }
    mes('garmin', 'nuit', Math.exp(l - 0.12 + 0.06 * h.normal()), fc - 2, '06:50');
    const note5 = (x) => Math.min(5, Math.max(1, Math.round(x)));
    ressentis.push({ date, sommeilH: +sommeil.toFixed(1), sommeil: note5(3.5 + (sommeil - 7.4)), fatigue: note5(4.4 - fatigue * 0.5 + 0.5 * h.normal()),
      courbatures: note5(4.4 - charge / 500 + 0.5 * h.normal()), stress: note5(3.6 + h.normal()), humeur: note5(3.8 + 0.8 * h.normal()), rpe, duree, charge });
  }
  return { mesures, ressentis };
}
