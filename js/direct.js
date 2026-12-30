// Ce que partagent la mesure et la respiration : ouvrir la ceinture, garder l'écran allumé, sonner.
import { Ceinture, bluetoothPossible } from './ble.js';
import { CeintureDemo } from './demo.js';
import { enDemo } from './db.js';

export const ceinturePossible = () => enDemo() || bluetoothPossible();
export const nouvelleCeinture = (surTrame, surEtat, optionsDemo) =>
  enDemo() ? new CeintureDemo(surTrame, surEtat, optionsDemo) : new Ceinture(surTrame, surEtat);

/** Message clair pour une connexion ratée ; null si on a simplement fermé la fenêtre de choix. */
export function erreurConnexion(err) {
  if (err.name === 'NotFoundError' || /cancel/i.test(err.message)) return null;
  return 'Connexion impossible. Mouille les électrodes, ferme les autres applications qui utilisent la ceinture (Elite HRV, Polar), puis réessaie.';
}

/** Garde l'écran allumé. `actif` vaut false si le navigateur ne sait pas le faire. */
export async function garderAllume() {
  let verrou = null, fini = false;
  const demander = async () => { try { if (!fini && !document.hidden) verrou = await navigator.wakeLock.request('screen'); } catch { verrou = null; } };
  await demander();
  document.addEventListener('visibilitychange', demander);
  return { actif: !!verrou, relacher() { fini = true; document.removeEventListener('visibilitychange', demander); verrou?.release?.().catch(() => {}); } };
}

let audio;
/** À appeler depuis un appui : iOS n'autorise le son qu'à ce moment-là. */
export function preparerSon() { try { audio ??= new AudioContext(); audio.resume(); } catch { audio = null; } }
export function sonner(hz = 660, s = 0.5) {
  navigator.vibrate?.(200);
  if (!audio) return;
  const o = audio.createOscillator(), g = audio.createGain(), t = audio.currentTime;
  o.frequency.value = hz;
  g.gain.setValueAtTime(0.15, t); g.gain.exponentialRampToValueAtTime(0.001, t + s);
  o.connect(g).connect(audio.destination); o.start(t); o.stop(t + s);
}

/** Tracé des derniers intervalles RR, battement par battement. */
export function tracer(toile, rr) {
  const r = devicePixelRatio || 1, l = toile.clientWidth, h = toile.clientHeight, c = toile.getContext('2d');
  toile.width = l * r; toile.height = h * r; c.scale(r, r);
  const v = rr.slice(-60), ok = v.filter((x) => x != null);
  if (ok.length < 2) return;
  const mi = Math.min(...ok), ec = Math.max(60, Math.max(...ok) - mi);
  c.strokeStyle = '#338ced'; c.lineWidth = 2; c.lineJoin = 'round'; c.beginPath();
  let leve = true;
  v.forEach((x, i) => {
    if (x == null) { leve = true; return; }
    c[leve ? 'moveTo' : 'lineTo']((i / 59) * l, h - 8 - ((x - mi) / ec) * (h - 16));
    leve = false;
  });
  c.stroke();
}
