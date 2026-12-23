"""Limites exactes des parcs nationaux hors de France, depuis OpenStreetMap.

Une limite n'est acceptée que si sa superficie s'écarte de moins de 3 % de la superficie officielle.
"""
import json, math, sys, time
from urllib.parse import quote
from commun import GX, GY, charger, ecrire, lire, option, px
from relief_fin import tuile

NOMS = {'Parc national du Grand Paradis': 'Gran Paradiso|Grand Paradis', 'Parc national du Stelvio': 'Stelvio|Stilfserjoch', 'Parc national suisse': 'Schweizerischer Nationalpark|Parc Naziunal Svizzer|Parco Nazionale Svizzero',
        'Parc national des Hohe Tauern': 'Hohe Tauern', 'Parc national du Gesäuse': 'Gesäuse', 'Parc national de Kalkalpen': 'Kalkalpen', 'Parc national de Berchtesgaden': 'Berchtesgaden',
        'Parc national des Dolomites de Belluno': 'Dolomiti Bellunesi', 'Parc national du Val Grande': 'Val Grande'}


def anneaux(membres):
    """Assemble les tronçons extérieurs en anneaux fermés."""
    S, R = [[(p['lon'], p['lat']) for p in m['geometry'] if p] for m in membres if m.get('type') == 'way' and m.get('role') in ('outer', '') and m.get('geometry')], []
    while S:
        a = S.pop()
        while a[0] != a[-1]:
            for i, s in enumerate(S):
                if s[0] == a[-1] or s[-1] == a[-1]:
                    a += (s if s[0] == a[-1] else s[::-1])[1:]
                    S.pop(i)
                    break
            else:
                return []
        R.append(a)
    return R


def km2(r):
    """Superficie en km², projection équivalente locale."""
    k = math.pi / 180 * 6371.0088
    P = [(x * k, math.sin(math.radians(y)) * 6371.0088) for x, y in r]
    return abs(sum(a * d - b * c for (a, b), (c, d) in zip(P, P[1:]))) / 2


def allege(P, tol):
    """Douglas-Peucker sans récursion."""
    G, pile = {0, len(P) - 1}, [(0, len(P) - 1)]
    while pile:
        a, b = pile.pop()
        (x0, y0), (x1, y1), m, k = P[a], P[b], tol, None
        L = math.hypot(x1 - x0, y1 - y0)
        for i in range(a + 1, b):
            x, y = P[i]
            d = abs((x1 - x0) * (y0 - y) - (x0 - x) * (y1 - y0)) / L if L else math.hypot(x - x0, y - y0)
            if d > m:
                m, k = d, i
        if k:
            G.add(k)
            pile += [(a, k), (k, b)]
    return [P[i] for i in sorted(G)]


CACHE = {}


def altitude(x, y):
    z = 11
    k = 2 ** (12 - z) / 2  # px de niveau 12 par pixel de tuile 512
    u, v = (x + GX * 2048) / k, (y + GY * 2048) / k
    t = (z, int(u // 512), int(v // 512))
    if t not in CACHE:
        CACHE[t] = tuile(*t)
    h = CACHE[t]
    return 0 if h is None else float(h[int(v % 512), int(u % 512)])


def principal():
    P, L, faits = charger('parcs.json'), (charger('parcs-lignes.json') if charger('options.json').get('parcs') else {}), []
    for i, p in enumerate(P):
        if p['n'] not in NOMS or (p['ok'] and str(i) in L and '--tout' not in sys.argv):
            continue
        q = f'[out:json][timeout:90];relation["boundary"~"^(national_park|protected_area)$"]["name"~"{NOMS[p["n"]]}"](43.4,5,48.1,16);out geom;'
        b = None
        for pause in (3, 30, 60, 90):  # service partagé : on attend entre deux demandes
            time.sleep(pause)
            try:
                b = lire('https://overpass-api.de/api/interpreter', donnees=('data=' + quote(q)).encode(), maxi=40_000_000, attente=120, essais=1)
                break
            except RuntimeError as e:
                print(p['n'], ':', e, flush=True)
        best = None
        for e in json.loads(b or b'{}').get('elements', []):
            R = anneaux(e.get('members', []))
            s = sum(map(km2, R))
            if R and (best is None or abs(s - p['ar']) < abs(best[1] - p['ar'])):
                best = (R, s)
        if not best or abs(best[1] / p['ar'] - 1) > .03:
            print(f"::warning::{p['n']} : {'aucune limite' if not best else f'{best[1]:.0f} km² pour {p['ar']} officiels'}, contour approché conservé")
            continue
        R = [allege([px(*c) for c in r], 1.5) for r in best[0]]
        p['r'], p['ok'] = [[[round(a), round(b)] for a, b in r[:-1]] for r in R], 1
        Q = []
        for r in R:
            Q += [-1, -1, -1] if Q else []
            for (a, b), (c, d) in zip(r, r[1:]):
                n = max(1, math.ceil(math.hypot(c - a, d - b) / 4))
                for k in range(n + (c == r[-1][0] and d == r[-1][1])):
                    x, y = a + (c - a) * k / n, b + (d - b) * k / n
                    Q += [round(x, 1), round(y, 1), round(altitude(x, y))]
        L[str(i)] = Q
        faits.append(p['n'])
        print(p['n'], round(best[1]), 'km²')
    if not faits:
        sys.exit('aucune limite acceptée')
    ecrire('parcs.json', P, lignes=True)
    ecrire('parcs-lignes.json', L)
    option('parcs')


if __name__ == '__main__':
    principal()
