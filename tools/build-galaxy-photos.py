"""仙女座星系和银河系的贴图: 从 NASA 的图还原成“正对着看”的圆盘, 黑底

    pip install numpy scipy pillow
    python3 tools/build-galaxy-photos.py <放照片的目录> [m31] [milkyway]

图 (公有领域, 署名 NASA/JPL-Caltech), 目录里没有就从 images.nasa.gov 下载:
    仙女座星系    PIA15416  星系演化探测器 GALEX, 紫外
    银河系        PIA10748  按斯皮策望远镜的巡天画的示意图 (R. Hurt)

输出的贴图: x 轴朝向长轴的方位角 PA 一端, y 轴朝向 PA + 90° 一端, 与天上看到的左右一致。
仙女座星系的半径和倾角写在 js/catalog-galaxies.js 里, 改这里时要一起改。其余星系的照片见 build-gallery.py
"""
import math
import pathlib
import sys
import urllib.request

import numpy as np
from PIL import Image
from scipy import ndimage

Image.MAX_IMAGE_PIXELS = None
OUT = pathlib.Path(__file__).resolve().parent.parent / 'textures' / 'galaxies'

# centre: 星系中心的像素; arcsec: 每像素角秒; angle: 长轴 PA 端在照片里的方向 (从右往上数, 度)
# radius: 贴图半径 (角分); incl: 倾角; dark: 减掉的天空底色 (一个数, 或红绿蓝各一个); erase: 要抹掉的别的东西 [(x, y, 半径)]
# bulge: 核球半径 (角分); soften: 沿长轴柔化多少像素, 与被拉长的短轴一样清晰
GALAXIES = {
    'm31': dict(photo='PIA15416', size=1536, centre=(4694, 3503), arcsec=1.5, angle=28.5, radius=106, incl=77, dark=(20, 20, 38), gain=1.2,
                stars=26, fade=(0.8, 1), bulge=15, soften=1.2, quality=88,
                erase=[(3737, 3345, 110), (2068, 5496, 420), (2160, 5390, 260)]),  # M32 (它在图上另有自己的位置) 和一颗很亮的蓝色前景星
}


def photo(name, folder):
    for path in (folder / f'o-{name}.jpg', folder / f'{name}.jpg'):
        if path.exists():
            return Image.open(path)
    path = folder / f'{name}.jpg'
    urllib.request.urlretrieve(f'https://images-assets.nasa.gov/image/{name}/{name}~orig.jpg', path)
    return Image.open(path)


def without_stars(rgb, strength):
    """前景恒星在 GALEX 照片里是金黄色的小圆点, 星系自己的星团是蓝白色的: 按颜色和大小把前者挑出来, 用周围的中位数填上"""
    step = 5
    small = rgb[::step, ::step]
    height, width = rgb.shape[:2]
    base = np.empty_like(rgb)
    for c in range(3):
        middle = ndimage.median_filter(small[..., c], size=17)
        base[..., c] = np.asarray(Image.fromarray(middle).resize((width, height), Image.BILINEAR))
    warm = (rgb[..., 0] - rgb[..., 2]) - (base[..., 0] - base[..., 2])
    star = ndimage.uniform_filter(warm, 3) > strength
    star = ndimage.binary_fill_holes(ndimage.binary_dilation(star, iterations=5))
    cover = np.clip(ndimage.gaussian_filter(star.astype(np.float32), 2.0) * 1.6, 0, 1)[..., None]
    return rgb * (1 - cover) + base * cover


def milkyway(folder):
    """银河系的盘面: 形状和色调用仓库里已经调好的那张 (data/galaxy_disk.png, 1280 像素), 细节从 NASA 的原图 (PIA10748, 5600 像素) 里补"""
    toned = np.asarray(Image.open(OUT.parent.parent / 'data' / 'galaxy_disk.png').convert('RGBA'), np.float32)
    original = photo('PIA10748', folder).convert('RGB')
    big = 3072
    grow = lambda a: np.dstack([np.asarray(Image.fromarray(a[..., c]).resize((big, big), Image.BICUBIC)) for c in range(a.shape[2])])
    sharp = np.asarray(original.resize((big, big), Image.LANCZOS), np.float32) + 4
    same = np.asarray(original.resize(toned.shape[1::-1], Image.LANCZOS), np.float32) + 4  # 缩到同样大小, 两张的内容逐像素对得上
    detail = np.clip(sharp / np.maximum(grow(same), 1), 0.35, 2.6)
    out = np.clip(grow(toned), 0, 255)
    out[..., :3] = np.clip(out[..., :3] * detail, 0, 255)
    picture = Image.fromarray(np.round(out).astype(np.uint8), 'RGBA')
    for size, name in ((big, 'milkyway'), (1536, 'milkyway-small')):
        picture.resize((size, size), Image.LANCZOS).save(OUT / f'{name}.webp', quality=84, method=4)
        print(name, size, (OUT / f'{name}.webp').stat().st_size // 1024, 'KB')


def build(name, folder):
    g = GALAXIES[name]
    image = photo(g['photo'], folder).convert('RGB')
    n = g['size']
    R = g['radius'] * 60 / g['arcsec']  # 半径, 照片像素
    squash = math.cos(math.radians(g['incl']))
    a = math.radians(g['angle'])

    # 先沿长轴把星系转正, 裁出一条; 后面的活都在这一条上干
    wide, tall = round(2 * R), round(2 * R * squash)
    cx, cy = g['centre']
    # 输出 (x, y) → 照片像素
    matrix = (math.cos(a), math.sin(a), cx - math.cos(a) * wide / 2 - math.sin(a) * tall / 2,
              -math.sin(a), math.cos(a), cy + math.sin(a) * wide / 2 - math.cos(a) * tall / 2)
    strip = np.asarray(image.transform((wide, tall), Image.AFFINE, matrix, Image.BILINEAR), dtype=np.float32)
    if g['stars']:
        strip = without_stars(strip, g['stars'])
    yy, xx = np.ogrid[:tall, :wide]
    for ex, ey, er in g['erase']:
        dx, dy = ex - cx, ey - cy
        ox, oy = dx * math.cos(a) - dy * math.sin(a) + wide / 2, dx * math.sin(a) + dy * math.cos(a) + tall / 2
        box = tuple(slice(max(0, int(o - er * 2)), max(1, int(o + er * 2))) for o in (oy, ox))
        near = np.hypot(xx[:, box[1]] - ox, yy[box[0]] - oy)
        cover = np.clip((er - near) / (er * 0.35), 0, 1)[..., None]
        # 用周围的颜色往里填: 缩小了做, 快得多
        patch, step = strip[box], max(1, er // 24)
        small, clear = patch[::step, ::step], (cover[::step, ::step] < 0.02).astype(np.float32)
        spread = (er / step * 0.4, er / step * 0.4, 0)
        fill = ndimage.gaussian_filter(small * clear, spread) / (ndimage.gaussian_filter(clear, spread) + 1e-4)
        fill = np.dstack([np.asarray(Image.fromarray(fill[..., c].astype(np.float32)).resize(patch.shape[1::-1], Image.BILINEAR)) for c in range(3)])
        strip[box] = patch * (1 - cover) + fill * cover

    # 核球是个球, 不是盘: 先从照片里取出来, 盘面拉长之后再按圆形放回去
    glow = None
    if g['bulge']:
        limit = g['bulge'] * 60 / g['arcsec']
        rho = np.hypot(xx - wide / 2, (yy - tall / 2) / 0.72)
        ring = np.minimum((rho / limit * 60).astype(int), 60)
        inside = rho < limit * 1.02
        light = np.array([[np.median(strip[..., c][inside & (ring == k)]) for c in range(3)] for k in range(60)] + [[0, 0, 0]])
        light[:60] = np.maximum(0, light[:60] - light[59])
        light = np.minimum.accumulate(ndimage.gaussian_filter1d(light, 1.2, axis=0, mode='nearest'), axis=0)
        steps = np.linspace(0, 1, 61)
        glow = lambda t: np.stack([np.interp(t, steps, light[:, c]) for c in range(3)], axis=-1)
        strip = strip - glow(np.clip(rho / limit, 0, 1))

    # 短轴拉长 1 / cos(倾角), 就是正对着看的样子
    face = np.asarray(Image.fromarray(np.clip(strip, 0, 255).astype(np.uint8)).resize((n, n), Image.LANCZOS), dtype=np.float32)
    if g['soften']:
        face = ndimage.gaussian_filter1d(face, g['soften'], axis=1)
    axis = (np.arange(n) + 0.5) / n * 2 - 1
    r = np.hypot(*np.meshgrid(axis, axis))
    if glow:
        face = face + glow(np.clip(r * g['radius'] / g['bulge'], 0, 1))
    dark = np.array(g['dark'], dtype=np.float32)
    out = np.clip((face - dark) * g['gain'] * 255 / (255 - dark), 0, 255)
    t = np.clip((r - g['fade'][0]) / (g['fade'][1] - g['fade'][0]), 0, 1)
    out *= (1 - t * t * (3 - 2 * t))[..., None]
    # 不存透明度: 画的时候由着色器把黑色当成透明 (js/views/local-group.js), 文件小一半, 也没有色阶
    OUT.mkdir(parents=True, exist_ok=True)
    Image.fromarray(out.round().astype(np.uint8)).save(OUT / f'{name}.webp', quality=g['quality'], method=6)
    print(name, (OUT / f'{name}.webp').stat().st_size // 1024, 'KB')


if __name__ == '__main__':
    where = pathlib.Path(sys.argv[1]).resolve()
    for each in sys.argv[2:] or [*GALAXIES, 'milkyway']:
        if each == 'milkyway':
            milkyway(where)
        else:
            build(each, where)
