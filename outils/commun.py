"""Fonctions communes : téléchargement limité à une liste d'hôtes, projection, écriture des PNG de données."""
import gzip, json, math, os, re, struct, time, unicodedata, urllib.error, urllib.request, zlib
from urllib.parse import urlsplit

HOTES = {'static.avalanche.report', 'measurement-api.slf.ch', 'api.skiradar.fr', 'api.meteofrance.com',
         'tiles.mapterhorn.com', 'overpass-api.de', 'api.windy.com',
         'catalogue.dataspace.copernicus.eu', 'eodata.dataspace.copernicus.eu'}
RACINE = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'site')
GX, GY, PXW, PXH = 263, 178, 32768, 20480  # origine (tuile de niveau 9) et taille de la carte en pixels de niveau 12


class SansRenvoi(urllib.request.HTTPRedirectHandler):
    """Un renvoi n'est suivi que vers un hôte de la liste."""
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        verifier(newurl)
        return super().redirect_request(req, fp, code, msg, headers, newurl)


def verifier(url):
    u = urlsplit(url)
    if u.scheme != 'https' or u.hostname not in HOTES or u.port not in (None, 443):
        raise ValueError('adresse refusée : ' + str(u.hostname))


OUVRE = urllib.request.build_opener(SansRenvoi)


def lire(url, maxi=12_000_000, entetes=None, donnees=None, essais=3, attente=30):
    """Télécharge au plus `maxi` octets ; renvoie None si la page n'existe pas."""
    verifier(url)
    for n in range(essais):
        try:
            r = urllib.request.Request(url, data=donnees, headers={'User-Agent': 'carte-alpes (site statique non commercial)', 'Accept-Encoding': 'gzip', **(entetes or {})})
            with OUVRE.open(r, timeout=attente) as f:
                b = f.read(maxi + 1)
                if len(b) > maxi:
                    raise ValueError('réponse trop grande')
                if f.headers.get('Content-Encoding') == 'gzip':
                    d = zlib.decompressobj(31)
                    b = d.decompress(b, maxi * 4)
                    if d.unconsumed_tail:
                        raise ValueError('réponse trop grande')
                return b
        except urllib.error.HTTPError as e:
            if e.code in (400, 401, 403, 404, 410):
                return None
            err = e
        except (urllib.error.URLError, TimeoutError, ConnectionError, zlib.error) as e:
            err = e
        time.sleep(2 * (n + 1))
    raise RuntimeError(f'{urlsplit(url).hostname} : {type(err).__name__}')


def lire_json(url, **k):
    b = lire(url, **k)
    return None if b is None else json.loads(b)


def nombre(v, mini=-1e9, maxi=1e9):
    if isinstance(v, dict):
        v = v.get('value')
    if isinstance(v, bool) or not isinstance(v, (int, float, str)):
        return None
    try:
        v = float(v)
    except ValueError:
        return None
    return v if math.isfinite(v) and mini <= v <= maxi else None


def texte(s, n=48):
    """Texte court sans séparateur ni balise : lettres, chiffres et ponctuation simple."""
    s = unicodedata.normalize('NFC', str(s or ''))
    s = re.sub(r"[^\w\s\-(),.'’/]", ' ', s, flags=re.U)
    return re.sub(r'\s+', ' ', s).strip()[:n].strip()


def px(lon, lat):
    k = 4096 * 256
    return (lon + 180) / 360 * k - GX * 2048, (1 - math.asinh(math.tan(math.radians(lat))) / math.pi) / 2 * k - GY * 2048


def png(b, W=4096):
    """Range des octets quelconques dans un PNG valide, sans compression."""
    n = -(-len(b) // W)
    b = b.ljust(n * W, b'\0')
    raw = b''.join(b'\0' + b[i * W:i * W + W] for i in range(n))
    z = bytearray(b'\x78\x01')
    for i in range(0, len(raw), 65535):
        c = raw[i:i + 65535]
        z += struct.pack('<BHH', i + 65535 >= len(raw), len(c), len(c) ^ 0xffff) + c
    z += struct.pack('>I', zlib.adler32(raw))
    m = lambda t, d: struct.pack('>I', len(d)) + t + d + struct.pack('>I', zlib.crc32(t + d))
    return b'\x89PNG\r\n\x1a\n' + m(b'IHDR', struct.pack('>IIBBBBB', W, n, 8, 0, 0, 0, 0)) + m(b'IDAT', bytes(z)) + m(b'IEND', b'')


def charger(nom):
    with open(os.path.join(RACINE, 'data', nom), encoding='utf-8') as f:
        return json.load(f)


def ecrire(nom, o, lignes=False):
    p = os.path.join(RACINE, 'data', nom)
    os.makedirs(os.path.dirname(p), exist_ok=True)
    s = '[\n' + ',\n'.join(json.dumps(x, ensure_ascii=False, separators=(',', ':')) for x in o) + '\n]' if lignes else json.dumps(o, ensure_ascii=False, separators=(',', ':'))
    with open(p + '.tmp', 'w', encoding='utf-8') as f:
        f.write(s)
    os.replace(p + '.tmp', p)


def option(nom, v=True):
    o = charger('options.json')
    o[nom] = v
    ecrire('options.json', o)
