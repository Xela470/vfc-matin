// Ceinture cardiaque par Web Bluetooth (service standard « Heart Rate », 0x180D).
// Fonctionne dans Chrome (Android, Mac, Windows) et, sur iPhone, dans le navigateur Bluefy.

export const bluetoothPossible = () => !!navigator.bluetooth?.requestDevice;

/** Décode une trame Heart Rate Measurement (0x2A37). Les RR arrivent en 1/1024 s. */
export function decoder(vue) {
  const f = vue.getUint8(0);
  let i = 1;
  const fc = f & 1 ? vue.getUint16(i, true) : vue.getUint8(i);
  i += f & 1 ? 2 : 1;
  if (f & 8) i += 2;                                   // énergie dépensée : inutile ici
  const rr = [];
  if (f & 16) for (; i + 1 < vue.byteLength; i += 2) rr.push((vue.getUint16(i, true) * 1000) / 1024);
  return { fc, rr, contact: f & 4 ? !!(f & 2) : null }; // null : la ceinture ne le dit pas
}

const attendre = (ms) => new Promise((r) => setTimeout(r, ms));

export class Ceinture {
  vitesse = 1;
  /** surTrame({fc, rr, contact}) ; surEtat('connectee' | 'perdue' | 'arretee') */
  constructor(surTrame, surEtat) { this.surTrame = surTrame; this.surEtat = surEtat; }

  /** À appeler depuis un appui sur un bouton : le navigateur l'exige. */
  async connecter() {
    this.appareil = await navigator.bluetooth.requestDevice({ filters: [{ services: ['heart_rate'] }] });
    this.nom = this.appareil.name || 'Ceinture';
    this.appareil.addEventListener('gattserverdisconnected', this.#coupure);
    await this.#ouvrir();
  }

  async #ouvrir() {
    const serveur = await this.appareil.gatt.connect();
    const service = await serveur.getPrimaryService('heart_rate');
    this.mesure?.removeEventListener('characteristicvaluechanged', this.#trame);
    this.mesure = await service.getCharacteristic('heart_rate_measurement');
    this.mesure.addEventListener('characteristicvaluechanged', this.#trame);
    await this.mesure.startNotifications();
    if (this.voulu) return this.fermer();              // fermée pendant la connexion
    this.surEtat('connectee');
  }

  #trame = (ev) => { if (!this.voulu) this.surTrame(decoder(ev.target.value)); };

  // Coupure involontaire : on réessaie pendant environ 30 s sans rien demander.
  #coupure = async () => {
    if (this.voulu || this.reprise) return;
    this.reprise = true;
    this.surEtat('perdue');
    for (let k = 0; k < 10 && !this.voulu; k++) {
      await attendre(3000);
      try { await this.#ouvrir(); this.reprise = false; return; } catch { /* nouvel essai */ }
    }
    this.reprise = false;
    if (!this.voulu) this.surEtat('arretee');
  };

  fermer() {
    this.voulu = true;
    this.appareil?.removeEventListener('gattserverdisconnected', this.#coupure);
    this.mesure?.removeEventListener('characteristicvaluechanged', this.#trame);
    try { this.appareil?.gatt.disconnect(); } catch { /* déjà fermée */ }
  }
}
