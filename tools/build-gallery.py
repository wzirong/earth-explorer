#!/usr/bin/env python3
"""把天文台公开的星系、星云、星团照片做成三维视图用的贴图。

    python3 -I tools/build-gallery.py <下载目录> [id…]

哪些天体、朝向如何、照片出自哪里, 写在 js/catalog-galaxies.js 和 js/catalog-milkyway.js; 照片的网址, 以及天球坐标怎样换成照片像素,
写在 tools/gallery-sources.json (对着数字化巡天逐张校过, 误差多在 0.1 角分以内)。每张照片做四件事:

  1. 去掉前景恒星: 盖亚 DR3 里有自行或视差的, 一定是银河系自己的恒星, 挖掉, 用周围的颜色补上
  2. 减掉天光, 压暗外围的雾, 压住发白的核心
  3. 盘星系按倾角把短轴拉长, 还原成正面; 侧对着我们的和椭圆的保持原样, 只把长轴转平
  4. 边缘渐渐没入黑暗, 存成 textures/galaxies/<id>.webp (黑色就是透明)

银河系里的星云和星团 (look = scene) 存在 textures/milkyway/, 上北左东, 里面的恒星都留着

需要 numpy、scipy、pillow 和 node (用来读 js 里的清单)。
"""
import io
import json
import math
import subprocess
import sys
import urllib.parse
import urllib.request
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

import numpy as np
from PIL import Image
from scipy import ndimage

Image.MAX_IMAGE_PIXELS = None
ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / 'textures'
SIZE = {'disc': 1536, 'edge': 1536, 'ball': 960, 'slant': 1280, 'scene': 1280}
TALL = 0.42  # 侧面的照片, 高只取宽的这么多
AGENT = {'User-Agent': 'Mozilla/5.0 (compatible; map-builder/1.0)'}


def fetch(url, path):
    if not path.exists():
        with urllib.request.urlopen(urllib.request.Request(url, headers=AGENT), timeout=90) as response:
            data = response.read()
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(data)
    return path


def project(ra, dec, ra0, dec0):
    """天球 → 以 (ra0, dec0) 为中心的切面, 角分: 东, 北"""
    a, d, d0 = np.radians(ra - ra0), np.radians(dec), np.radians(dec0)
    c = np.sin(d0) * np.sin(d) + np.cos(d0) * np.cos(d) * np.cos(a)
    return (np.degrees(np.cos(d) * np.sin(a) / c) * 60,
            np.degrees((np.cos(d0) * np.sin(d) - np.sin(d0) * np.cos(d) * np.cos(a)) / c) * 60)


def foreground(item, folder):
    """视场里属于银河系的恒星: [赤经, 赤纬, 亮度]"""
    if item['r'] > 60 or item['look'] == 'scene':
        return []  # 麦哲伦云: 满天都是它自己的星
    box = item['r'] * 2.2 / 60
    query = urllib.parse.urlencode({
        '-source': 'I/355/gaiadr3', '-c': f"{item['ra']} {item['dec']:+}", '-c.bd': f'{box:.3f}x{box:.3f}', '-out.max': '60000',
        '-out': 'RA_ICRS,DE_ICRS,Gmag,Plx,e_Plx,pmRA,e_pmRA,pmDE,e_pmDE', 'Gmag': '<19'})
    path = fetch('https://vizier.cfa.harvard.edu/viz-bin/asu-tsv?' + query, folder / 'stars' / f"{item['id']}.tsv")
    stars = []
    for line in path.read_text(encoding='utf8').split('\n'):
        cells = [cell.strip() for cell in line.split('\t')]
        if len(cells) < 9 or not cells[0][:1].isdigit():
            continue
        ra, dec, bright, plx, e_plx, a, e_a, d, e_d = [float(cell) if cell else None for cell in cells]
        moves = a is not None and math.hypot(a / e_a, d / e_d) > 6 and math.hypot(a, d) > 0.6
        near = plx is not None and plx / e_plx > 5
        if moves or near or bright < 11 or (a is None and bright < 12.5):
            stars.append((ra, dec, bright))
    return stars


def fill(picture, hole):
    """洞里用周围的颜色补: 先一层层缩小, 再一层层放大"""
    weight = (~hole).astype(np.float32)
    levels = [(picture * weight[..., None], weight)]
    while min(levels[-1][1].shape) > 4:
        colour, w = levels[-1]
        height, width = [(n + 1) // 2 * 2 for n in w.shape]
        colour = np.pad(colour, ((0, height - w.shape[0]), (0, width - w.shape[1]), (0, 0)))
        w = np.pad(w, ((0, height - w.shape[0]), (0, width - w.shape[1])))
        colour = colour.reshape(height // 2, 2, width // 2, 2, 3).sum((1, 3))
        w = w.reshape(height // 2, 2, width // 2, 2).sum((1, 3))
        scale = np.where(w > 1, 1 / np.maximum(w, 1e-6), 1)
        levels.append((colour * scale[..., None], w * scale))
    colour, w = levels[-1]
    up = colour / np.maximum(w, 1e-6)[..., None]
    for colour, w in levels[-2::-1]:
        grown = ndimage.zoom(up, (2, 2, 1), order=1)[:w.shape[0], :w.shape[1]]
        up = colour + (1 - np.clip(w, 0, 1)[..., None]) * grown
    return up


def texture(picture, hole, spots):
    """大一点的洞光补颜色会留下一块光滑的补丁: 从旁边最像的地方借一层纹理铺上去"""
    height, width = picture.shape[:2]
    for x, y, r in spots:
        if r < 4:
            continue
        reach = int(r * 1.25) + 2
        x, y = int(round(x)), int(round(y))
        best = None
        for k in range(16):
            angle, far = k * math.pi / 8, r * (2.6 if k % 2 else 3.4) + 4
            u, v = int(x + math.cos(angle) * far), int(y + math.sin(angle) * far)
            if min(u, v, x, y) < reach or max(u, x) >= width - reach or max(v, y) >= height - reach:
                continue
            taken = hole[v - reach:v + reach + 1, u - reach:u + reach + 1].mean()
            there, here = picture[v - reach:v + reach + 1, u - reach:u + reach + 1], picture[y - reach:y + reach + 1, x - reach:x + reach + 1]
            unlike = taken * 3 + float(np.abs(there.mean((0, 1)) - here.mean((0, 1))).sum()) * 4
            if best is None or unlike < best[0]:
                best = (unlike, there.copy(), here)
        if best is None or best[0] > 1.5:
            continue
        rows, columns = np.mgrid[-reach:reach + 1, -reach:reach + 1]
        soft = np.clip((r * 1.2 - np.hypot(columns, rows)) / (r * 0.35), 0, 1)[..., None]
        best[2][...] += (best[1] - ndimage.gaussian_filter(best[1], (r * 0.45, r * 0.45, 0))) * soft
    return np.clip(picture, 0, 1)


def holes(picture, A, b, stars, ra0, dec0):
    """每颗前景星挖多大: 从中心往外走, 直到亮度落回周围的水平"""
    k = math.sqrt(abs(np.linalg.det(A))) / 60  # 每角秒几个像素
    height, width = picture.shape[:2]
    hole, light, spots = np.zeros((height, width), bool), picture.max(2), []
    for ra, dec, bright in stars:
        x, y = A @ np.array(project(ra, dec, ra0, dec0)) + b
        if not (-40 < x < width + 40 and -40 < y < height + 40):
            continue
        guess = max(1.6, k * 4.5 * 10 ** (-0.125 * (bright - 16)))
        reach = int(guess * 3.2) + 4
        x0, x1, y0, y1 = max(0, int(x) - reach), min(width, int(x) + reach + 1), max(0, int(y) - reach), min(height, int(y) + reach + 1)
        if x1 - x0 < 3 or y1 - y0 < 3:
            continue
        rows, columns = np.mgrid[y0:y1, x0:x1]
        r, patch = np.hypot(columns - x, rows - y), light[y0:y1, x0:x1]
        around, core = patch[(r > reach * 0.8) & (r <= reach)], patch[r < max(1.5, guess * 0.5)]
        if not around.size or not core.size:
            continue
        base, peak = np.median(around), np.percentile(core, 80)
        if peak - base < 0.02:
            continue
        cut = guess
        for cut in np.arange(max(1.6, guess * 0.5), guess * 2.6, max(0.7, guess * 0.15)):
            ring = patch[(r >= cut - 0.8) & (r < cut + 0.8)]
            if ring.size and np.median(ring) < base + 0.10 * (peak - base) + 0.008:
                break
        hole[y0:y1, x0:x1] |= r < cut * 1.15 + 1.2
        spots.append((x, y, cut * 1.15 + 1.2))
    return hole, spots


def source(item, folder):
    """→ 照片 (0–1), 以及 (东, 北) 角分 → (列, 行) 的变换"""
    r, wanted = item['r'], int(SIZE[item['look']] * 1.6)
    known = item.get('source')
    if known:
        path = fetch(known['url'], folder / 'pictures' / f"{item['id']}.jpg")
        picture = Image.open(path).convert('RGB')
        assert list(picture.size) == known['size'], (item['id'], picture.size, known['size'])
        A, b = np.array(known['A']), np.array(known['b'])
        step = max(1, int(r * 2 * math.sqrt(abs(np.linalg.det(A))) / wanted))
        picture = picture.reduce(step) if step > 1 else picture
        return np.asarray(picture, np.float32) / 255, A / step, b / step
    n, wide = min(wanted, 1600), r * 2.3  # 斯隆数字巡天: 按坐标剪一块
    query = urllib.parse.urlencode({'hips': 'CDS/P/SDSS9/color', 'width': n, 'height': n, 'fov': wide / 60, 'projection': 'TAN', 'coordsys': 'icrs', 'ra': item['ra'], 'dec': item['dec'], 'format': 'png'})
    path = fetch('https://alasky.cds.unistra.fr/hips-image-services/hips2fits?' + query, folder / 'pictures' / f"{item['id']}-{n}.png")
    picture = np.asarray(Image.open(io.BytesIO(path.read_bytes())).convert('RGB'), np.float32) / 255
    return picture, np.array([[-n / wide, 0], [0, -n / wide]]), np.array([(n - 1) / 2, (n - 1) / 2])


def build(task):
    item, folder = task
    look, r, size = item['look'], item['r'], SIZE[item['look']]
    picture, A, b = source(item, folder)
    hole, spots = holes(picture, A, b, foreground(item, folder), item['ra'], item['dec'])
    picture = texture(fill(picture, hole), hole, spots)

    n, tall = size * 2, TALL if look == 'edge' else 1
    rows, columns = np.mgrid[0:int(n * tall), 0:n].astype(np.float32)
    x, y = (columns + 0.5) / n * 2 - 1, tall - (rows + 0.5) / n * 2
    squash = math.cos(math.radians(item['incl'])) if look == 'disc' else 1
    turn = math.radians(item.get('axis', item['pa']))
    long, short = x * r, y * r * squash
    east = long * math.sin(turn) + short * math.cos(turn)
    north = long * math.cos(turn) - short * math.sin(turn)
    column, line = A[0, 0] * east + A[0, 1] * north + b[0], A[1, 0] * east + A[1, 1] * north + b[1]
    height, width = picture.shape[:2]
    inside = (column >= 0) & (column <= width - 1) & (line >= 0) & (line <= height - 1)
    out = np.stack([ndimage.map_coordinates(picture[..., c], [line, column], order=1, mode='nearest') for c in range(3)], -1)
    away = np.hypot(x, y / tall)

    # 天光: 边缘那一圈的中间值。减掉它, 边缘才自然地没入黑暗
    ring = inside & (away > 0.93) & (away < 1.02)
    low = np.percentile(picture[::4, ::4].reshape(-1, 3), 2, axis=0)
    sky = np.maximum(np.percentile(out[ring], 12 if look == 'scene' else 45, axis=0) if ring.sum() > 2000 else low * 1.3, low)
    if look == 'disc' and squash < 0.5:  # 倾角大的, 短轴拉长了好几倍: 顺着长轴也糊开一些, 不然全是竖条
        smear = n / (2 * r) * 0.022 * (1 / squash - 1.6)
        if smear > 0.6:
            mix = min(1, (0.5 - squash) / 0.2)
            out = out * (1 - mix) + ndimage.gaussian_filter1d(out, smear, axis=1) * mix
    light = np.clip((out - sky) / (1 - sky), 0, 1)
    top = light.max(2)[(away < 0.75) & inside]
    light *= min(1.6, 0.93 / max(np.percentile(top, 99.4) if top.size else 1, 0.2))
    value = light.max(2, keepdims=True)
    tone = np.clip(value, 0, 1.2) ** 1.22
    tone = np.where(tone > 0.72, 0.72 + (1 - np.exp(-(tone - 0.72) / 0.24)) * 0.24, tone)
    grey = light.mean(2, keepdims=True)
    light = np.clip((grey + (light - grey) * 1.14) * tone / np.maximum(value, 1e-4), 0, 1) * np.clip((value - 0.008) / 0.03, 0, 1)

    fade = np.clip((1 - away) / (0.42 if look == 'scene' else 0.24), 0, 1)
    fade = fade * fade * (3 - 2 * fade)
    if not inside.all():  # 照片没盖住的地方, 边上也要渐渐暗下去
        soft = n * (0.03 if inside[away < 0.8].mean() > 0.97 else 0.075)
        edge = ndimage.gaussian_filter(inside.astype(np.float32), soft, mode='nearest')
        fade = fade * np.clip(edge * 2 - 1, 0, 1)
    image = Image.fromarray((light * fade[..., None] * 255 + 0.5).astype(np.uint8)).resize((size, int(size * tall)), Image.LANCZOS)
    path = OUT / ('milkyway' if look == 'scene' else 'galaxies') / f"{item['id']}.webp"
    path.parent.mkdir(parents=True, exist_ok=True)
    image.save(path, quality=82, method=5)
    return f"{item['id']:10s} {look:5s} 挖掉 {hole.mean() * 100:4.1f}%  盖住 {inside[away < 0.8].mean() * 100:3.0f}%  {path.stat().st_size // 1024} KB"


if __name__ == '__main__':
    folder = Path(sys.argv[1]).resolve()
    listing = subprocess.run(['node', '--input-type=module', '-e', f"import {{ GALLERY, NEIGHBOURS }} from {json.dumps((ROOT / 'js' / 'catalog-galaxies.js').as_uri())}; import {{ GALAXY }} from {json.dumps((ROOT / 'js' / 'catalog-milkyway.js').as_uri())}; process.stdout.write(JSON.stringify([...GALLERY, ...Object.entries(NEIGHBOURS).map(([id, one]) => ({{ id, ...one }})), ...GALAXY.filter((one) => one.photo).map((one) => ({{ ...one, look: 'scene', axis: 270 }}))]))"], capture_output=True, text=True, check=True).stdout
    known = json.loads((ROOT / 'tools' / 'gallery-sources.json').read_text(encoding='utf8'))
    items = []
    for item in json.loads(listing):
        if item['photo'].startswith('nasa/'):
            continue  # 仙女座星系的由 build-galaxy-photos.py 生成
        entry = known.get(item['id'], {})
        items.append({'incl': 0, 'pa': 0, **item, **{key: entry[key] for key in ('ra', 'dec') if key in entry}, 'source': entry if 'url' in entry else None})
    chosen = sys.argv[2:]
    with ProcessPoolExecutor(4) as pool:
        for report in pool.map(build, [(item, folder) for item in items if not chosen or item['id'] in chosen]):
            print(report, flush=True)
