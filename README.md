# Carte 3D des Alpes : relief et neige

Site statique : relief, domaines skiables, neige du jour, ouverture des pistes, risque d'avalanche, parcs et webcams.

La carte ne remplace ni le bulletin d'avalanche officiel ni l'avis d'un professionnel.

## Fonctionnement

| Tâche | Fichier | Déclenchement |
| --- | --- | --- |
| Publication | `.github/workflows/publier.yml` | À chaque modification de `site/`, seulement si l'essai réussit |
| Essai | `.github/workflows/essai-en-ligne.yml` | Avant chaque publication, ou à la main |
| Neige du jour | `.github/workflows/neige.yml` | De novembre à mai, une tentative par heure de 5 h à 14 h, sans effet si le relevé a moins de 2 h 30 ; chaque lundi le reste de l'année |
| Neige vue par satellite | `.github/workflows/satellite.yml` | Deux fois par jour de novembre à mai |
| Données de fond | `.github/workflows/donnees.yml` | À la main, onglet Actions |

Données de fond : `forets` (hauteur des arbres par domaine), `batiments` (bâtiments, remontées, pistes surfaciques, routes et tunnels d'OpenStreetMap), `lieux-dits` (villages, hameaux et quartiers à moins de 900 m du réseau), `relief` (10 domaines les plus fréquentés, environ 6,6 m), `ete` (image Sentinel-2), `parcs` (limites exactes), `historique` (jours passés depuis le 1er décembre), `webcams` (demande le secret `WINDY_KEY`).

Neige vue par satellite : `outils/satellite.py` assemble les passages Copernicus des 14 derniers jours et garde, en chaque point, le dernier sans nuage. Le poids d'une observation baisse avec son âge, et tombe si les stations voisines ont mesuré depuis une chute de neige ou une fonte. Demande les secrets `COPERNICUS_CLE` et `COPERNICUS_SECRET`. Le résultat (environ 4 Mo) est rangé sur la branche `satellite`, qui ne garde qu'un enregistrement ; `publier.yml` l'ajoute au site. S'il manque, la carte affiche la neige calculée seule.

Chaque production vérifie son résultat et ne modifie rien en cas de donnée incomplète.

Essai : la carte est ouverte dans Chromium, Firefox et WebKit, au format téléphone puis ordinateur. Il vérifie que le relief est réellement dessiné, que chaque programme graphique lit 16 images au plus (limite des iPhone), que le skieur touche le sol dans huit stations, puis le tunnel, le mode hors ligne et la position. Un échec bloque la mise en ligne. Les mises à jour de données (neige, satellite) ne passent pas par cet essai.

Historique des versions : `VERSIONS.md`.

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
cd outils && python3 essais.py && python3 essais_satellite.py
cd ../site && python3 -m http.server 8000
```
