"""Neige vue par satellite (Copernicus, Fractional Snow Cover, 20 m). Pour l'instant : essai d'accès, rien n'est écrit dans le site."""
import datetime as dt, hashlib, hmac, io, os, re, sys, urllib.error, urllib.request
from collections import Counter
from urllib.parse import quote
from commun import OUVRE, lire_json, verifier

JEU = 'clms_wsi_fractional-snow-cover_europe_utm_20m_daily_v2'
S3, REGION, SEAU = 'eodata.dataspace.copernicus.eu', 'default', 'eodata'
ALPES = 'POLYGON((5.4 43.6,15.2 43.6,15.2 48.0,5.4 48.0,5.4 43.6))'
ESSAI = 'POINT(6.58 45.33)'  # Les 3 Vallées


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
        sys.exit(f'accès S3 refusé : {e.code} {c[1].decode() if c else ""}')
    if len(b) > maxi:
        sys.exit('réponse trop grande')
    return b


def catalogue(zone, jours, n):
    """Produits les plus récents qui touchent la zone. Le catalogue est public."""
    d = (dt.datetime.now(dt.timezone.utc) - dt.timedelta(jours)).strftime('%Y-%m-%dT00:00:00.000Z')
    f = (f"Collection/Name eq 'CLMS' and Attributes/OData.CSC.StringAttribute/any(att:att/Name eq 'datasetIdentifier' and att/OData.CSC.StringAttribute/Value eq '{JEU}')"
         f" and OData.CSC.Intersects(area=geography'SRID=4326;{zone}') and ContentDate/Start gt {d}")
    o = lire_json(f"https://catalogue.dataspace.copernicus.eu/odata/v1/Products?$filter={quote(f)}&$orderby={quote('ContentDate/Start desc')}&$top={n}&$count=true", attente=120)
    if o is None:
        sys.exit('catalogue : requête refusée')
    return o.get('@odata.count'), [p for p in o.get('value', []) if isinstance(p.get('S3Path'), str) and p['S3Path'].startswith('/eodata/CLMS/')]


def essai():
    total, L = catalogue(ALPES, 7, 200)
    par = Counter(p['ContentDate']['Start'][:10] for p in L)
    print(f'Alpes, 7 derniers jours : {total} images ; par jour : {dict(sorted(par.items()))}')
    _, L = catalogue(ESSAI, 20, 12)
    if not L:
        sys.exit('aucune image au-dessus du point d’essai')
    for p in L:
        print(' ', p['ContentDate']['Start'][:16], 'publié', str(p.get('PublicationDate'))[:16], p['Name'], round((p.get('ContentLength') or 0) / 1e6, 1), 'Mo')
    from PIL import Image
    Image.MAX_IMAGE_PIXELS = 40_000_000
    for p in L[:4]:
        x = s3('/' + SEAU, {'list-type': 2, 'prefix': p['S3Path'][len('/eodata/'):], 'max-keys': 50}).decode()
        O = list(zip(re.findall(r'<Key>([^<]+)</Key>', x), map(int, re.findall(r'<Size>(\d+)</Size>', x))))
        print(p['ContentDate']['Start'][:10], ':', len(O), 'fichiers :', [(k.rsplit('/', 1)[-1], t) for k, t in O][:8])
        for k, t in O:
            if not k.lower().endswith(('.tif', '.tiff')) or t > 60_000_000:
                continue
            im = Image.open(io.BytesIO(s3(f'/{SEAU}/{k}')))
            taille, mode = im.size, im.mode
            if mode not in ('L', 'P'):
                print('   ', k.rsplit('/', 1)[-1], taille, mode)
                continue
            h = im.histogram()[:256]
            n = sum(h)
            print('   ', k.rsplit('/', 1)[-1], taille, mode, f'neige {sum(h[1:101]) / n:.0%}, sans neige {h[0] / n:.0%}, autres {({v: f"{h[v] / n:.0%}" for v in range(101, 256) if h[v] / n > .005})}')
    print('accès aux images : réussi')


if __name__ == '__main__':
    essai()
