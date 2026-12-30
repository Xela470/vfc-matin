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

// ── Son ──
// Sur iPhone, le bouton silencieux coupe les sons d'une page web, sauf ceux d'une « lecture audio »
// (comme une musique). On se déclare donc en lecture pendant le chrono, de deux façons :
//   1. navigator.audioSession (iOS 17 et plus) ;
//   2. une piste muette jouée en boucle, pour les navigateurs qui n'ont pas la première.
// Le volume de l'iPhone, lui, ne peut pas être changé par une page.
let audio, piste, arret;

function pisteMuette() {
  const n = 8000, v = new DataView(new ArrayBuffer(44 + n)), ecrire = (i, t) => [...t].forEach((c, k) => v.setUint8(i + k, c.charCodeAt(0)));
  ecrire(0, 'RIFF'); v.setUint32(4, 36 + n, true); ecrire(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, 8000, true); v.setUint32(28, 8000, true); v.setUint16(32, 1, true); v.setUint16(34, 8, true); ecrire(36, 'data'); v.setUint32(40, n, true);
  for (let i = 0; i < n; i++) v.setUint8(44 + i, 128);   // 128 = silence en 8 bits
  const a = new Audio(URL.createObjectURL(new Blob([v], { type: 'audio/wav' })));
  a.loop = true;
  return a;
}

/** À appeler depuis un appui : iOS n'autorise le son qu'à ce moment-là. */
export function preparerSon() {
  clearTimeout(arret);
  try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch { /* pas géré */ }
  try { audio ??= new AudioContext(); audio.resume().catch(() => {}); } catch { audio = null; }
  try { piste ??= pisteMuette(); piste.play().catch(() => {}); } catch { piste = null; }
}

/** Rend la main au reste de l'iPhone, après la fin du dernier bip. */
export function arreterSon() {
  clearTimeout(arret);
  arret = setTimeout(() => {
    piste?.pause();
    try { if (navigator.audioSession) navigator.audioSession.type = 'auto'; } catch { /* pas géré */ }
  }, 2000);
}

export async function sonner(hz = 660, s = 0.5) {
  navigator.vibrate?.(200);
  if (!audio) return;
  // Un appel ou une alarme peut avoir suspendu le son : on le relance avant le bip.
  if (audio.state !== 'running') await Promise.race([audio.resume().catch(() => {}), new Promise((r) => setTimeout(r, 1000))]);
  const g = audio.createGain(), t = audio.currentTime;
  g.gain.setValueAtTime(0.001, t); g.gain.exponentialRampToValueAtTime(0.7, t + 0.02);
  g.gain.setValueAtTime(0.7, t + s * 0.7); g.gain.exponentialRampToValueAtTime(0.001, t + s);
  const v = audio.createGain(); v.gain.value = 0.5;       // deux sons ajoutés : pas de saturation
  g.connect(v).connect(audio.destination);
  // Deux fréquences : le petit haut-parleur du téléphone rend mieux les aigus.
  for (const f of [hz, hz * 2]) { const o = audio.createOscillator(); o.frequency.value = f; o.connect(g); o.start(t); o.stop(t + s); }
}
/** Trois bips : « lève-toi ». */
export const sonnerDebout = () => [0, 500, 1000].forEach((ms) => setTimeout(() => sonner(880, 0.4), ms));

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
