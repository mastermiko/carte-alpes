"""Étendue de la neige vue par satellite (Copernicus, Fractional Snow Cover, 20 m) : dernier passage sans nuage en chaque point.
Produit, hors de l'historique Git : neige-vue.jpg (part de neige, 8192 × 5120), sa version réduite, neige-vue-age.png et neige-vue.json."""
import datetime as dt, hashlib, hmac, io, json, os, re, sys, urllib.error, urllib.request
from concurrent.futures import ThreadPoolExecutor
from urllib.parse import quote
import numpy as np
from PIL import Image
from commun import GX, GY, OUVRE, PXH, PXW, RACINE, charger, lire_json, px, verifier

JEU = 'clms_wsi_fractional-snow-cover_europe_utm_20m_daily_v2'
S3, REGION, SEAU = 'eodata.dataspace.copernicus.eu', 'default', 'eodata'
ALPES = 'POLYGON((5.4 43.6,15.2 43.6,15.2 48.0,5.4 48.0,5.4 43.6))'
JOURS = 14  # au-delà, une observation ne dit plus rien de la neige d'aujourd'hui
NUAGE = 205  # codes du produit : 0 à 100 = part de neige, 205 = nuage, 255 = hors image
PAS, L, H = 4, PXW // 4, PXH // 4  # grille produite : 4 pixels de la carte, environ 106 m
Image.MAX_IMAGE_PIXELS = 60_000_000

NOM = re.compile(r'^/eodata/CLMS/[\w/.-]+_T(3[1-3])([A-Z]{3})_(\d{8})T(\d{6})_[\w.-]+$')


def signature(hote, chemin, params, cle, secret, quand, region=REGION):
    """En-têtes d'une lecture S3 signée (AWS Signature V4, sans corps)."""
    vide, t, j = hashlib.sha256(b'').hexdigest(), quand.strftime('%Y%m%dT%H%M%SZ'), quand.strftime('%Y%m%d')
    req = '&'.join(f"{quote(k, safe='-_.~')}={quote(str(v), safe='-_.~')}" for k, v in sorted(params.items()))
    noms, portee = 'host;x-amz-content-sha256;x-amz-date', f'{j}/{region}/s3/aws4_request'
    canon = f"GET\n{quote(chemin, safe='/-_.~')}\n{req}\nhost:{hote}\nx-amz-content-sha256:{vide}\nx-amz-date:{t}\n\n{noms}\n{vide}"
    k = ('AWS4' + secret).encode()
    for x in (j, region, 's3', 'aws4_request'):
        k = hmac.new(k, x.encode(), hashlib.sha256).digest()
    s = hmac.new(k, f'AWS4-HMAC-SHA256\n{t}\n{portee}\n{hashlib.sha256(canon.encode()).hexdigest()}'.encode(), hashlib.sha256).hexdigest()
    return req, {'x-amz-date': t, 'x-amz-content-sha256': vide, 'Authorization': f'AWS4-HMAC-SHA256 Credential={cle}/{portee}, SignedHeaders={noms}, Signature={s}'}


def s3(chemin, params=None, maxi=60_000_000):
    """Lit un objet ou une liste ; en cas de refus, seul le code d'erreur est affiché."""
    req, h = signature(S3, chemin, params or {}, os.environ['COPERNICUS_CLE'].strip(), os.environ['COPERNICUS_SECRET'].strip(), dt.datetime.now(dt.timezone.utc))
    url = f"https://{S3}{quote(chemin, safe='/-_.~')}" + ('?' + req if req else '')
    verifier(url)
    try:
        with OUVRE.open(urllib.request.Request(url, headers=h), timeout=120) as f:
            b = f.read(maxi + 1)
    except urllib.error.HTTPError as e:
        c = re.search(rb'<Code>(\w+)</Code>', e.read(4000))
        raise RuntimeError(f'accès S3 refusé : {e.code} {c[1].decode() if c else ""}') from None
    if len(b) > maxi:
        raise RuntimeError('réponse trop grande')
    return b


def catalogue(zone, jours, n=400):
    """Produits les plus récents qui touchent la zone. Le catalogue est public."""
    d = (dt.datetime.now(dt.timezone.utc) - dt.timedelta(jours)).strftime('%Y-%m-%dT00:00:00.000Z')
    f = (f"Collection/Name eq 'CLMS' and Attributes/OData.CSC.StringAttribute/any(att:att/Name eq 'datasetIdentifier' and att/OData.CSC.StringAttribute/Value eq '{JEU}')"
         f" and OData.CSC.Intersects(area=geography'SRID=4326;{zone}') and ContentDate/Start gt {d}")
    o = lire_json(f"https://catalogue.dataspace.copernicus.eu/odata/v1/Products?$filter={quote(f)}&$orderby={quote('ContentDate/Start desc')}&$top={n}", attente=120)
    if o is None:
        raise RuntimeError('catalogue : requête refusée')
    return [p['S3Path'] for p in o.get('value', []) if isinstance(p.get('S3Path'), str) and NOM.search(p['S3Path'])]


def reduire(a):
    """Image à 20 m -> part de neige moyenne et validité à 100 m. Les abords des nuages, souvent faux, sont écartés."""
    n = a.shape[0] // 5
    b = a[:n * 5, :n * 5].reshape(n, 5, n, 5).swapaxes(1, 2).reshape(n, n, 25)
    v = b <= 100
    nv = v.sum(2)
    m = (b * v).sum(2) / np.maximum(nv, 1)
    return m.astype('f4'), (nv >= 13) & ~elargir((b == NUAGE).sum(2) >= 5, 2)


def elargir(m, r):
    """Dilatation carrée de rayon r."""
    for axe in (0, 1):
        o = m.copy()
        for d in range(1, r + 1):
            for a, b in ((slice(d, None), slice(None, -d)), (slice(None, -d), slice(d, None))):
                ia, ib = ((a, slice(None)), (b, slice(None))) if axe == 0 else ((slice(None), a), (slice(None), b))
                o[ia] |= m[ib]
        m = o
    return m


def utm(lon, lat, zone):
    """Longitude et latitude (radians) -> mètres UTM nord (séries de Krüger, précision bien inférieure au mètre)."""
    a, f, n = 6378137., 1 / 298.257223563, 1 / 298.257223563 / (2 - 1 / 298.257223563)
    A = a / (1 + n) * (1 + n * n / 4 + n ** 4 / 64)
    e = 2 * np.sqrt(n) / (1 + n)
    t = np.sinh(np.arctanh(np.sin(lat)) - e * np.arctanh(e * np.sin(lat)))
    dl = lon - np.radians(zone * 6 - 183)
    xi, eta = np.arctan2(t, np.cos(dl)), np.arctanh(np.sin(dl) / np.sqrt(1 + t * t))
    al = (n / 2 - 2 / 3 * n * n + 5 / 16 * n ** 3, 13 / 48 * n * n - 3 / 5 * n ** 3, 61 / 240 * n ** 3)
    x = eta + sum(c * np.cos(2 * j * xi) * np.sinh(2 * j * eta) for j, c in enumerate(al, 1))
    y = xi + sum(c * np.sin(2 * j * xi) * np.cosh(2 * j * eta) for j, c in enumerate(al, 1))
    return 500000 + .9996 * A * x, .9996 * A * y


K0 = 4096 * 256
LON = ((np.arange(L) + .5) * PAS + GX * 2048) / K0 * 2 * np.pi - np.pi
LAT = np.arctan(np.sinh(np.pi * (1 - 2 * ((np.arange(H) + .5) * PAS + GY * 2048) / K0)))


def grille(zone, x0, y0):
    """Carreau UTM de 109,8 km -> où lire chaque point de la carte : fenêtre et coordonnées à 100 m."""
    c = 109_800
    g = np.meshgrid(LON[::32], LAT[::32])
    x, y = utm(g[0], g[1], zone)
    j, i = np.nonzero((x > x0 - 4000) & (x < x0 + c + 4000) & (y < y0 + 4000) & (y > y0 - c - 4000))
    if not len(i):
        return None
    f = slice(max(0, j.min() * 32 - 32), min(H, j.max() * 32 + 64)), slice(max(0, i.min() * 32 - 32), min(L, i.max() * 32 + 64))
    x, y = utm(*np.meshgrid(LON[f[1]], LAT[f[0]]), zone)
    return f, ((x - x0) / 100 - .5).astype('f4'), ((y0 - y) / 100 - .5).astype('f4')


def lire_carreau(chemin):
    """Télécharge la part de neige au sol d'un passage : (moyenne, validité, abscisse, ordonnée du coin)."""
    x = s3('/' + SEAU, {'list-type': 2, 'prefix': chemin[len('/eodata/'):], 'max-keys': 60}).decode()
    k = next(k for k in re.findall(r'<Key>([^<]+)</Key>', x) if k.endswith('_FSCOG.tif'))
    i = Image.open(io.BytesIO(s3(f'/{SEAU}/{k}')))
    if i.size != (5490, 5490) or i.mode != 'L':
        raise ValueError(f'image inattendue {i.size} {i.mode}')
    t = i.tag_v2[33922]
    return *reduire(np.asarray(i)), float(t[3]), float(t[4])


def assembler(chemins, lecture=lire_carreau):
    """Du passage le plus récent au plus ancien : chaque point garde sa première observation sans nuage."""
    V, Q = np.zeros((H, L), 'f4'), np.zeros((H, L), 'u1')  # part de neige ; rang du jour (0 = jamais vu)
    J, G, pleins, rates, lus = [], {}, set(), 0, 0
    P = sorted(((m[3], m[4], m[1] + m[2], p) for p in chemins for m in [NOM.search(p)]), reverse=True)
    jours = sorted({p[0] for p in P}, reverse=True)
    with ThreadPoolExecutor(4) as ex:  # le service accepte quatre lectures à la fois
        for j in jours:
            D = [p for p in P if p[0] == j and p[2] not in pleins]
            J.append(f'{j[:4]}-{j[4:6]}-{j[6:]}')
            for p, f in [(p, ex.submit(lecture, p[3])) for p in D]:
                try:
                    m, v, x0, y0 = f.result()
                except Exception as e:  # un passage illisible n'arrête pas les autres
                    print(f'::warning::{p[2]} du {j} illisible ({type(e).__name__})')
                    rates += 1
                    continue
                lus += 1
                if p[2] not in G:
                    G[p[2]] = grille(int(p[2][:2]), x0, y0)
                if G[p[2]] is None:
                    pleins.add(p[2])
                    continue
                f, x, y = G[p[2]]
                n = m.shape[0]
                ix, iy = np.rint(x).astype('i4'), np.rint(y).astype('i4')
                ok = (ix >= 0) & (iy >= 0) & (ix < n - 1) & (iy < n - 1)
                ix, iy = np.clip(ix, 0, n - 1), np.clip(iy, 0, n - 1)
                neuf = ok & v[iy, ix] & (Q[f] == 0)
                x1, y1 = np.clip(x, 0, n - 1.001), np.clip(y, 0, n - 1.001)
                a, b = x1.astype('i4'), y1.astype('i4')
                u, w = x1 - a, y1 - b
                s = n_ = 0
                for dx, dy, k in ((0, 0, (1 - u) * (1 - w)), (1, 0, u * (1 - w)), (0, 1, (1 - u) * w), (1, 1, u * w)):
                    k = k * v[b + dy, a + dx]
                    s, n_ = s + k * m[b + dy, a + dx], n_ + k
                V[f][neuf] = (s / np.maximum(n_, 1e-6))[neuf]
                Q[f][neuf] = len(J)
                if (Q[f][ok] > 0).mean() > .998:
                    pleins.add(p[2])
    print(f'{lus} passages lus sur {len(P)}, {rates} illisibles')
    return V, Q, J


def stations(jour):
    """Hauteurs relevées ce jour-là, par station."""
    try:
        o = charger(f'jours/{jour}.json')
    except (OSError, ValueError):
        return {}
    R = {}
    for x in str(o.get('st') or '').split('\n'):
        c = x.split(';')
        if len(c) == 6:
            R[c[1], c[2], c[3]] = float(c[4])
    return R


def suite(debut, fin):
    """Relevés du jour de l'observation, puis hauteur la plus basse atteinte par chaque station jusqu'au jour affiché."""
    a, b = dt.date.fromisoformat(debut), dt.date.fromisoformat(fin)
    avant = stations(debut)
    bas = dict(avant)
    for i in range(1, (b - a).days + 1):
        for k, h in stations((a + dt.timedelta(i)).isoformat()).items():
            if k in bas:
                bas[k] = min(bas[k], h)
    return avant, bas


def evolution(avant, bas, apres, alt):
    """Depuis l'observation, d'après les stations proches et de même altitude : part de neige fraîche, part de fonte (0 à 1).
    Seuils réglés en décembre 2026 sur quatre images que l'assemblage n'avait pas vues : 8 à 35 cm de remontée.
    `alt` : altitudes en mètres de la grille 1024 × 640."""
    C = [(k, avant[k], bas[k], apres[k]) for k in avant if k in apres and not (float(k[2]) > 1800 and min(avant[k], apres[k]) == 0)]
    if len(C) < 30:
        return None
    P = np.array([(*px(float(k[1]), float(k[0])), float(k[2]), *a) for k, *a in C])
    niv = np.arange(250, 3600, 250)
    X, Y = (g.ravel()[:, None] for g in np.meshgrid((np.arange(64) + .5) * PXW / 64, (np.arange(40) + .5) * PXH / 40))
    d = ((X - P[:, 0]) ** 2 + (Y - P[:, 1]) ** 2) * .026549 ** 2 + 150
    F, M = np.zeros((len(niv), 40, 64)), np.zeros((len(niv), 40, 64))
    for i, z in enumerate(niv):
        w = np.exp(-((P[:, 2] - z) / 350) ** 2) / d ** 1.5 + 1e-12 / d
        F[i] = ((w * (P[:, 5] - P[:, 4])).sum(1) / w.sum(1)).reshape(40, 64)
        q = w * (P[:, 3] >= 3)
        M[i] = ((q * (P[:, 5] <= 1)).sum(1) / (q.sum(1) + 1e-15)).reshape(40, 64)
    k = np.clip(np.rint(alt / 250).astype(int) - 1, 0, len(niv) - 1)
    j, i = np.arange(640)[:, None] // 16, np.arange(1024)[None] // 16
    return lisse(8, 35, F[k, j, i]), lisse(.35, .8, M[k, j, i])


def lisse(a, b, v):
    v = np.clip((v - a) / (b - a), 0, 1)
    return v * v * (3 - 2 * v)


def moitie(a):
    return (a[::2, ::2] + a[1::2, ::2] + a[::2, 1::2] + a[1::2, 1::2]) / 4


def boucher(V, vu):
    """Remplit les points jamais vus avec les voisins, pour que l'image se lise sans bord ni halo."""
    if min(V.shape) <= 5 or V.shape[0] % 2 or V.shape[1] % 2:
        return np.where(vu > 0, V, (V * vu).sum() / max(vu.sum(), 1e-6))
    n = moitie(vu)
    g = boucher(moitie(V * vu) / np.maximum(n, 1e-6), (n > 0).astype('f4'))
    return np.where(vu > 0, V, np.repeat(np.repeat(g, 2, 0), 2, 1)).astype('f4')


def confiance(V, Q, J, ref):
    """Poids de l'observation (0 à 1) : baisse avec l'âge, tombe si la neige est tombée ou a fondu depuis. Grille 2048 × 1280."""
    alt = np.asarray(Image.open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'altitudes.png'))).astype('f4') * 20
    apres, C = stations(ref), np.zeros((H, L), 'f4')
    for n, j in enumerate(J, 1):
        if not (Q == n).any():
            continue
        age = (dt.date.fromisoformat(ref) - dt.date.fromisoformat(j)).days
        p, e = 1 - .2 * float(lisse(4, JOURS, age)), evolution(*suite(j, ref), apres, alt) if age > 0 else None
        if e is None:
            w = np.full((H, L), p, 'f4')
        else:
            f, m = (np.repeat(np.repeat(x, 8, 0), 8, 1) for x in e)
            w = p * np.where(V < 50, 1 - f, 1 - m)
            print(f'  vu le {j} : neige fraîche depuis sur {(f[Q == n] > .5).mean():.0%} des points, fonte sur {(m[Q == n] > .5).mean():.0%}')
        C = np.where(Q == n, w, C)
    return moitie(moitie(C)), alt


def exporter(V, Q, J, ref, dossier):
    os.makedirs(dossier, exist_ok=True)
    C, alt = confiance(V, Q, J, ref)
    I = Image.fromarray(np.clip(boucher(V, (Q > 0).astype('f4')) * 2.55, 0, 255).round().astype('u1'))
    I.save(os.path.join(dossier, 'neige-vue.jpg'), quality=72, optimize=True)
    I.resize((2048, 1280), Image.BOX).save(os.path.join(dossier, 'neige-vue-m.jpg'), quality=80, optimize=True)
    q = Q[1::4, 1::4]
    Image.fromarray(np.dstack([(C * 255).round().astype('u1'), q, np.zeros_like(q)])).save(os.path.join(dossier, 'neige-vue-age.png'), optimize=True)
    m = np.repeat(np.repeat(alt > 1000, 8, 0), 8, 1)
    vu = float((Q[m] > 0).mean())
    ages = [(dt.date.fromisoformat(ref) - dt.date.fromisoformat(j)).days for j in J]
    n = np.bincount(Q[m], minlength=len(J) + 1)[1:]
    moyen = float((n * ages).sum() / max(n.sum(), 1))
    with open(os.path.join(dossier, 'neige-vue.json'), 'w') as f:
        json.dump({'v': 1, 'd': ref, 'maj': dt.datetime.now(dt.timezone.utc).isoformat()[:16] + 'Z', 'jours': J, 'vu': round(vu, 3), 'age': round(moyen, 1)}, f, separators=(',', ':'))
    print(f'montagne vue à {vu:.0%}, âge moyen {moyen:.1f} jours ;', {n: round(os.path.getsize(os.path.join(dossier, n)) / 1e6, 2) for n in sorted(os.listdir(dossier)) if n.startswith('neige-vue')}, 'Mo')
    return vu


def principal(dossier):
    ref = charger('jours.json')[-1]  # la dernière fiche de neige : même date pour les stations et l'image
    C = catalogue(ALPES, JOURS)
    if len(C) < 20:
        sys.exit(f'{len(C)} passages seulement : image non produite')
    if exporter(*assembler(C), ref, dossier) < .3:
        sys.exit('trop peu de montagne vue : image non publiée')


if __name__ == '__main__':
    principal(sys.argv[1] if len(sys.argv) > 1 else os.path.join(RACINE, 'data'))
