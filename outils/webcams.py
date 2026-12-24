"""Webcams autour de chaque grand domaine. La clé Windy reste dans les secrets du dépôt : seules des adresses publiques sont écrites."""
import os, re, sys
from commun import GX, GY, charger, ecrire, lire_json, option, texte
import math


def ll(x, y):
    k = 4096 * 256
    return (x + GX * 2048) / k * 360 - 180, math.degrees(math.atan(math.sinh(math.pi * (1 - 2 * (y + GY * 2048) / k))))


def nom(titre):
    """« Commune › Sud-est: Sommet » devient « Sommet » ; coupe entre deux mots."""
    titre = str(titre or '')
    a, _, b = titre.partition('›' if '›' in titre else ': ')
    b = re.sub(r'^\s*(?:North|South|East|West)(?:-(?:north|south|east|west))*\s*(?::|$)', '', b, flags=re.I)
    if re.match(r'\s*r[ée]gion\b', b, flags=re.I):
        b = ''
    t = (texte(b, 200) or texte(a, 200) or 'Webcam').strip(' -,./')
    if len(t) > 40:
        t = t[:40].rsplit(' ', 1)[0].rstrip(' -,./(') + '…'
    return t


def principal():
    cle = os.environ.get('WINDY_KEY', '')
    if not cle:
        sys.exit('secret WINDY_KEY absent')
    W = {}
    for d in charger('domaines.json'):
        if not d['g']:
            continue
        lo, la = ll(d['x'], d['y'])
        r = min(20, max(4, round(max(d['bb'][2] - d['bb'][0], d['bb'][3] - d['bb'][1]) * .0133 + 2)))
        o = lire_json(f'https://api.windy.com/webcams/api/v3/webcams?nearby={la:.4f},{lo:.4f},{r}&limit=20&include=player,location', entetes={'x-windy-api-key': cle}, maxi=2_000_000) or {}
        L, vus = [], {}
        for w in o.get('webcams', []):
            u = (w.get('player') or {}).get('day')
            if w.get('status') == 'active' and isinstance(u, str) and re.fullmatch(r'https://webcams\.windy\.com/[\w/.?=&-]+', u):
                t = nom(w.get('title'))
                vus[t] = vus.get(t, 0) + 1
                L.append([t if vus[t] == 1 else f'{t} {vus[t]}', u])
        if L:
            W[d['id']] = L[:6]
    if len(W) < 20:
        sys.exit('trop peu de webcams reçues, rien n’est modifié')
    ecrire('webcams.json', W)
    option('webcams')
    print(len(W), 'domaines avec webcam')


if __name__ == '__main__':
    principal()
