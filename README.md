# VFC du matin

Application web personnelle pour mesurer, stocker et suivre la variabilité cardiaque (VFC) avec une ceinture Bluetooth (Polar H10 ou compatible). Pas de compte, pas de serveur : les mesures restent dans le navigateur de l'appareil, sauf si tu relies l'application à ton propre tableau de bord (voir Liaison).

## Quel navigateur ?

| Appareil | Mesure à la ceinture | Navigateur |
|---|---|---|
| iPhone | Oui | **Bluefy** (App Store). Safari, Chrome et Comet n'ont pas accès au Bluetooth |
| Android, Mac, PC | Oui | Chrome |
| Tous | Non, mais saisie à la main et import | N'importe lequel |

**Choisis un navigateur et gardes-y tes mesures.** Les données de Bluefy, de Safari et d'une icône sur l'écran d'accueil sont séparées. Pour passer de l'un à l'autre : Plus → Sauvegarde complète, puis Importer.

## Lancer sur le Mac

```bash
python3 -m http.server 8061 --bind 127.0.0.1
```

Puis ouvrir <http://localhost:8061> dans Chrome. Ouvrir `index.html` par un double-clic ne marche pas : les modules JavaScript demandent un serveur.

- Démo sans ceinture : <http://localhost:8061/?demo=1>
- Tests des calculs : <http://localhost:8061/tests/>

## Mettre en ligne (GitHub Pages, gratuit)

Le Bluetooth demande une adresse en `https`, ce que GitHub Pages fournit. Avec un compte gratuit, **le code est public**. Tes mesures n'y sont pas : ne dépose jamais tes exports dans ce dossier.

1. Sur github.com : **New repository**, nom `vfc-matin`, **Public**, puis **Create repository**.
2. **uploading an existing file** : glisser tout le contenu du dossier, puis **Commit changes**.
3. **Settings → Pages** : Source « Deploy from a branch », branche `main`, dossier `/ (root)`, **Save**.
4. Après une minute ou deux, l'adresse est `https://TON-COMPTE.github.io/vfc-matin/`.

Mise à jour : redéposer les fichiers modifiés. Si un fichier est ajouté, l'inscrire dans `sw.js` et y augmenter le numéro de `CACHE`.

## Installer sur le téléphone

**iPhone avec la ceinture**
1. Installer Bluefy, l'ouvrir, autoriser le Bluetooth.
2. Ouvrir l'adresse GitHub Pages et l'ajouter aux favoris de Bluefy.
3. Fermer Elite HRV et Polar Beat, mouiller les électrodes, puis « Mesurer maintenant ».
4. Si l'application dit que l'écran ne peut pas rester allumé : Réglages → Luminosité et affichage → Verrouillage automatique → Jamais, le temps de la mesure.

**iPhone sans ceinture (saisie et import)** : Safari → Partager → Sur l'écran d'accueil.

**Android** : Chrome → menu ⋮ → Installer l'application.

## Sauvegarder

iOS peut effacer les données d'un site peu utilisé, et supprimer Bluefy les efface à coup sûr. Fais une sauvegarde JSON toutes les deux semaines (Plus → Sauvegarde complète). Si le fichier ne sort pas, « Copier la sauvegarde » la place dans le presse-papiers.

## Comment les chiffres sont calculés

- **Début écarté** : 60 s par défaut (30 s au plus pour une mesure de 2 ou 3 min).
- **Artefacts** : un battement est écarté s'il s'éloigne de plus de 20 % de ses voisins, sort de la variation habituelle **et** est isolé. Un simple filtre à 20 % effacerait de vrais battements quand la VFC est élevée. Au-delà de 10 % écartés, la mesure ne compte pas dans la tendance.
- **Les deux** : enchaîne allongé puis debout avec un signal sonore, et lit les deux positions ensemble. La mesure allongé est enregistrée avant le passage debout.
- **Signal sonore** : prévu pour passer même en mode silencieux (à vérifier avec Plus → Tester le signal sonore). Il coupe une musique en cours, et le volume de l'iPhone doit être monté.
- **Écran allumé** : l'application empêche l'iPhone de se verrouiller pendant le chrono (verrou d'écran standard, sinon vidéo muette invisible). Essai sans ceinture : Respirer → Commencer sans ceinture, sans toucher l'écran.
- **Liaison** (facultative, éteinte par défaut) : Plus → Mission Control. Les battements partent après chaque enregistrement vers une adresse Tailscale privée (`*.ts.net`), et vers aucune autre. Un envoi raté repart à l'ouverture suivante.
- **Envoi par mail** (facultatif, éteint par défaut) : Plus → Envoi par mail. L'accueil prépare un message contenant les battements ; rien ne part sans ton appui sur Envoyer.
- **Recalcul** : les battements complets sont gardés. Changer le début écarté ou le seuil recalcule tout l'historique, sauf les valeurs saisies ou corrigées à la main.
- **Séries séparées** : allongé, assis, debout et Garmin ont chacun leur base.
- **Base** : les 60 jours précédents, à partir de 14 matins. **Plage normale** : moyenne ± 0,75 écart-type de ln(RMSSD).
- **Score sur 10** : `7,5 + 1,5 × (jour − moyenne des 7 jours précédents) / écart-type + 1 × (cette moyenne − base) / écart-type`, borné entre 1 et 10. Le bonus est limité, car une VFC très haute n'est pas toujours bon signe. Cette formule est un choix pratique, pas un score validé par une étude, et elle diffère de celle d'Elite HRV.
- **Mesure après midi** : gardée, mais hors tendance.
- **Cohérence** : part des variations du cœur entre 0,04 et 0,4 Hz située autour de 0,1 Hz.

## Fichiers

| Fichier | Rôle |
|---|---|
| `index.html`, `style.css` | Page et apparence |
| `js/app.js` | Navigation |
| `js/ecran-*.js` | Les cinq écrans |
| `js/formulaires.js` | Ressenti, fiche d'une mesure |
| `js/direct.js` | Écran allumé, son, tracé en direct |
| `js/ble.js`, `js/demo.js` | Vraie et fausse ceinture |
| `js/hrv.js`, `js/readiness.js` | Calculs, score, alertes |
| `js/db.js`, `js/echanges.js` | Stockage, import et export |
| `sw.js`, `manifest.json` | Hors ligne et installation |
| `vendor/chart.umd.js` | Chart.js 4.4.7 (licence MIT) |

Outil personnel de suivi, pas un dispositif médical.
