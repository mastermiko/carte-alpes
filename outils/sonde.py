import json, math, re, urllib.request, rasterio
U = 'https://dataforgood-fb-data.s3.amazonaws.com/'
def lst(p, n=40, d='/'):
    x = urllib.request.urlopen(f'{U}?list-type=2&prefix={p}&delimiter={d}&max-keys={n}', timeout=60).read().decode()
    print(p, re.findall(r'<Prefix>([^<]+)</Prefix>', x)[:20]); print(re.findall(r'<Key>([^<]+)</Key>.*?<Size>(\d+)</Size>', x)[:15])
for p in ('forests/v1/alsgedi_global_v6_float/', 'forests/v1/alsgedi_global_v6_float/chm/120', 'forests/v2/global/dinov3_global_chm_v2_ml3/', 'forests/v2/global/dinov3_global_chm_v2_ml3/120', 'forests/v2/global/dinov3_global_chm_v2_ml3/chm/120'):
    try: lst(p, 20)
    except Exception as e: print(p, e)
def quad(lo, la, z):
    n = 2 ** z; x = int((lo + 180) / 360 * n); y = int((1 - math.asinh(math.tan(math.radians(la))) / math.pi) / 2 * n)
    return ''.join(str((x >> i & 1) + 2 * (y >> i & 1)) for i in range(z - 1, -1, -1))
q = quad(6.70, 45.51, 9); print('La Plagne', q)
with rasterio.Env(GDAL_DISABLE_READDIR_ON_OPEN='EMPTY_DIR', AWS_NO_SIGN_REQUEST='YES'):
    for u in (U + f'forests/v1/alsgedi_global_v6_float/chm/{q}.tif', U + f'forests/v2/global/dinov3_global_chm_v2_ml3/chm/{q}.tif', 'https://esa-worldcover.s3.eu-central-1.amazonaws.com/v200/2021/map/ESA_WorldCover_10m_2021_v200_N45E006_Map.tif'):
        try:
            with rasterio.open('/vsicurl/' + u) as d: print(u.rsplit('/', 1)[1], dict(d.profile), d.overviews(1), d.nodata, d.tags())
        except Exception as e: print(u, type(e).__name__, e)
for u in ('https://overpass-api.de/api/status', 'https://download.geofabrik.de/europe/alps-latest.osm.pbf'):
    try:
        r = urllib.request.urlopen(urllib.request.Request(u, method='HEAD' if 'pbf' in u else 'GET', headers={'User-Agent': 'carte-alpes'}), timeout=60); print(u, r.status, r.headers.get('Content-Length'), r.headers.get('Last-Modified'), '' if 'pbf' in u else r.read()[:300])
    except Exception as e: print(u, e)
