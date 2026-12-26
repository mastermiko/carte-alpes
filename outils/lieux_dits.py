"""Villages, hameaux et quartiers proches des pistes et des remontées, d'après OpenStreetMap : site/data/lieux-dits.json.
Usage : lieux_dits.py extrait.osm.pbf"""
import json, math, os, subprocess, sys, tempfile, unicodedata
from collections import defaultdict
from commun import PXH, PXW, charger, ecrire, px, texte

GENRES = {'town': 2, 'village': 2, 'suburb': 1, 'quarter': 1, 'neighbourhood': 1, 'hamlet': 1}  # 2 : bourg ou village, 1 : hameau ou quartier
KM = 26.549  # mètres par pixel de carte
CASE = 20  # pixels
LIMITE = 900  # mètres jusqu'à la piste ou la remontée la plus proche


def lignes(pbf, sortie, *filtres):
    """Objets de l'extrait qui répondent aux filtres, un GeoJSON par ligne."""
    r = sortie + '.pbf'
    subprocess.run(['osmium', 'tags-filter', '-O', '-o', r, pbf, *filtres], check=True)
    subprocess.run(['osmium', 'export', '-O', '-f', 'geojsonseq', '-x', 'print_record_separator=false', '-o', sortie, r], check=True)
    with open(sortie) as f:
        for l in f:
            yield json.loads(l)


def points(g):
    c = g['coordinates']
    while c and isinstance(c[0][0], list):
        c = [p for q in c for p in q]
    return c


def plat(n):
    return ''.join(c for c in unicodedata.normalize('NFD', n.lower()) if c.isalnum())


def principal(pbf):
    with tempfile.TemporaryDirectory(dir=os.environ.get('RUNNER_TEMP')) as tmp:
        cases = defaultdict(list)
        n = 0
        for o in lignes(pbf, os.path.join(tmp, 'reseau'), 'w/piste:type=downhill', 'w/aerialway=gondola,cable_car,mixed_lift,chair_lift,drag_lift,t-bar,j-bar,platter,rope_tow', 'w/railway=funicular'):
            if o['geometry']['type'] == 'Point':
                continue
            for p in points(o['geometry']):
                x, y = px(p[0], p[1])
                cases[int(x // CASE), int(y // CASE)].append((x, y))
                n += 1
        print(n, 'points de pistes et de remontées')
        pas = math.ceil(LIMITE / KM / CASE)
        L = []
        for o in lignes(pbf, os.path.join(tmp, 'lieux'), 'nwr/place=' + ','.join(GENRES)):
            t = o['properties']
            nom = texte(t.get('name') or '')
            if not nom or t.get('place') not in GENRES:
                continue
            P = points(o['geometry']) if o['geometry']['type'] != 'Point' else [o['geometry']['coordinates']]
            x, y = px(sum(p[0] for p in P) / len(P), sum(p[1] for p in P) / len(P))
            if not (60 < x < PXW - 460 and 0 < y < PXH - 1500):
                continue
            i, j = int(x // CASE), int(y // CASE)
            d = min((math.hypot(a - x, b - y) for u in range(-pas, pas + 1) for v in range(-pas, pas + 1) for a, b in cases.get((i + u, j + v), ())), default=1e9) * KM
            if d <= LIMITE:
                L.append((nom, GENRES[t['place']], round(x), round(y), o['geometry']['type'] == 'Point'))
    connus = defaultdict(list)
    for l in charger('lieux.json'):
        connus[plat(l[0])].append((l[2], l[3]))
    R = []
    for nom, g, x, y, _ in sorted(L, key=lambda l: (-l[1], not l[4], l[0])):  # le plus important d'abord, un point avant un contour
        c = plat(nom)
        if any(math.hypot(a - x, b - y) * KM < 2500 for a, b in connus[c]):
            continue
        connus[c].append((x, y))
        R.append([nom, g, x, y])
    if len(R) < 500:
        sys.exit(f'Trop peu de lieux : {len(R)}')
    ecrire('lieux-dits.json', sorted(R, key=lambda l: (l[2], l[3])), lignes=True)
    print(len(R), 'lieux gardés,', sum(l[1] == 2 for l in R), 'villages ;', [l[0] for l in R if 4600 < l[2] < 5500 and 10200 < l[3] < 10900][:60])


if __name__ == '__main__':
    principal(sys.argv[1])
