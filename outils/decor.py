"""Décor réel des domaines : forêts (hauteur des arbres vue par satellite), bâtiments, remontées avec pylônes, pistes surfaciques, routes.
Usage : decor.py osm <extrait.osm.pbf> | decor.py forets | decor.py fond
Produit site/decor/<id>.bin, site/decor/<id>.webp, site/data/tunnels.json, site/data/decor.json et site/data/foret.jpg."""
import json, math, os, struct, subprocess, sys, tempfile
import numpy as np
from PIL import Image
from commun import GX, GY, PXH, PXW, RACINE, charger, px

MARGE = 60  # pixels de niveau 12 autour de chaque domaine, environ 1,6 km
SORTIE = os.path.join(RACINE, 'decor')
CHM = 'https://dataforgood-fb-data.s3.amazonaws.com/forests/v2/global/dinov3_global_chm_v2_ml3/chm/'
WC = 'https://esa-worldcover.s3.eu-central-1.amazonaws.com/v200/2021/map/ESA_WorldCover_10m_2021_v200_'
OPT = dict(GDAL_DISABLE_READDIR_ON_OPEN='EMPTY_DIR', AWS_NO_SIGN_REQUEST='YES', GDAL_HTTP_MAX_RETRY='5', GDAL_HTTP_RETRY_DELAY='2', GDAL_HTTP_MULTIRANGE='YES', VSI_CACHE='TRUE')


def domaines():
    """Grands domaines et leur cadre, en pixels de carte."""
    R = []
    for d in charger('domaines.json'):
        if d['g']:
            b = d['bb']
            R.append((d['id'], d['n'], [max(0, int(b[0]) - MARGE), max(0, int(b[1]) - MARGE), min(PXW, int(b[2]) + MARGE), min(PXH, int(b[3]) + MARGE)]))
    return R


def lonlat(x, y):
    k = 4096 * 256
    return (x + GX * 2048) / k * 360 - 180, math.degrees(math.atan(math.sinh(math.pi * (1 - 2 * (y + GY * 2048) / k))))


# ───── OpenStreetMap
def extraire(pbf, tmp):
    """Réduit l'extrait des Alpes aux cadres des domaines et aux objets utiles, puis l'écrit en lignes GeoJSON."""
    F = []
    for i, n, (a, b, c, d) in domaines():
        (lo0, la1), (lo1, la0) = lonlat(a, b), lonlat(c, d)
        F.append([[[lo0, la0], [lo1, la0], [lo1, la1], [lo0, la1], [lo0, la0]]])
    zone = os.path.join(tmp, 'zone.geojson')
    with open(zone, 'w') as f:
        json.dump({'type': 'Feature', 'properties': {}, 'geometry': {'type': 'MultiPolygon', 'coordinates': F}}, f)
    a, b, c = (os.path.join(tmp, x) for x in ('a.osm.pbf', 'b.osm.pbf', 'c.geojsonseq'))
    cle = ['nwr/aerialway', 'wr/piste:type=downhill', 'wa/building', 'w/railway=funicular,rack,narrow_gauge,light_rail', 'w/highway=primary,secondary,tertiary,unclassified,residential,trunk']
    subprocess.run(['osmium', 'tags-filter', '-O', '-o', a, pbf, *cle], check=True)
    subprocess.run(['osmium', 'extract', '-O', '-s', 'complete_ways', '-p', zone, '-o', b, a], check=True)
    subprocess.run(['osmium', 'export', '-O', '-f', 'geojsonseq', '-x', 'print_record_separator=false', '-o', c, b], check=True)
    return b, c


KM = 26.549  # mètres par pixel de carte, à 46° N
TYPES = {'gondola': 0, 'mixed_lift': 0, 'cable_car': 1, 'chair_lift': 2, 'drag_lift': 3, 't-bar': 3, 'j-bar': 3, 'platter': 3, 'rope_tow': 3}


def boite(P):
    """Plus petit rectangle orienté autour d'un contour : centre, longueur, largeur (m), angle (radians)."""
    P = np.asarray(P)
    m = None
    for i in range(len(P) - 1):
        d = P[i + 1] - P[i]
        l = np.hypot(*d)
        if l < 1e-6:
            continue
        u = d / l
        a, b = P @ u, P @ np.array([-u[1], u[0]])
        A = np.ptp(a) * np.ptp(b)
        if m is None or A < m[0]:
            ca, cb = (a.max() + a.min()) / 2, (b.max() + b.min()) / 2
            m = (A, u * ca + np.array([-u[1], u[0]]) * cb, np.ptp(a) * KM, np.ptp(b) * KM, math.atan2(u[1], u[0]))
    return None if m is None else m[1:]


def aire(P):
    P = np.asarray(P)
    return abs(np.dot(P[:-1, 0], P[1:, 1]) - np.dot(P[1:, 0], P[:-1, 1])) / 2 * KM * KM


def nombre(t, defaut=0.):
    try:
        v = float(str(t).split()[0].replace(',', '.').rstrip('m'))
        return v if 0 < v < 1e4 else defaut
    except (ValueError, IndexError):
        return defaut


def simplifier(P, tol):
    """Douglas-Peucker."""
    P = np.asarray(P, float)
    if len(P) < 3:
        return P
    garde, pile = np.zeros(len(P), bool), [(0, len(P) - 1)]
    garde[[0, -1]] = True
    while pile:
        a, b = pile.pop()
        if b - a < 2:
            continue
        d = P[b] - P[a]
        l = np.hypot(*d)
        v = P[a + 1:b] - P[a]
        e = np.abs(d[0] * v[:, 1] - d[1] * v[:, 0]) / l if l > 1e-9 else np.hypot(v[:, 0], v[:, 1])
        k = int(e.argmax())
        if e[k] > tol:
            garde[a + 1 + k] = True
            pile += [(a, a + 1 + k), (a + 1 + k, b)]
    return P[garde]


def pylones(pbf):
    """Positions des pylônes, à 1e-6 degré près, pour les reconnaître dans les câbles."""
    with tempfile.TemporaryDirectory() as t:
        a, b = os.path.join(t, 'p.osm.pbf'), os.path.join(t, 'p.geojsonseq')
        subprocess.run(['osmium', 'tags-filter', '-O', '-R', '-o', a, pbf, 'n/aerialway=pylon'], check=True)
        subprocess.run(['osmium', 'export', '-O', '-f', 'geojsonseq', '-x', 'print_record_separator=false', '-o', b, a], check=True)
        return {tuple(round(v, 6) for v in json.loads(l)['geometry']['coordinates']) for l in open(b)}


def osm(pbf):
    os.makedirs(SORTIE, exist_ok=True)
    D = domaines()
    B, L, A, V = ({i: [] for i, _, _ in D} for _ in range(4))
    U = []  # tunnels des pistes et des funiculaires
    # bâtiments, lignes de remontées, aires de pistes, voies
    cadres = np.array([c for _, _, c in D], float)
    ids = [i for i, _, _ in D]
    with tempfile.TemporaryDirectory(dir=os.environ.get('RUNNER_TEMP')) as tmp:
        b, c = extraire(pbf, tmp)
        Y = pylones(b)
        print(len(Y), 'pylônes')
        for l in open(c):
            o = json.loads(l)
            g, t = o['geometry'], o['properties']
            G = {'Polygon': lambda: g['coordinates'][:1], 'MultiPolygon': lambda: [q[0] for q in g['coordinates']], 'LineString': lambda: [g['coordinates']]}.get(g['type'])
            if not G:
                continue
            for R in G():
                P = np.array([px(q[0], q[1]) for q in R])
                m = P.mean(0)
                ou = [ids[k] for k in np.nonzero((cadres[:, 0] <= m[0]) & (cadres[:, 1] <= m[1]) & (cadres[:, 2] > m[0]) & (cadres[:, 3] > m[1]))[0]]
                if not ou:
                    continue
                if g['type'] == 'LineString' and (t.get('tunnel', 'no') != 'no' or t.get('covered') == 'yes') and (t.get('piste:type') == 'downhill' or t.get('railway') in ('funicular', 'rack')):
                    U.append((0 if 'piste:type' in t else 1, t.get('piste:name') or t.get('name') or '', simplifier(P, .05).round(2).tolist()))
                    continue
                if t.get('aerialway') in TYPES and g['type'] == 'LineString':
                    f = [tuple(round(v, 6) for v in q[:2]) in Y for q in R]
                    x = (TYPES[t['aerialway']], P, f, min(255, int(nombre(t.get('aerialway:occupancy'), 0))))
                    for i in ou:
                        L[i].append(x)
                elif t.get('piste:type') == 'downhill' and g['type'] != 'LineString' and aire(P) > 1500:
                    x = simplifier(P, .10)
                    for i in ou:
                        A[i].append(x)
                elif 'building' in t and g['type'] != 'LineString' and t['building'] not in ('no', 'ruins', 'collapsed'):
                    s = aire(P)
                    q = boite(P) if s > 24 else None
                    if q and q[1] < 400:
                        h = nombre(t.get('height')) or nombre(t.get('building:levels')) * 3.0 + (2.5 if t.get('building:levels') else 0)
                        grand = s > 420 or h > 14
                        h = min(80., h or (13. if s > 900 else 10. if s > 420 else 7.5 if s > 90 else 4.5))
                        for i in ou:
                            B[i].append((q[0][0], q[0][1], min(255, max(q[1], 3)), min(255, max(q[2], 3)), q[3], h, grand, s / max(1., q[1] * q[2])))
                elif 'highway' in t and g['type'] == 'LineString':
                    x = simplifier(P, .12)
                    for i in ou:
                        V[i].append((0 if t['highway'] in ('primary', 'trunk', 'secondary') else 1, x))
    total = 0
    pistes = reperes()
    for i, n, (x0, y0, x1, y1) in D:
        q = lambda v, o: min(65535, max(0, round((v - o) * 32)))  # pas de 0,8 m
        pt = lambda P: b''.join(struct.pack('<HH', q(x, x0), q(y, y0)) for x, y in P)
        near = proche(pistes, x0, y0, x1, y1)
        bat = [b for b in B[i] if near(b[0], b[1])]
        o = [struct.pack('<4sHHHHHHHH', b'DEC1', x0, y0, x1, y1, len(bat), len(L[i]), len(A[i]), len(V[i]))]
        for x, y, lo, la, an, h, grand, plein in bat:
            o.append(struct.pack('<HHBBBB', q(x, x0), q(y, y0), int(lo), int(la), int((an % math.pi) / math.pi * 255), max(1, min(127, int(h * 1.5))) | (128 if grand else 0)))
        for k, P, f, occ in L[i]:
            o.append(struct.pack('<BBH', k, occ, min(65535, len(P))) + pt(P) + bytes(1 if v else 0 for v in f))
        for P in A[i]:
            o.append(struct.pack('<H', len(P)) + pt(P))
        for k, P in V[i]:
            o.append(struct.pack('<BH', k, len(P)) + pt(P))
        o = b''.join(o)
        total += len(o)
        with open(os.path.join(SORTIE, f'{i}.bin'), 'wb') as f:
            f.write(o)
        if i < 12 or len(o) > 200_000:
            print(f'{i} {n} : {len(bat)} bâtiments, {len(L[i])} remontées dont {sum(any(l[2]) for l in L[i])} avec pylônes, {len(A[i])} pistes surfaciques, {len(V[i])} routes, {len(o) / 1e3:.0f} ko')
    print(f'{len(D)} domaines, {total / 1e6:.1f} Mo')
    U = [list(x) for x in {json.dumps(u): u for u in U}.values()]
    U = [u for u in U if u[0] or couvert(u[2])]
    with open(os.path.join(RACINE, 'data', 'tunnels.json'), 'w') as f:
        json.dump(U, f, ensure_ascii=False, separators=(',', ':'))
    print(len(U), 'tunnels :', [(u[1], round(sum(math.dist(a, b) for a, b in zip(u[2], u[2][1:])) * KM), u[2][0]) for u in U])


def couvert(P):
    """Vrai si la montagne passe d'au moins 3 m au-dessus du tunnel : écarte les simples passages sous un pont."""
    from relief_fin import tuile
    P = np.asarray(P)
    l = np.concatenate([[0], np.cumsum(np.hypot(*np.diff(P, axis=0).T))])
    if l[-1] * KM < 14:
        return False
    s = np.linspace(0, l[-1], max(6, int(l[-1] * KM / 4)))
    H = []
    for x, y in zip(np.interp(s, l, P[:, 0]), np.interp(s, l, P[:, 1])):
        u, v = (x + GX * 2048) * 4, (y + GY * 2048) * 4  # niveau 13, tuiles de 512 pixels
        k = (13, int(u // 512), int(v // 512))
        if k not in TUILES:
            TUILES[k] = tuile(*k)
        if TUILES[k] is None:
            return True
        H.append(float(TUILES[k][int(v % 512), int(u % 512)]))
    H = np.array(H)
    return bool((H - np.interp(s, [0, l[-1]], [H[0], H[-1]])).max() >= 3)


TUILES = {}


def reperes():
    """Points des pistes et remontées déjà connus (contours des domaines), pour ne garder que les bâtiments proches."""
    return {i: r for i, r in charger('contours.json')}


def proche(C, x0, y0, x1, y1):
    """Grille de 5 pixels : vrai à moins de 1 km environ d'un contour ou à l'intérieur."""
    from PIL import ImageDraw, ImageFilter
    w, h = (x1 - x0) // 4 + 1, (y1 - y0) // 4 + 1
    im = Image.new('L', (w, h))
    d = ImageDraw.Draw(im)
    for r in C.values():
        for a in r:
            if len(a) > 2 and any(x0 <= p[0] <= x1 and y0 <= p[1] <= y1 for p in a[::4]):
                d.polygon([((p[0] - x0) / 4, (p[1] - y0) / 4) for p in a], fill=255)
    M = np.asarray(im.filter(ImageFilter.MaxFilter(17))) > 0
    return lambda x, y: bool(M[min(h - 1, max(0, int((y - y0) / 4))), min(w - 1, max(0, int((x - x0) / 4)))])


# ───── forêts
def quad(x, y, z):
    return ''.join(str((x >> i & 1) + 2 * (y >> i & 1)) for i in range(z - 1, -1, -1))


def forets():
    """Hauteur moyenne des arbres à 6,6 m, par domaine (Meta et WRI, version 2)."""
    import rasterio
    from concurrent.futures import ThreadPoolExecutor
    from rasterio.windows import Window
    os.makedirs(SORTIE, exist_ok=True)
    # une dalle de niveau 10 couvre 1024 pixels de carte ; la carte commence à (GX, GY) dalles de niveau 9 de 2048 pixels
    def bloc(cle, x0, y0, x1, y1):  # cadre en pixels de carte -> hauteur moyenne, 4 points par pixel
        tx, ty = cle
        o = np.zeros(((y1 - y0) * 4, (x1 - x0) * 4), 'f4')
        q = quad(GX * 2 + tx, GY * 2 + ty, 10)
        try:
            with rasterio.open('/vsicurl/' + CHM + q + '.tif') as d:
                e = d.width / 1024
                if tx == 0 and ty == 0 or bloc.vu < 1:
                    bloc.vu += 1
                    print(q, d.width, d.height, d.dtypes, d.profile.get('blockxsize'), d.overviews(1), d.nodata, flush=True)
                f = Window((x0 - tx * 1024) * e, (y0 - ty * 1024) * e, (x1 - x0) * e, (y1 - y0) * e)
                a = d.read(1, window=f, out_shape=((y1 - y0) * 8, (x1 - x0) * 8), resampling=rasterio.enums.Resampling.average).astype('f4')
                if d.nodata is not None:
                    a[a == d.nodata] = 0
                a[(a > 60) | (a < 0) | ~np.isfinite(a)] = 0
                a[a < 1.5] = 0
                o[:] = a.reshape(o.shape[0], 2, o.shape[1], 2).mean((1, 3))
        except rasterio.errors.RasterioIOError as ex:
            print('::warning::', q, 'absente', str(ex)[:120], flush=True)
        return o
    bloc.vu = 0
    def un(D):
        i, n, (x0, y0, x1, y1) = D
        o = np.zeros(((y1 - y0) * 4, (x1 - x0) * 4), 'f4')
        for ty in range(y0 // 1024, (y1 - 1) // 1024 + 1):
            for tx in range(x0 // 1024, (x1 - 1) // 1024 + 1):
                a, b, c, d = max(x0, tx * 1024), max(y0, ty * 1024), min(x1, tx * 1024 + 1024), min(y1, ty * 1024 + 1024)
                o[(b - y0) * 4:(d - y0) * 4, (a - x0) * 4:(c - x0) * 4] = bloc((tx, ty), a, b, c, d)
        f = os.path.join(SORTIE, f'{i}.webp')
        Image.fromarray(np.clip(o * 9, 0, 255).round().astype('u1')).save(f, quality=34, method=6)
        return f'{i} {n} : {o.shape[1]} × {o.shape[0]}, {(o > 2).mean():.0%} boisé, {os.path.getsize(f) / 1e3:.0f} ko', os.path.getsize(f)
    D, t = domaines(), 0
    with rasterio.Env(**OPT), ThreadPoolExecutor(8) as ex:
        for r, s in ex.map(un, D):
            t += s
            print(r, flush=True)
    print(f'{t / 1e6:.1f} Mo')


def fond():
    """Part de forêt sur toute la carte à 106 m (ESA WorldCover 2021, 10 m)."""
    import rasterio
    H, L = PXH // 4, PXW // 4
    lon = np.array([lonlat((i + .5) * 1.0, 0)[0] for i in range(L * 4)])
    lat = np.array([lonlat(0, j + .5)[1] for j in range(H * 4)])
    S = np.zeros((H * 4, L * 4), 'u1')
    with rasterio.Env(**OPT):
        for la in range(39, 51, 3):
            for lo in range(0, 21, 3):
                I, J = np.nonzero((lon >= lo) & (lon < lo + 3))[0], np.nonzero((lat >= la) & (lat < la + 3))[0]
                if not len(I) or not len(J):
                    continue
                u = f'{WC}N{la:02d}E{lo:03d}_Map.tif'
                try:
                    with rasterio.open('/vsicurl/' + u) as d:
                        a = d.read(1, out_shape=(18000, 18000)) == 10
                except rasterio.errors.RasterioIOError:
                    print(u, 'absente')
                    continue
                y, x = ((la + 3 - lat[J]) * 6000).astype(int).clip(0, 17999), ((lon[I] - lo) * 6000).astype(int).clip(0, 17999)
                S[np.ix_(J, I)] = a[np.ix_(y, x)]
                print(u.rsplit('/', 1)[1], round(float(a.mean()), 3), flush=True)
    o = S.reshape(H, 4, L, 4).mean((1, 3)) * 255
    f = os.path.join(RACINE, 'data', 'foret.jpg')
    Image.fromarray(o.round().astype('u1')).resize((4096, 2560), Image.BOX).save(f, quality=58, optimize=True)
    print(f'{os.path.getsize(f) / 1e6:.2f} Mo, {o.mean() / 255:.0%} de forêt')


def poids():
    """Taille du décor de chaque domaine, annoncée avant un enregistrement hors ligne."""
    T = {}
    for i, _, _ in domaines():
        f = [os.path.join(SORTIE, f'{i}.{e}') for e in ('bin', 'webp')]
        if all(map(os.path.exists, f)):
            T[str(i)] = sum(map(os.path.getsize, f))
    with open(os.path.join(RACINE, 'data', 'decor.json'), 'w') as f:
        json.dump(T, f, separators=(',', ':'))


if __name__ == '__main__':
    {'osm': lambda: osm(sys.argv[2]), 'forets': forets, 'fond': fond}[sys.argv[1]]()
    poids()
