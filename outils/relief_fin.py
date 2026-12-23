"""Relief à environ 6,6 m autour des domaines pilotes, depuis les tuiles ouvertes Mapterhorn.

Les dix domaines retenus sont les plus fréquentés des Alpes (moyenne sur cinq hivers, rapport Vanat 2026).
La Plagne et Les Arcs forment Paradiski ; Val Gardena et Alpe di Siusi sont comptés ensemble dans le classement.
"""
import io, json, math, os, shutil, subprocess, sys, tempfile
from concurrent.futures import ThreadPoolExecutor
import numpy as np
from PIL import Image
from commun import GX, GY, RACINE, charger, ecrire, lire, png

PILOTES = ['Madonna di Campiglio', 'Paradiski', 'Val Gardena', 'Alpe di Siusi', 'Skicircus Saalbach Hinterglemm',
           'Ski Arlberg', 'Les 3 Vallées', 'SkiWelt Wilder Kaiser – Brixental', 'Snow Space Salzburg', 'Ischgl – Samnaun']
Image.MAX_IMAGE_PIXELS = 4_000_000


def tuile(z, x, y):
    """Tuile de 512 px : altitudes en mètres."""
    b = lire(f'https://tiles.mapterhorn.com/{z}/{x}/{y}.webp', maxi=3_000_000)
    if b is None:
        return None
    a = np.asarray(Image.open(io.BytesIO(b)).convert('RGB'), 'f4')
    if a.shape != (512, 512, 3):
        raise ValueError('tuile inattendue')
    h = a[..., 0] * 256 + a[..., 1] + a[..., 2] / 256 - 32768
    return h if -100 < h.min() and h.max() < 4900 else None


def dedans(R, x, y):
    c = False
    for r in R:
        for (a, b), (d, e) in zip(r, r[-1:] + r[:-1]):
            if (b > y) != (e > y) and x < (d - a) * (y - b) / (e - b) + a:
                c = not c
    return c


def choisir(contours):
    """Dalles de niveau 14 (64 px de niveau 12) qui touchent un domaine, avec une marge de 400 m."""
    S = set()
    for R in contours:
        X, Y = [p[0] for r in R for p in r], [p[1] for r in R for p in r]
        for y in range(int(min(Y) // 64), int(max(Y) // 64) + 1):
            for x in range(int(min(X) // 64), int(max(X) // 64) + 1):
                if dedans(R, x * 64 + 32, y * 64 + 32):
                    S.add((x, y))
        for r in R:
            for (a, b), (d, e) in zip(r, r[1:] + r[:1]):
                n = max(1, math.ceil(math.hypot(d - a, e - b) / 24))
                for k in range(n):
                    u, v = a + (d - a) * k / n, b + (e - b) * k / n
                    S |= {(int((u + i) // 64), int((v + j) // 64)) for i in (-15, 15) for j in (-15, 15)}
    return S


def dalle(cache, z, x, y):
    """259 × 259 altitudes aux nœuds de la grille, moyennes des quatre pixels voisins."""
    gx, gy = (x + GX * 2 ** (z - 9)) * 256, (y + GY * 2 ** (z - 9)) * 256
    M = np.empty((260, 260), 'f4')
    for ty in {(gy - 2) // 512, (gy + 257) // 512}:
        for tx in {(gx - 2) // 512, (gx + 257) // 512}:
            h = cache.get((z - 1, tx, ty))
            if h is None:
                return None
            x0, x1, y0, y1 = max(gx - 2, tx * 512), min(gx + 258, tx * 512 + 512), max(gy - 2, ty * 512), min(gy + 258, ty * 512 + 512)
            M[y0 - gy + 2:y1 - gy + 2, x0 - gx + 2:x1 - gx + 2] = h[y0 - ty * 512:y1 - ty * 512, x0 - tx * 512:x1 - tx * 512]
    H = (M[:-1, :-1] + M[1:, :-1] + M[:-1, 1:] + M[1:, 1:]) / 4
    # plans d'eau : grandes plages parfaitement plates
    e = np.zeros((257, 257), 'u1')
    p = (np.abs(np.diff(H, axis=0))[:, :-1] < .012) & (np.abs(np.diff(H, axis=1))[:-1] < .012)
    k = np.lib.stride_tricks.sliding_window_view(np.pad(p, 4), (9, 9)).all((2, 3))
    if k.sum() > 60:
        for j, i in zip(*np.nonzero(k)):
            e[max(0, j - 5):j + 4, max(0, i - 5):i + 4] = 255
    return H, e


def principal(noms):
    D, C = charger('domaines.json'), dict(charger('contours.json'))
    ids = [d['id'] for d in D if d['g'] and d['n'] in noms]
    if len(ids) != len(noms):
        sys.exit('domaine introuvable : ' + ', '.join(set(noms) - {d['n'] for d in D}))
    index = [e for e in charger('relief-fin.json') if not e[0].startswith('p')]
    deja = {(t[0], t[1], t[2]) for _, L in index for t in L if t[0] > 12}
    S14 = choisir([C[i] for i in ids])
    S13 = {(x >> 1, y >> 1) for x, y in S14}
    T = [(13, *t) for t in sorted(S13) if (13, *t) not in deja] + [(14, *t) for t in sorted(S14) if (14, *t) not in deja]
    besoin = set()
    for z, x, y in T:
        gx, gy = (x + GX * 2 ** (z - 9)) * 256, (y + GY * 2 ** (z - 9)) * 256
        besoin |= {(z - 1, a // 512, b // 512) for a in (gx - 2, gx + 257) for b in (gy - 2, gy + 257)}
    print(len(ids), 'domaines,', len(T), 'dalles,', len(besoin), 'tuiles à lire', flush=True)
    with ThreadPoolExecutor(6) as ex:
        cache = dict(zip(sorted(besoin), ex.map(lambda t: tuile(*t), sorted(besoin))))
    with tempfile.TemporaryDirectory() as tmp:
        ici, n = os.path.dirname(os.path.abspath(__file__)), 0
        subprocess.run(['gcc', '-O2', '-o', tmp + '/codeur', ici + '/codeur.c', '-lm'], check=True)
        os.mkdir(tmp + '/s')
        with open(tmp + '/d', 'wb') as f, open(tmp + '/l', 'w') as l:
            for z, x, y in T:
                r = dalle(cache, z, x, y)
                if r is None:
                    continue
                f.write(r[0].astype('<f4').tobytes() + r[1].tobytes())
                l.write(f'{z} {x} {y} {.8 if z == 13 else .5} p{z}_{x // 8}_{y // 8}\n')
                n += 1
        if n < .9 * len(T):
            sys.exit(f'{n} dalles sur {len(T)} : relief incomplet, rien n’est modifié')
        subprocess.run([tmp + '/codeur', tmp + '/d', tmp + '/l', tmp + '/i', tmp + '/s'], check=True)
        N = {}
        for q in open(tmp + '/i'):
            k, *v = q.split()
            N.setdefault(k, []).append([int(a) for a in v])
        for v in os.listdir(RACINE + '/relief'):
            if v.startswith('p'):
                os.remove(os.path.join(RACINE, 'relief', v))
        for k in N:
            with open(f'{tmp}/s/{k}.bin', 'rb') as a, open(os.path.join(RACINE, 'relief', k + '.png'), 'wb') as b:
                b.write(png(a.read()))
    ecrire('relief-fin.json', index + [[k, v] for k, v in N.items()], lignes=True)
    print(n, 'dalles écrites,', round(sum(os.path.getsize(os.path.join(RACINE, 'relief', k + '.png')) for k in N) / 1e6, 1), 'Mo')


if __name__ == '__main__':
    principal(PILOTES)
