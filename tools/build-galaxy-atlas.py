#!/usr/bin/env python3
"""给 data/galaxies.json 里的每个星系配上真实的大小、朝向和一张小照片。

    python3 -I tools/build-galaxy-atlas.py <下载目录>

输出:
  textures/galaxy-atlas.webp  32 × 32 张小照片, 每张 64 像素, 黑底。盘星系都还原成正面, 椭圆星系把长轴转平
  data/galaxy-shapes.bin      每个星系 6 个字节, 顺序与 galaxies.json 相同:
      [大小, 种类, 倾角的余弦 × 255, 长轴方位角, 小照片编号的低位, 高位]
      大小 v → 半径 0.2 × e^(0.0235 v) 千秒差距; 种类: 1 = 椭圆的 (照片正对镜头), 2 = 倾角取反 (哪一边离我们近, 单看照片分不出来, 随便定一个)

离我们近的、看上去大的约九百五十个用它们自己的照片, 画廊里的用画廊的照片; 其余的借一张同类型、扁度相近的。
大小、扁度: 2MASS 红移巡天 (Huchra 等 2012, VizieR J/ApJS/199/26), 朝向: 2MASS 展源星表 (VII/233), 矮星系: Karachentsev 等 2013 (J/AJ/145/101)
照片: DESI 遗珍巡天 DR10 (CC BY 4.0), 北天用斯隆数字巡天 (CC BY), 都从斯特拉斯堡天文数据中心按坐标剪下来
需要 numpy、scipy、pillow 和 node
"""
import io
import json
import math
import subprocess
import sys
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import numpy as np
from PIL import Image
from scipy import ndimage
from scipy.spatial import cKDTree

ROOT = Path(__file__).resolve().parent.parent
TILE, SIDE = 64, 32
AGENT = {'User-Agent': 'Mozilla/5.0 (compatible; map-builder/1.0)'}
KINDS = ['E', 'S0', 'Sa', 'Sc', 'Irr']
TINT = {'E': (1, 0.86, 0.66), 'S0': (1, 0.88, 0.70), 'Sa': (1, 0.93, 0.82), 'Sc': (0.88, 0.93, 1), 'Irr': (0.80, 0.90, 1)}
folder = Path(sys.argv[1]).resolve()


def fetch(url, path):
    if not path.exists():
        with urllib.request.urlopen(urllib.request.Request(url, headers=AGENT), timeout=170) as response:
            data = response.read()
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(data)
    return path


def table(source, columns, name, **limits):
    query = urllib.parse.urlencode({'-source': source, '-out': ','.join(columns), '-out.max': '60000', **limits})
    text = fetch('https://vizier.cfa.harvard.edu/viz-bin/asu-tsv?' + query, folder / 'tables' / f'{name}.tsv').read_text(encoding='utf8')
    lines = [[cell.strip() for cell in line.split('\t')] for line in text.split('\n') if line.strip() and line[0] != '#']
    return lines[3:]


def direction(ra, dec):
    ra, dec = np.radians(ra), np.radians(dec)
    return np.c_[np.cos(dec) * np.cos(ra), np.cos(dec) * np.sin(ra), np.sin(dec)]


number = lambda text, other=0.0: float(text) if text not in ('', None) else other
sexagesimal = lambda text: (-1 if text.startswith('-') else 1) * sum(abs(float(part)) / 60 ** i for i, part in enumerate(text.split()))

# ── 每个星系的大小、扁度、朝向、类型 ───────────────────────
stored = json.loads((ROOT / 'data' / 'galaxies.json').read_text(encoding='utf8'))
at = np.array(stored['xyz'], float).reshape(-1, 3) / 100
distance = np.linalg.norm(at, axis=1)
toward = at / distance[:, None]
count = len(distance)
slack = np.maximum(np.radians(0.02), 0.0095 / distance)  # galaxies.json 里的位置只精确到 0.01 百万秒差距, 近的换成角度就差得多一些
rng = np.random.default_rng(20260722)

radius = np.zeros(count)          # 千秒差距
flat = np.ones(count)             # 短轴 / 长轴
angle = rng.integers(0, 180, count).astype(float)
kind = np.array(['?'] * count, dtype=object)
ra = np.degrees(np.arctan2(toward[:, 1], toward[:, 0])) % 360
dec = np.degrees(np.arcsin(toward[:, 2]))


def classify(t):
    if t <= -4 and t > -8: return 'E'
    if -4 < t <= 0: return 'S0'
    if 0 < t <= 3: return 'Sa'
    if 3 < t <= 8: return 'Sc'
    if 8 < t <= 12: return 'Irr'
    return '?'


mrs = table('J/ApJS/199/26/table3', ['ID', 'RAJ2000', 'DEJ2000', 'Ktmag', 'Riso', 'b/a', 'type', 'cz'], 'mrs')
places = np.array([[float(row[1]), float(row[2])] for row in mrs])
gap, which = cKDTree(direction(*places.T)).query(toward)
for i in np.flatnonzero(gap < slack):
    row = mrs[which[i]]
    radius[i] = 10 ** number(row[4], 1.3) * 1.5 / 206265 * distance[i] * 1000  # 红外等照度半径只有可见光的三分之二左右
    flat[i] = number(row[5], 1)
    ra[i], dec[i] = places[which[i]]
    digits = row[6][:2].strip()
    if digits.lstrip('-').isdigit():
        kind[i] = 'Sc' if digits == '20' else classify(int(digits))

bands = [(-90, -45), (-45, -20), (-20, 0), (0, 20), (20, 45), (45, 90)]
xsc = [row for low, high in bands for row in table('VII/233/xsc', ['2MASX', 'RAJ2000', 'DEJ2000', 'Spa', 'Sb/a'], f'xsc{low}', **{'K.ext': '<12.3', 'DEJ2000': f'{low}..{high}'})]
gap, which = cKDTree(direction(*np.array([[float(row[1]), float(row[2])] for row in xsc]).T)).query(toward)
for i in np.flatnonzero(gap < slack):
    if xsc[which[i]][3]:
        angle[i] = float(xsc[which[i]][3]) % 180

dwarfs = table('J/AJ/145/101/catalog', ['Name', 'RAJ2000', 'DEJ2000', 'TT', 'a26', 'b/a', 'Dist'], 'dwarfs')
gap, which = cKDTree(direction(*np.array([[sexagesimal(row[1]) * 15, sexagesimal(row[2])] for row in dwarfs]).T)).query(toward)
for i in np.flatnonzero((gap < np.maximum(slack, np.radians(0.05))) & (radius == 0)):
    row = dwarfs[which[i]]
    radius[i] = number(row[4], 1) / 2 * 0.8 / 3437.747 * distance[i] * 1000
    flat[i] = number(row[5], 0.7)
    kind[i] = classify(number(row[3], 10))
print(f'{count} 个星系, {np.count_nonzero(radius)} 个有实测的大小')
radius[radius == 0] = rng.uniform(4, 9, np.count_nonzero(radius == 0))
radius = np.clip(radius, 0.2, 75)
for i in np.flatnonzero(kind == '?'):  # 没人分过类的: 很扁的一定是盘, 其余按大致的比例随便定
    kind[i] = 'Sa' if flat[i] < 0.4 else rng.choice(KINDS[:4], p=[0.2, 0.25, 0.25, 0.3])

# ── 画廊里的 ──────────────────────────────────────────────
listing = subprocess.run(['node', '--input-type=module', '-e', f"import {{ GALLERY }} from {json.dumps((ROOT / 'js' / 'catalog-galaxies.js').as_uri())}; process.stdout.write(JSON.stringify(GALLERY))"], capture_output=True, text=True, check=True).stdout
famous = {}
tree = cKDTree(toward)
for item in json.loads(listing):
    i = int(np.argmin(np.linalg.norm(at - direction(item['ra'], item['dec'])[0] * item['d'], axis=1)))
    assert np.linalg.norm(at[i] - direction(item['ra'], item['dec'])[0] * item['d']) < 0.01, item['id']
    famous[i] = item
    radius[i] = item['r'] / 3437.747 * item['d'] * 1000
    angle[i] = item['pa']
    flat[i] = 0 if item['look'] == 'edge' else math.cos(math.radians(item['incl']))
    kind[i] = 'E' if item['look'] == 'ball' else kind[i] if kind[i] in ('S0', 'Sa', 'Sc') else 'Sc'

ball = kind == 'E'
thin = np.where(kind == 'S0', 0.28, np.where(kind == 'Irr', 0.3, 0.15))  # 盘本来的厚薄: 正侧着看也不是一条线
cosine = np.sqrt(np.clip((flat ** 2 - thin ** 2) / (1 - thin ** 2), 0, 1))
for i, item in famous.items():
    if item['look'] != 'ball':
        cosine[i] = flat[i]

# ── 小照片 ────────────────────────────────────────────────
seen = radius / distance  # 看上去有多大
order = [i for i in np.argsort(-seen) if i not in famous and distance[i] < 32 and distance[i] > 3.3]
own = order[:TILE * TILE]  # 多准备一些, 有的剪不到


def cutout(i):
    """从巡天里剪一块: 2.3 倍半径, 160 像素。剪不到或者是空白的返回 None"""
    wide = radius[i] / 1000 / distance[i] * 3437.747 * 2.3 / 60
    surveys = ['CDS/P/SDSS9/color', 'CDS/P/DESI-Legacy-Surveys/DR10/color'] if dec[i] > 32 else ['CDS/P/DESI-Legacy-Surveys/DR10/color', 'CDS/P/SDSS9/color']
    for name in surveys:
        query = urllib.parse.urlencode({'hips': name, 'width': 160, 'height': 160, 'fov': f'{wide:.5f}', 'projection': 'TAN', 'coordsys': 'icrs', 'ra': f'{ra[i]:.5f}', 'dec': f'{dec[i]:.5f}', 'format': 'jpg'})
        try:
            path = fetch('https://alasky.cds.unistra.fr/hips-image-services/hips2fits?' + query, folder / 'cutouts' / f"{ra[i]:.4f}{dec[i]:+.4f}-{'sdss' if 'SDSS' in name else 'legacy'}.jpg")
            picture = np.asarray(Image.open(io.BytesIO(path.read_bytes())).convert('RGB'), np.float32) / 255
        except Exception:  # noqa: BLE001 没下载下来的当作没有
            continue
        core = picture[60:100, 60:100]
        blank = (picture.max(2) > 0.985).mean() > 0.2 or picture.std() < 0.012 or (picture.max(2) < 0.004).mean() > 0.25
        one_band = core[..., 0].mean() > 4 * core[..., 2].mean() + 0.05  # 有的天区只有一个波段, 一片通红
        if not blank and not one_band and core.max(2).mean() > 0.06:
            return picture, 1.35 if 'SDSS' in name else 2.1  # 遗珍巡天的图把暗处提得很亮, 要压回去
    return None


def face(found, i, wide):
    """剪下来的一块 → 64 像素的小照片: 减掉天光, 盘转成正面, 星系以外的都遮掉"""
    picture, power = found
    n = TILE * 3
    y, x = np.mgrid[0:n, 0:n]
    x, y = (x + 0.5) / n * 2 - 1, 1 - (y + 0.5) / n * 2
    r = np.hypot(x, y)
    turn = math.radians(angle[i])
    size, middle = picture.shape[0], (picture.shape[0] - 1) / 2
    corner = np.concatenate([picture[:14, :14], picture[:14, -14:], picture[-14:, :14], picture[-14:, -14:]]).reshape(-1, 3)
    picture = np.clip(picture - np.percentile(corner, 50, axis=0), 0, 1)

    def sample(along, across):
        east, north = along * math.sin(turn) + across * math.cos(turn), along * math.cos(turn) - across * math.sin(turn)
        column, line = middle - east * size / wide, middle - north * size / wide
        return np.stack([ndimage.map_coordinates(picture[..., c], [line, column], order=1, mode='constant') for c in range(3)], -1)

    if ball[i]:
        out = sample(x, y)
        r = np.hypot(x, y / max(flat[i], 0.45))
    elif cosine[i] > 0.34:
        out = sample(x, y * cosine[i])
    else:  # 太侧了, 还原不出正面: 沿长轴取一条, 两边取平均, 抹平了绕中心转一圈
        reach = np.linspace(0, 1, 96)
        line = sum(sample(side * reach, np.full_like(reach, k * 0.03)) for side in (1, -1) for k in (-1, 0, 1)) / 6
        line = ndimage.gaussian_filter1d(np.minimum(line, np.minimum.accumulate(line, axis=0) * 1.25 + 0.01), 5, axis=0, mode='nearest')
        out = np.stack([np.interp(r, reach, line[:, c]) for c in range(3)], -1) * np.exp(-1.3 * r)[..., None]  # 侧着看视线穿过的星星多, 正面没有那么亮
    return finish(out, r, kind[i], power)


def finish(out, r, what, power=1.2):
    """统一明暗和色调。几个巡天的颜色对不上: 明暗用照片的, 颜色往这一类星系该有的颜色上靠。坏图返回 None"""
    light = out.max(2)
    inner, outer = light[r < 0.3].mean(), light[(r > 0.6) & (r < 0.9)].mean()
    if inner < 0.05 or inner < 1.35 * outer:
        return None  # 中间不比外面亮: 多半是星场, 或者正好缺了一块
    grey = out.mean(2, keepdims=True)
    colour = out / np.maximum(grey, 1e-3)
    bright = (r < 0.75) & (light > 0.25 * inner)
    middle = np.median(colour[bright], axis=0)
    if (np.abs(colour[bright] - middle).max(1) > 0.5).mean() > 0.05 or np.ptp(middle) > 0.95 or middle[1] < 0.8 * min(middle[0], middle[2]):
        return None  # 一道紫一道绿: 有的波段缺了
    want = np.array(TINT[what]) / np.mean(TINT[what])
    colour = np.clip(want * (colour / middle) ** 0.55 * (middle / want) ** 0.12, 0.55, 1.5)
    out = np.maximum(grey, 0) / max(np.percentile(grey[r < 0.4], 97), 0.05)
    out = np.minimum(out, 1.1) ** power * colour * 0.82 * np.clip((1 - r) / 0.35, 0, 1)[..., None]
    image = Image.fromarray((np.clip(out, 0, 1) * 255 + 0.5).astype(np.uint8)).resize((TILE - 2, TILE - 2), Image.LANCZOS)  # 四周各空一个像素, 免得串到隔壁
    return np.pad(np.asarray(image), ((1, 1), (1, 1), (0, 0)))


tiles, tile_of = [], {}
for i, item in famous.items():
    picture = np.asarray(Image.open(ROOT / 'textures' / 'galaxies' / f"{item['id']}.webp").convert('RGB'), np.float32) / 255
    if item['look'] == 'edge':  # 只有侧面: 沿长轴取一条, 绕中心转一圈
        strip = picture[int(picture.shape[0] * 0.44):int(picture.shape[0] * 0.56)].max(0)
        n = TILE * 3
        y, x = np.mgrid[0:n, 0:n]
        x, y = (x + 0.5) / n * 2 - 1, 1 - (y + 0.5) / n * 2
        r = np.hypot(x, y)
        both = (strip + strip[::-1]) / 2
        picture = finish(np.stack([np.interp(r * 0.5 + 0.5, np.linspace(0, 1, len(both)), ndimage.gaussian_filter1d(both[:, c], len(both) / 60)) for c in range(3)], -1) * np.exp(-r * 1.2)[..., None], r, kind[i])
    else:
        picture = np.pad(np.asarray(Image.fromarray((picture * 255).astype(np.uint8)).resize((TILE - 2, TILE - 2), Image.LANCZOS)), ((1, 1), (1, 1), (0, 0)))
    tile_of[i] = len(tiles)
    tiles.append((i, picture))

room = SIDE * SIDE - len(tiles)
with ThreadPoolExecutor(5) as pool:
    done = 0
    for i, picture in zip(own, pool.map(cutout, own[:int(room * 1.55)])):
        small = picture and face(picture, i, 2.3)
        if small is None or len(tiles) >= SIDE * SIDE:
            continue
        tile_of[i] = len(tiles)
        tiles.append((i, small))
        done += 1
print(f'小照片 {len(tiles)} 张: 画廊 {len(famous)}, 自己的 {done}')

atlas = np.zeros((SIDE * TILE, SIDE * TILE, 3), np.uint8)
for k, (_, picture) in enumerate(tiles):
    atlas[k // SIDE * TILE:(k // SIDE + 1) * TILE, k % SIDE * TILE:(k % SIDE + 1) * TILE] = picture
path = ROOT / 'textures' / 'galaxy-atlas.webp'
Image.fromarray(atlas).save(path, quality=86, method=6)
print(f'{path.name} {path.stat().st_size // 1024} KB')

# ── 没有照片的, 借一张同类的 ───────────────────────────────
lend = {name: [(k, i) for k, (i, picture) in enumerate(tiles) if kind[i] == name and (name == 'E' or cosine[i] > 0.45) and picture.max() > 150] for name in KINDS}
print('可以借出去的', {name: len(items) for name, items in lend.items()})
for i in range(count):
    if i in tile_of:
        continue
    choices = lend[kind[i]]
    if ball[i]:  # 扁度要差不多
        choices = sorted(choices, key=lambda pair: abs(flat[pair[1]] - flat[i]))[:max(6, len(choices) // 8)]
    tile_of[i] = choices[rng.integers(len(choices))][0]

record = np.zeros((count, 6), np.uint8)
record[:, 0] = np.clip(np.round(np.log(radius / 0.2) / 0.0235), 0, 255)
record[:, 1] = ball * 1 + rng.integers(0, 2, count) * 2
for i in famous:
    record[i, 1] &= 1  # 画廊里的倾向是定好的
record[:, 2] = np.round(cosine * 255)
record[:, 3] = np.round(angle) % 180
number_of = np.array([tile_of[i] for i in range(count)])
record[:, 4], record[:, 5] = number_of & 255, number_of >> 8
(ROOT / 'data' / 'galaxy-shapes.bin').write_bytes(record.tobytes())
print(f'galaxy-shapes.bin {record.nbytes // 1024} KB')
