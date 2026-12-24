"""Essais hors ligne de l'assemblage satellite : images fabriquées, sans accès au réseau."""
import json, os, tempfile
import numpy as np, satellite as s
from PIL import Image

# projection : valeurs de référence (centre du fuseau 32, Mont Blanc)
x, y = s.utm(np.radians(9.), np.radians(45.), 32)
assert abs(x - 500000) < .01 and abs(y - 4982950.4) < 1, (x, y)
x, y = s.utm(np.radians(6.8652), np.radians(45.8326), 32)
assert abs(x - 334110) < 150 and abs(y - 5077650) < 150, (x, y)

# réduction : 0 à 100 = neige, 205 = nuage dont les abords sont écartés, 255 = hors image
a = np.zeros((500, 500), 'u1')
a[:, 250:] = 100
a[:50, :50] = 205
a[450:] = 255
m, v = s.reduire(a)
assert m.shape == (100, 100) and not v[:12, :12].any() and v[20, 20] and not v[91, 5] and m[50, 10] == 0 and m[50, 90] == 100
assert s.elargir(np.eye(9, dtype=bool), 0).sum() == 9

# assemblage : le passage le plus récent gagne, l'ancien bouche les nuages, une image illisible n'arrête rien
nom = lambda j, c='32TLR': f'/eodata/CLMS/x/CLMS_WSI_FSC_020m_T{c}_202612{j}T102822_S2B_V200'
assert s.NOM.search(nom(21)) and not s.NOM.search('/eodata/CLMS/../x_T32TLR_20261221T102822_x;rm') and not s.NOM.search('/autre' + nom(21))
def lecture(p):
    if 'T103000' in p:
        raise RuntimeError
    m, v = np.full((1098, 1098), 100. if '20261221' in p else 0., 'f4'), np.ones((1098, 1098), bool)
    if '20261221' in p:
        v[:, 549:] = False
    return m, v, 300000., 5100000.
V, Q, J = s.assembler([nom(19), nom(21), nom(22).replace('T102822', 'T103000')], lecture)
assert J == ['2026-12-22', '2026-12-21', '2026-12-19'], J
g, d = (Q == 2), (Q == 3)
assert g.sum() > 4e5 and abs(g.sum() / d.sum() - 1) < .02 and (V[g] > 99).all() and (V[d] < 1).all() and not (Q == 1).any()
lig, col = np.nonzero(g)
assert abs(col.mean() - np.nonzero(d)[1].mean()) > 400 and col.mean() < np.nonzero(d)[1].mean()  # l'ouest reste à l'ouest

# neige tombée ou fondue depuis l'observation
S = {(f'{44 + i % 40 / 10:.3f}', f'{6 + i // 40 * 1.5:.3f}', str(z)): 20. for i, z in enumerate([800, 1400, 2000, 2600] * 60)}
alt = np.full((640, 1024), 1400, 'f4')
f, _ = s.evolution(S, S, {k: h + 40 for k, h in S.items()}, alt)
assert f.min() > .99
f, _ = s.evolution(S, {k: 0. for k in S}, {k: h + 20 for k, h in S.items()}, alt)  # fondue puis retombée
assert f.min() > .99
f, m = s.evolution(S, {k: 0. if int(k[2]) < 1800 else h for k, h in S.items()}, {k: 0. if int(k[2]) < 1800 else h for k, h in S.items()}, alt)
assert f.max() < .01 and np.median(m) > .8, np.median(m)
assert s.evolution({}, {}, S, alt) is None

# fichiers produits
b = s.boucher(np.where(np.arange(64 * 64).reshape(64, 64) % 7 == 0, 80, 0).astype('f4'), (np.arange(64 * 64).reshape(64, 64) % 7 == 0).astype('f4'))
assert b.shape == (64, 64) and abs(b - 80).max() < .01
with tempfile.TemporaryDirectory() as t:
    s.exporter(V, Q, J, '2026-12-23', t)
    o = json.load(open(os.path.join(t, 'neige-vue.json')))
    assert o['d'] == '2026-12-23' and o['jours'] == J and 0 < o['vu'] < 1
    assert Image.open(os.path.join(t, 'neige-vue.jpg')).size == (8192, 5120) and Image.open(os.path.join(t, 'neige-vue-age.png')).size == (2048, 1280)
print('essais satellite réussis')
