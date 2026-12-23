"""Image d'été de toute la carte : mosaïque Sentinel-2 sans nuages, tuiles Mapterhorn (8192 × 5120 px)."""
import io, os, sys
from concurrent.futures import ThreadPoolExecutor
from PIL import Image
from commun import GX, GY, RACINE, lire, option


def tuile(t):
    x, y = t
    b = lire(f'https://tiles.mapterhorn.com/imagery/9/{GX + x}/{GY + y}.webp', maxi=3_000_000)
    if b is None:
        return t, None
    i = Image.open(io.BytesIO(b)).convert('RGB')
    return t, i if i.size == (512, 512) else None


def principal():
    T, M = [(x, y) for y in range(10) for x in range(16)], Image.new('RGB', (8192, 5120))
    n = 0
    with ThreadPoolExecutor(6) as ex:
        for (x, y), i in ex.map(tuile, T):
            if i:
                M.paste(i, (x * 512, y * 512))
                n += 1
    if n < len(T):
        sys.exit(f'{n} tuiles sur {len(T)} : image non publiée')
    M.save(os.path.join(RACINE, 'data', 'ete.jpg'), quality=78, optimize=True, progressive=True)
    option('ete')
    print('ete.jpg', round(os.path.getsize(os.path.join(RACINE, 'data', 'ete.jpg')) / 1e6, 1), 'Mo')


if __name__ == '__main__':
    principal()
