# Carte 3D des Alpes : relief et neige

Site statique : relief, domaines skiables, neige du jour, ouverture des pistes, risque d'avalanche, parcs et webcams.

La carte ne remplace ni le bulletin d'avalanche officiel ni l'avis d'un professionnel.

## Fonctionnement

| Tâche | Fichier | Déclenchement |
| --- | --- | --- |
| Publication | `.github/workflows/publier.yml` | À chaque modification de `site/` |
| Neige du jour | `.github/workflows/neige.yml` | Deux fois par jour de novembre à mai, chaque lundi le reste de l'année |
| Données de fond | `.github/workflows/donnees.yml` | À la main, onglet Actions |

Données de fond : `relief` (10 domaines les plus fréquentés, environ 6,6 m), `ete` (image Sentinel-2), `parcs` (limites exactes), `historique` (jours passés depuis le 1er décembre), `webcams` (demande le secret `WINDY_KEY`).

Chaque production vérifie son résultat et ne modifie rien en cas de donnée incomplète.

Contrôles à la main : `essai-en-ligne.yml` ouvre le site publié dans Chromium, Firefox et WebKit, avec et sans réseau ; `essai-satellite.yml` vérifie l'accès aux images de neige.

## Sécurité

- Aucun secret dans le code ni dans les pages.
- La page ne charge que ses propres fichiers. Exception : l'image d'une webcam Windy, après un clic.
- La position du visiteur, demandée seulement après un clic, reste dans la page : ni envoi, ni enregistrement, ni trace dans l'adresse.
- Le mode hors ligne (`site/sw.js`, `site/js/horsligne.js`) ne garde que des fichiers du site, à la demande du visiteur.
- Les données reçues sont filtrées, bornées et échappées avant affichage.
- Les scripts ne contactent qu'une liste fermée d'hôtes, en HTTPS.
- Les actions GitHub et les bibliothèques sont figées par empreinte, avec des droits minimaux.

## Essai en local

```
cd outils && python3 essais.py
cd ../site && python3 -m http.server 8000
```
