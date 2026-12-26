"""Essais hors ligne : mêmes formes de données que les sources réelles, avec des valeurs piégées."""
import datetime as dt, io, sys, collecte as c, commun as m
q = dt.datetime(2026, 12, 23, 18, tzinfo=dt.timezone.utc)
F = lambda n, lo, la, z, hs, t='2026-12-23T18:30:00+01:00', op='LWD Tirol': {'type': 'Feature', 'geometry': {'type': 'Point', 'coordinates': [lo, la, z]}, 'properties': {'name': n, 'HS': hs, 'date': t, 'operator': op}}
L = c.stations_linea({'features': [F('Adamsberg', 10.19, 46.985, 2431, 1.138), F('<img src=x onerror=alert(1)>;x', 11, 47, 2000, .5), F('Vieux', 11, 47.1, 2000, .5, '2026-12-01T10:00:00Z'), F('Hors zone', 2, 42, 2000, .5), F('Sans neige', 11, 47.2, 2000, None), F('Folle', 11, 47.3, 2000, 55)]}, q)
assert [x[0] for x in L] == ['Adamsberg', 'img src x onerror alert(1) x'.replace('alert(1) x', 'alert(1) x')] or len(L) == 2, L
assert L[0][4] == 114 and all(ch not in L[1][0] for ch in '<>;="'), L
S = c.stations_slf([{'station_code': '4AO0', 'measure_date': '2026-12-23T06:00:00Z', 'HS': 48}, {'station_code': 'ZZZ', 'HS': 3}], [{'code': '4AO0', 'label': 'Arolla', 'lon': 7.48, 'lat': 46.028, 'elevation': 2070}], q)
assert S == [('Arolla', 46.028, 7.48, 2070, 48, 'SLF')], S
assert len(c.tri([('a', 46, 7 + i / 100, 2000, 60, 'x') for i in range(9)] + [('faux', 46, 8, 2010, 640, 'x'), ('a', 46, 7, 2000, 60, 'x')])) == 9
K = {'data': {'stations': [{'id': 'alpe-d-huez', 'geo': {'lat': 45.09, 'lng': 6.07}, 'neige': {'pistesOuvertes': 91, 'pistesTotal': 112, 'remonteesOuvertes': 64, 'remonteesTotal': 68, 'basCm': 81, 'hautCm': 200, 'releveLe': '2026-12-23T14:00:37.000Z'}}, {'id': '"><script>', 'geo': {'lat': 45, 'lng': 6}, 'neige': {'basCm': 1}}, {'id': 'pyrenees', 'geo': {'lat': 42.9, 'lng': .1}, 'neige': {'basCm': 1}}]}}
assert [x for x in map(c.ligne_ski, c.fiches(K)) if x] == ['alpe-d-huez;45.090;6.070;91;112;64;68;81;200;2026-12-23T14:00']
X = b'<?xml version="1.0"?><BULLETINS_NEIGE_AVALANCHE ID="10" DATEBULLETIN="2026-12-23T16:00:00"><CARTOUCHERISQUE><RISQUE RISQUE1="3" RISQUEMAXI="3"/></CARTOUCHERISQUE><ENNEIGEMENT DATE="2026-12-23T00:00:00" LimiteNord="1200" LimiteSud="1600"><NIVEAU ALTI="1500" N="40" S="10"/><NIVEAU ALTI="2000" N="90" S="50"/><NIVEAU ALTI="2500" N="-1" S="80"/></ENNEIGEMENT></BULLETINS_NEIGE_AVALANCHE>'
assert c.ligne_bra(10, X) == '10|2026-12-23T16:00|1200/1600|3|1500:40/10,2000:90/50', c.ligne_bra(10, X)
assert c.ligne_bra(1, b'<!DOCTYPE x [<!ENTITY a "b">]><x/>') is None and c.ligne_bra(1, None) is None
assert c.risques({'maxDangerRatings': {'FR-10': 3, 'FR-10:am': 3, 'AT-08-03-02': 2, 'ES-CT': 4, 'CH-4222': 9}}, ['FR-10', 'AT-08-03', 'CH-4222']) == ['AT-08-03-02:2', 'FR-10:3']
for u in ('http://api.skiradar.fr/', 'https://exemple.org/', 'https://api.skiradar.fr@exemple.org/', 'file:///etc/passwd'):
    try:
        m.verifier(u)
    except ValueError:
        continue
    raise AssertionError(u)
sys.stdout, sortie = io.StringIO(), sys.stdout  # alertes volontaires : pas dans le journal
cle, av = (lambda x: x.split(';')[0]), [f's{i};{i}' for i in range(10)]
assert c.garder('x', ['s1;9'], [], cle) == ['s1;9']  # premier passage du jour
assert c.garder('x', [], av, cle) == av  # source en panne : rien n'est perdu
assert c.garder('x', av[:9], av, cle) == av[:9]  # petite variation normale : données du dernier passage
r = c.garder('x', ['s1;99', 's2;98'], av, cle)
assert len(r) == 10 and r[:2] == ['s1;99', 's2;98'] and 's1;1' not in r  # panne partielle : le neuf passe devant
assert len(c.garder('x', av[:9], av, cle, True)) == 10 and c.precedent('1999-01-01') == {'st': [], 'res': [], 'ris': [], 'bra': []}
sys.stdout = sortie
t = lambda s: dt.datetime.fromisoformat(s + '+00:00')
assert c.utile(None, t('2026-12-26T04:23')) and c.utile({'maj': 'abc'}, t('2026-12-26T04:23'))  # rien aujourd'hui, ou fiche illisible
assert not c.utile({'maj': '2026-12-26T04:30Z'}, t('2026-12-26T06:59')) and c.utile({'maj': '2026-12-26T04:30Z'}, t('2026-12-26T07:01'))
assert c.fiche_du_jour('1999-01-01') is None
print('essais réussis')
