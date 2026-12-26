"""Collecte du jour : neige mesurée, bulletins et ouverture des stations françaises, risque d'avalanche, versants.

Usage : collecte.py            relève aujourd'hui
        collecte.py --utile      répond « oui » si un relevé est utile : rien aujourd'hui, ou plus de 2 h 30 depuis le dernier
        collecte.py --depuis 2026-12-01   complète les jours passés avec les archives (stations et risque)
"""
import datetime as dt, re, statistics, sys, xml.etree.ElementTree as ET
from zoneinfo import ZoneInfo
from commun import charger, ecrire, lire, lire_json, nombre, texte

AR = 'https://static.avalanche.report'
PARIS = ZoneInfo('Europe/Paris')


def stations_linea(g, quand):
    """Réseaux d'Autriche, Bavière, Slovénie, Italie du Nord-Est et Suisse réunis par avalanche.report ; HS en mètres."""
    L = []
    for f in (g or {}).get('features', [])[:8000]:
        p, c = f.get('properties') or {}, (f.get('geometry') or {}).get('coordinates') or []
        if len(c) < 2:
            continue
        lo, la = nombre(c[0], 5, 16), nombre(c[1], 43.4, 48.1)
        z = nombre(c[2] if len(c) > 2 else p.get('altitude'), 200, 4300) or nombre(p.get('altitude'), 200, 4300)
        h = nombre(p.get('HS'), -.05, 7)
        if None in (lo, la, z, h):
            continue
        try:
            t = dt.datetime.fromisoformat(str(p.get('date')).replace('Z', '+00:00'))
            t = t if t.tzinfo else t.replace(tzinfo=dt.timezone.utc)
            if abs((quand - t).total_seconds()) > 36 * 3600:
                continue
        except ValueError:
            continue
        L.append((texte(p.get('name')), la, lo, round(z), max(0, round(h * 100)), texte(p.get('operator'), 28) or 'réseau régional'))
    return L


def stations_slf(mesures, fiches, quand):
    """Observateurs suisses, relevé quotidien ; HS en cm."""
    F, L, un = {}, [], lambda s, *k: next((s[x] for x in k if s.get(x) is not None), None)
    for s in fiches or []:
        F[un(s, 'code', 'station_code')] = s
    for m in mesures or []:
        s, h = F.get(m.get('station_code')), nombre(m.get('HS'), 0, 700)
        if not s or h is None:
            continue
        try:
            t = dt.datetime.fromisoformat(str(m.get('measure_date')).replace('Z', '+00:00'))
            t = t if t.tzinfo else t.replace(tzinfo=dt.timezone.utc)
        except ValueError:
            continue
        la, lo, z = nombre(un(s, 'lat', 'latitude'), 43.4, 48.1), nombre(un(s, 'lon', 'lng', 'longitude'), 5, 16), nombre(un(s, 'elevation', 'altitude', 'elev'), 200, 4300)
        if None in (la, lo, z) or abs((quand - t).total_seconds()) > 36 * 3600:
            continue
        L.append((texte(un(s, 'label', 'name', 'station_name') or m['station_code']), la, lo, round(z), round(h), 'SLF'))
    return L


def tri(L):
    """Écarte les doublons et les capteurs manifestement faux (comparaison par tranche d'altitude)."""
    vus, R = set(), []
    for s in L:
        k = (round(s[1], 3), round(s[2], 3))
        if s[0] and k not in vus:
            vus.add(k)
            R.append(s)
    T = {}
    for s in R:
        T.setdefault(s[3] // 400, []).append(s[4])
    med = {k: statistics.median(v) for k, v in T.items()}
    return [s for s in R if s[4] <= 4 * med[s[3] // 400] + 100]


def fiches(o):
    """Liste des stations dans la réponse SkiRadar, quel que soit le nom de l'enveloppe."""
    if isinstance(o, list):
        return o if o and isinstance(o[0], dict) and 'geo' in o[0] else next((r for r in map(fiches, o) if r), [])
    if isinstance(o, dict):
        return next((r for r in map(fiches, o.values()) if r), [])
    return []


def ligne_ski(s):
    g, n = s.get('geo') or {}, s.get('neige') or {}
    la, lo = nombre(g.get('lat'), 43.4, 46.6), nombre(g.get('lng'), 5.2, 7.8)
    i = str(s.get('id') or '')
    if la is None or lo is None or not re.fullmatch(r'[a-z0-9-]{2,70}', i):
        return None
    v = [nombre(n.get(k), 0, m) for k, m in (('pistesOuvertes', 400), ('pistesTotal', 400), ('remonteesOuvertes', 250), ('remonteesTotal', 250), ('basCm', 700), ('hautCm', 700))]
    if all(x is None for x in v):
        return None
    t = re.match(r'\d{4}-\d\d-\d\dT\d\d:\d\d', str(n.get('releveLe') or ''))
    return ';'.join([i, f'{la:.3f}', f'{lo:.3f}'] + ['' if x is None else str(round(x)) for x in v] + [t.group(0) if t else ''])


def ligne_bra(n, b):
    """Bulletin Météo-France d'un massif : risque et hauteurs de neige au nord et au sud."""
    if not b or b'<!ENTITY' in b or b'<!DOCTYPE' in b:
        return None
    i = b.find(b'<BULLETINS_NEIGE_AVALANCHE')
    r = ET.fromstring(b[i:] if i > 0 else b)
    r = r if r.tag == 'BULLETINS_NEIGE_AVALANCHE' else r.find('.//BULLETINS_NEIGE_AVALANCHE')
    e = r.find('ENNEIGEMENT') if r is not None else None
    if e is None:
        return None
    N = []
    for q in e.iter('NIVEAU'):
        z, a, s = nombre(q.get('ALTI'), 500, 4500), nombre(q.get('N'), 0, 900), nombre(q.get('S'), 0, 900)
        if None not in (z, a, s):
            N.append(f'{z:.0f}:{a:.0f}/{s:.0f}')
    x = r.find('.//CARTOUCHERISQUE/RISQUE')
    v = nombre(x.get('RISQUEMAXI') if x is not None else None, 1, 5)
    lim = '/'.join(str(round(nombre(e.get(k), 0, 4000) or 0)) for k in ('LimiteNord', 'LimiteSud'))
    d = re.match(r'\d{4}-\d\d-\d\dT\d\d:\d\d', r.get('DATEBULLETIN') or '')
    return f"{n}|{d.group(0) if d else ''}|{lim}|{'' if v is None else round(v)}|{','.join(N)}" if N else None


def risques(o, codes):
    """Niveaux des régions affichées par la carte (et de leurs subdivisions)."""
    R = []
    for k, v in ((o or {}).get('maxDangerRatings') or {}).items():
        n = nombre(v, 1, 5)
        if n and re.fullmatch(r'(FR|CH|AT|IT|DE|SI)(-[A-Z0-9]{1,4}){1,5}', k) and any(k == c or k.startswith(c + '-') or c.startswith(k + '-') for c in codes):
            R.append(f'{k}:{round(n)}')
    return sorted(R)


def essai(nom, f, vide):
    try:
        r = f()
        print(f'  {nom} : {len(r)}')
        return r
    except Exception as e:  # une source en panne ne bloque pas les autres
        print(f'::warning::{nom} indisponible ({type(e).__name__})')
        return vide


def pages_ski():
    R, p = [], 1
    while p <= 25:
        L = fiches(lire_json(f'https://api.skiradar.fr/api/v1/geo-feed?niche=montagne&limit=50&page={p}'))
        if not L:
            break
        R += [x for x in map(ligne_ski, L) if x]
        p += 1
    return sorted(set(R))


def garder(nom, neuf, avant, cle, panne=False):
    """Plusieurs passages par jour : si une source est muette, ou a perdu plus d'un cinquième de ses lignes,
    celles du passage précédent complètent les nouvelles. Une ligne reçue remplace toujours l'ancienne."""
    if not avant or (not panne and len(neuf) >= .8 * len(avant)):
        return neuf
    vus = {cle(x) for x in neuf}
    reste = [x for x in avant if cle(x) not in vus]
    if reste:
        print(f'::warning::{nom} : {len(neuf)} lignes reçues, {len(reste)} gardées du passage précédent')
    return neuf + reste


def precedent(d):
    """Lignes déjà enregistrées pour ce jour, ou rien au premier passage."""
    try:
        o = charger(f'jours/{d}.json')
    except (OSError, ValueError):
        o = {}
    lire = lambda k, sep: [x for x in str(o.get(k) or '').split(sep) if x]
    return {'st': lire('st', '\n'), 'res': lire('res', '\n'), 'ris': lire('ris', ' '), 'bra': lire('bra', '\n')}


def jour(d, archive=False):
    codes = list(charger('regions.json'))
    midi = dt.datetime.combine(d, dt.time(12), PARIS)
    quand = midi if archive else dt.datetime.now(dt.timezone.utc)
    print(d.isoformat())

    def linea():
        if not archive:
            return stations_linea(lire_json(AR + '/eaws_weather_stations/linea.geojson'), quand)
        for h in ('11-00', '12-00', '10-00', '09-00', '06-00'):
            L = stations_linea(lire_json(f'{AR}/eaws_weather_stations/{d}/{d}_{h}_linea.geojson'), quand)
            if L:
                return L
        return []
    S = essai('stations automatiques', linea, [])
    panne = not S
    if not archive:
        suisses = essai('observateurs suisses', lambda: stations_slf(lire_json('https://measurement-api.slf.ch/public/api/study-plot/measurements'), lire_json('https://measurement-api.slf.ch/public/api/study-plot/stations'), quand), [])
        panne = panne or not suisses
        S = suisses + S
    S = [f'{n};{la:.3f};{lo:.3f};{z};{h};{r}' for n, la, lo, z, h, r in tri(S)]
    ris = essai('régions avalanche', lambda: risques(lire_json(f'{AR}/eaws_bulletins/{d}/{d}.ratings.json'), codes), [])
    ski = [] if archive else essai('stations de ski', pages_ski, [])
    bra = [] if archive else essai('massifs français', lambda: [x for x in (ligne_bra(n, lire(f'https://api.meteofrance.com/files/mountain/bulletins/BRA{n:02d}.xml', maxi=900_000)) for n in range(1, 24)) if x], [])
    if not archive:
        av = precedent(d)
        if av['st'] and not (S or ris or ski or bra):
            print('::warning::aucune source ne répond : la fiche du jour reste inchangée')
            return True
        S = garder('stations de mesure', S, av['st'], lambda x: tuple(x.split(';')[:3]), panne)
        ris = garder('risque avalanche', ris, av['ris'], lambda x: x.split(':')[0])
        ski = garder('stations de ski', ski, av['res'], lambda x: x.split(';')[0])
        bra = garder('massifs français', bra, av['bra'], lambda x: x.split('|')[0])
    if len(S) < 60:
        print(f'::warning::{d} : {len(S)} stations seulement, jour non enregistré')
        return False
    ecrire(f'jours/{d}.json', {'v': 3, 'd': d.isoformat(), 'maj': dt.datetime.now(dt.timezone.utc).isoformat()[:16] + 'Z',
                               'st': '\n'.join(S), 'res': '\n'.join(ski), 'ris': ' '.join(ris), 'bra': '\n'.join(bra)})
    ecrire('jours.json', sorted(set(charger('jours.json')) | {d.isoformat()}))
    return True



def utile(fiche, quand, attente=150):
    """Les passages sont programmés chaque heure, car GitHub en saute ; un relevé récent rend le suivant inutile."""
    try:
        maj = dt.datetime.fromisoformat(str(fiche['maj']).replace('Z', '+00:00'))
    except (KeyError, TypeError, ValueError):
        return True
    return not 0 <= (quand - maj).total_seconds() < attente * 60


def fiche_du_jour(d):
    try:
        return charger(f'jours/{d}.json')
    except (OSError, ValueError):
        return None


if __name__ == '__main__':
    auj = dt.datetime.now(PARIS).date()
    if sys.argv[1:] == ['--utile']:
        print('oui' if utile(fiche_du_jour(auj), dt.datetime.now(dt.timezone.utc)) else 'non')
        sys.exit()
    if len(sys.argv) == 3 and sys.argv[1] == '--depuis':
        a, deja = dt.date.fromisoformat(sys.argv[2]), set(charger('jours.json'))
        for i in range(min(220, (auj - a).days)):
            j = a + dt.timedelta(i)
            if j.isoformat() not in deja:
                jour(j, True)
    elif not jour(auj):
        sys.exit(1)
