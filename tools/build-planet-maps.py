"""太阳系天体的贴图: 颜色和地形起伏, 全部来自探测器和望远镜的实测地图

    pip install numpy scipy pillow rasterio
    python3 tools/build-planet-maps.py <放原始地图的目录> [天体...]

原始地图目录里没有就自动下载 (公有领域, 共约 5 GB), 来源写在 SOURCES 里。输出到 textures/planets/:

    <天体>.webp          颜色。正中是 0° 经线, 右边是东
    <天体>-small.webp    刚飞过去、大图还没到时先用的小图
    <天体>-8k.webp       月球和火星另有一份更细的
    <天体>-relief.webp   起伏: 上半张是朝东的坡度, 下半张是朝北的坡度, 编码见 encode_slope()

颜色尽量接近肉眼看到的样子: 只有黑白照片的卫星按已知的色调上色; 探测器没拍到的地方用周围的颜色抹平。
"""
import concurrent.futures as cf
import io
import pathlib
import sys
import time
import urllib.request
import warnings
import zipfile

import numpy as np
import rasterio
from PIL import Image
from rasterio.enums import Resampling
from scipy import ndimage

warnings.filterwarnings('ignore')
Image.MAX_IMAGE_PIXELS = None
OUT = pathlib.Path(__file__).resolve().parent.parent / 'textures' / 'planets'
AGENT = {'User-Agent': 'Mozilla/5.0 (compatible; map-builder/1.0)'}
USGS = 'https://planetarymaps.usgs.gov/mosaic/'
NASA = 'https://images-assets.nasa.gov/image/'
NASA3D = 'https://assets.science.nasa.gov/content/dam/science/cds/3d/resources/image/uranus---'
MOONKIT = 'https://assets.science.nasa.gov/content/dam/science/cds/svs/a000000/a004700/a004720/'
OPAL = 'https://archive.stsci.edu/hlsps/opal/'
GIBS = 'https://gibs.earthdata.nasa.gov/wms/epsg4326/best/wms.cgi?SERVICE=WMS&REQUEST=GetMap&VERSION=1.3.0&CRS=EPSG:4326&BBOX=-90,-180,90,180&WIDTH=8192&HEIGHT=4096'

SOURCES = {
    # 地球: 与地球视图同一套 NASA 影像; 云是 NOAA-20、NOAA-21 两颗卫星 2026 年秋分那天拍的 (那天南北两极都照得到太阳)
    'earth_day.jpg': GIBS + '&LAYERS=BlueMarble_NextGeneration&TIME=2004-08-01&FORMAT=image/jpeg',
    'earth_night.png': GIBS + '&LAYERS=VIIRS_Black_Marble&TIME=2016-01-01&FORMAT=image/png',
    'earth_clouds.jpg': GIBS + '&LAYERS=VIIRS_NOAA20_CorrectedReflectance_TrueColor&TIME=2026-09-23&FORMAT=image/jpeg',
    'earth_clouds2.jpg': GIBS + '&LAYERS=VIIRS_NOAA21_CorrectedReflectance_TrueColor&TIME=2026-09-23&FORMAT=image/jpeg',
    'earth_terrain.png': ('terrain', None, 4),
    # 月球: NASA CGI Moon Kit (LRO 相机拍的颜色, 激光测的高程)
    'moon_color_8k.tif': MOONKIT + 'lroc_color_poles_8k.tif',
    'moon_dem_64.tif': MOONKIT + 'ldem_64_uint.tif',
    # 水星: 信使号
    'mercury_dem.tif': USGS + 'Mercury_Messenger_USGS_DEM_Global_665m_v2.tif',
    'mercury_loi.png': ('Mercury', 'Mercury_MESSENGER_MDIS_Basemap_LOI_Mosaic_Global_166m', 4),
    'mercury_md3.png': ('Mercury', 'Mercury_MESSENGER_MDIS_Basemap_MD3Color_Mosaic_Global_665m', 3),
    # 火星: 海盗号的颜色, 火星全球勘测者 (MOLA) 的高程
    'mars_color.png': ('Mars', 'Mars_Viking_MDIM21_ClrMosaic_global_232m', 4),
    'mars_mola_32.img': 'https://pds-geosciences.wustl.edu/mgs/mgs-m-mola-5-megdr-l3-v1/mgsl_300x/meg032/megt90n000fb.img',
    # 木星、土星、天王星、海王星: 哈勃望远镜 OPAL 计划每年拍一遍 (NASA, ESA, A. Simon)
    'jupiter_opal.tif': OPAL + 'cycle32/jupiter/hlsp_opal_hst_wfc3-uvis_jupiter-2025a_f395n-f502n-f631n_v1_globalmap.tif',
    'saturn_opal.tif': OPAL + 'cycle33/saturn/hlsp_opal_hst_wfc3-uvis_saturn-2026a_f395n-f502n-f631n_v1_globalmap.tif',
    'uranus_opal.tif': OPAL + 'cycle34/uranus/hlsp_opal_hst_wfc3-uvis_uranus-2026a_f657n-f547m-f467m_v1_globalmap.tif',
    'neptune_opal.tif': OPAL + 'cycle33/neptune/hlsp_opal_hst_wfc3-uvis_neptune-2026a_f467m-f547m-f657n_v1_globalmap.tif',
    # 土星环: 卡西尼号拍的受光面和背光面 (NASA/JPL/SSI), 以及半人马座 β 从环后面经过时逐段测出的光学厚度 (NASA PDS)
    'ring_lit.jpg': NASA + 'PIA11142/PIA11142~orig.jpg',
    'ring_unlit.jpg': NASA + 'PIA08389/PIA08389~orig.jpg',
    'ring_depth.tab': 'https://opus.pds-rings.seti.org/holdings/volumes/COUVIS_8xxx/COUVIS_8001/data/UVIS_HSP_2008_202_BETCEN_I_TAU10KM.TAB',
    # 木星的四颗大卫星: 旅行者号、伽利略号
    'io.tif': USGS + 'Io_GalileoSSI-Voyager_Global_Mosaic_ClrMerge_1km.tif',
    'europa.tif': USGS + 'Europa_Voyager_GalileoSSI_global_mosaic_500m.tif',
    'ganymede.tif': USGS + 'Ganymede_Voyager_GalileoSSI_Global_ClrMosaic_1435m.tif',
    'callisto.tif': USGS + 'Callisto_Voyager_GalileoSSI_global_mosaic_1km.tif',
    # 土星的卫星: 卡西尼号 (NASA/JPL-Caltech/SSI/LPI)
    'titan.tif': USGS + 'Titan_ISS_P19658_Mosaic_Global_4km.tif',
    'dione.jpg': NASA + 'PIA18434/PIA18434~orig.jpg',
    'enceladus.jpg': NASA + 'PIA18435/PIA18435~orig.jpg',
    'iapetus.jpg': NASA + 'PIA18436/PIA18436~orig.jpg',
    'mimas.jpg': NASA + 'PIA18437/PIA18437~orig.jpg',
    'rhea.jpg': NASA + 'PIA18438/PIA18438~orig.jpg',
    'tethys.jpg': NASA + 'PIA18439/PIA18439~orig.jpg',
    # 天王星的卫星: 旅行者 2 号, 只有南半球 (NASA/JPL)
    **{f'{name.lower()}.tif': f'{NASA3D}{name.lower()}/Uranus%20-%20{name}.tif' for name in ('Miranda', 'Umbriel', 'Titania', 'Oberon')},
    'ariel.zip': NASA3D + 'ariel/Uranus%20-%20Ariel.zip',
    'triton.tif': USGS + 'Triton_Voyager2_ClrMosaic_GlobalFill_600m.tif',
    # 冥王星和卡戎: 新视野号 (NASA/JHUAPL/SwRI)
    'pluto.jpg': NASA + 'PIA11707/PIA11707~orig.jpg',
    'pluto_dem.tif': USGS + 'Pluto_NewHorizons_Global_DEM_300m_Jul2017_16bit.tif',
    'charon.tif': USGS + 'Charon_NewHorizons_Global_Mosaic_300m_Jul2017_8bit.tif',
    'charon_dem.tif': USGS + 'Charon_NewHorizons_Global_DEM_300m_Jul2017_16bit.tif',
    # 谷神星: 黎明号 (NASA/JPL-Caltech/UCLA/MPS/DLR/IDA)
    'ceres_color.png': ('Ceres', 'Ceres_Dawn_FC_DLR_global_59ppd_Feb2016', 3),
    'ceres_dem.tif': USGS + 'Ceres_Dawn_FC_HAMO_DTM_DLR_Global_60ppd_Oct2016.tif',
}


# ── 下载与读取 ────────────────────────────────────────────
def get(url, tries=4):
    for k in range(tries):
        try:
            return urllib.request.urlopen(urllib.request.Request(url, headers=AGENT), timeout=60).read()
        except Exception:
            if k == tries - 1:
                raise
            time.sleep(0.5 * (k + 1))


def fetch(folder, name):
    path = folder / name
    if path.exists():
        return path
    source = SOURCES[name]
    if isinstance(source, str):
        print('下载', name, flush=True)
        path.write_bytes(get(source))
        return path
    body, layer, level = source  # 瓦片拼成一张: 行星来自 NASA Trek, 地球的高程来自 AWS 公开数据 (墨卡托投影)
    print('拼图', name, flush=True)
    rows, cols = 2 ** level, 2 ** (level + 1)
    address = f'https://trek.nasa.gov/tiles/{body}/EQ/{layer}/1.0.0/default/default028mm/{level}/%d/%d.jpg'
    if body == 'terrain':
        rows = cols = 2 ** level
        address = f'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{level}/%d/%d.png'
    sheet = Image.new('RGB', (cols * 256, rows * 256))
    with cf.ThreadPoolExecutor(16) as pool:
        for r, c, data in pool.map(lambda rc: (*rc, get(address % (rc[::-1] if body == 'terrain' else rc))), [(r, c) for r in range(rows) for c in range(cols)]):
            sheet.paste(Image.open(io.BytesIO(data)).convert('RGB'), (c * 256, r * 256))
    sheet.save(path)
    return path


def read(path, width, bands=None):
    """缩到 width × width/2, 浮点。返回 (数据 [行, 列, 通道], 有没有数据 [行, 列])"""
    with rasterio.open(path) as r:
        count = bands or min(3, r.count)
        shape = (count, width // 2, width)
        data = r.read(indexes=list(range(1, count + 1)), out_shape=shape, resampling=Resampling.average).astype(np.float32)
        known = r.read_masks(1, out_shape=shape[1:], resampling=Resampling.average) > 250
    return data.transpose(1, 2, 0), known


def shift(a):
    """原图正中是 180° 的, 挪成正中是 0°"""
    return np.roll(a, a.shape[1] // 2, axis=1)


# ── 修整 ──────────────────────────────────────────────────
def blur(a, sigma):
    """经度方向首尾相接的模糊"""
    pad = min(a.shape[1] // 2, int(sigma * 4) + 1)
    wide = np.concatenate([a[:, -pad:], a, a[:, :pad]], axis=1)
    return ndimage.gaussian_filter(wide, (sigma, sigma) + (0,) * (a.ndim - 2), mode='nearest')[:, pad:-pad]


def smoothstep(value, low, high):
    t = np.clip((value - low) / (high - low), 0, 1)
    return t * t * (3 - 2 * t)


def fill(a, known, feather=6):
    """没拍到的地方: 用周围的颜色一层比一层宽地填进去, 边上羽化"""
    small = max(1, a.shape[1] // 512)
    data, have = a[::small, ::small].copy(), known[::small, ::small].astype(np.float32)
    out = np.zeros_like(data)
    todo = np.ones(have.shape, bool)
    for sigma in (3, 8, 20, 50, 120):
        weight = blur(have, sigma)
        value = blur(data * have[..., None], sigma) / np.maximum(weight, 1e-6)[..., None]
        ready = todo & (weight > 0.05)
        out[ready] = value[ready]
        todo &= ~ready
    if todo.any():
        out[todo] = data[have > 0].mean(axis=0)
    out = blur(out, 3)
    size = a.shape[1::-1]
    smooth = np.dstack([np.asarray(Image.fromarray(out[..., c]).resize(size, Image.BICUBIC)) for c in range(a.shape[2])])
    solid = blur(ndimage.binary_erosion(known, iterations=feather, border_value=1).astype(np.float32), feather / 2)[..., None]
    return np.where(known[..., None], a * solid + smooth * (1 - solid), smooth)


def tint(luminance, stops):
    """黑白 → 颜色。stops: [(亮度, (r, g, b)), …], 都是 0–255"""
    at = [s[0] for s in stops]
    return np.dstack([np.interp(luminance, at, [s[1][c] for s in stops]) for c in range(3)])


def match(a, known, mean, spread):
    """每个通道的平均值和起伏调到指定的样子"""
    v = a[known]
    return (a - v.mean(axis=0)) / v.std(axis=0) * np.array(spread) + np.array(mean)


def soften(a, saturation, contrast=1.0):
    """降低饱和度和反差: 科学照片常把颜色拉得比肉眼看到的浓"""
    grey = a.mean(axis=2, keepdims=True)
    a = grey + (a - grey) * saturation
    centre = a.mean(axis=(0, 1), keepdims=True)
    return centre + (a - centre) * contrast


def oblate(a, ratio):
    """巨行星被甩扁了: 原图的行按行星地理纬度排, 模型的球面按归化纬度贴, 在两极之间差一两度。ratio = 赤道半径 / 两极半径"""
    n = a.shape[0]
    beta = np.pi / 2 - (np.arange(n) + 0.5) / n * np.pi
    rows = (np.pi / 2 - np.arctan(ratio * np.tan(beta))) / np.pi * n - 0.5
    return np.dstack([ndimage.map_coordinates(a[..., c], np.meshgrid(rows, np.arange(a.shape[1]), indexing='ij'), order=1, mode='nearest') for c in range(a.shape[2])])


def encode_slope(slope, limit=0.8):
    """坡度 (高差 / 距离) → 0–255。平缓的地方占大头, 让它们分得细一些。着色器里 e = 值 × 2 − 1, 坡度 = limit × 符号(e) × |e|^1.5"""
    e = np.sign(slope) * np.minimum(1, np.abs(slope) / limit) ** (2 / 3)
    return np.clip(np.round((e + 1) * 127.5), 0, 255).astype(np.uint8)


def relief(height, radius):
    """高程 (米) → 朝东、朝北的坡度"""
    rows, cols = height.shape
    latitude = np.pi / 2 - (np.arange(rows) + 0.5) / rows * np.pi
    step = np.pi * radius / rows
    east = (np.roll(height, -1, 1) - np.roll(height, 1, 1)) / (2 * step * np.maximum(np.cos(latitude), 0.03))[:, None]
    north = -np.gradient(height, axis=0) / step
    return np.vstack([encode_slope(east), encode_slope(north)])


def elevation(path, width):
    with rasterio.open(path) as r:
        data = r.read(1, out_shape=(width // 2, width), resampling=Resampling.average).astype(np.float32) * r.scales[0]
        known = r.read_masks(1, out_shape=(width // 2, width), resampling=Resampling.average) > 250
    return data, known


def save(name, a, quality=82):
    picture = Image.fromarray(np.clip(np.round(a), 0, 255).astype(np.uint8))
    OUT.mkdir(parents=True, exist_ok=True)
    picture.save(OUT / f'{name}.webp', quality=quality, method=5)
    print(f'{name:18} {picture.width}×{picture.height}  {(OUT / f"{name}.webp").stat().st_size // 1024} KB', flush=True)
    if name in BODIES:
        picture.resize((512, 256), Image.LANCZOS).save(OUT / f'{name}-small.webp', quality=74, method=6)


def flatten_edges(height, known):
    """只测了一部分高程的 (冥王星、卡戎): 没测的地方当作平的, 边上不留悬崖"""
    level = blur(np.where(known, height, 0), 40) / np.maximum(blur(known.astype(np.float32), 40), 1e-3)
    solid = blur(ndimage.binary_erosion(known, iterations=10, border_value=0).astype(np.float32), 5)
    return np.where(known, height - level, 0) * solid


# ── 每个天体 ──────────────────────────────────────────────
def earth(get_map):
    day, _ = read(get_map('earth_day.jpg'), 4096)
    save('earth', day, 84)
    light = day.mean(axis=2)
    water = smoothstep(day[..., 2] - day[..., 0], 4, 14) * (1 - smoothstep(light, 34, 60))

    # 云: 比晴天的地面亮多少, 而且要是白的。冰盖上分不出云, 就当没有
    ground = np.maximum(blur(light, 2), 46)

    def cover(name):
        seen, _ = read(get_map(name), 4096)
        bright = seen.mean(axis=2)
        white = seen.min(axis=2) / np.maximum(seen.max(axis=2), 1)
        return np.clip((bright - ground - 26) / (212 - ground), 0, 1) ** 0.85 * smoothstep(white, 0.62, 0.86) * (1 - smoothstep(light, 170, 225))

    # 每条轨道正下方的海面会反光, 留下一道灰条。两颗卫星隔着半条轨道, 灰条不在同一处: 哪颗的亮得没道理, 就换用另一颗的
    first, second = cover('earth_clouds.jpg'), cover('earth_clouds2.jpg')
    wide = [ndimage.gaussian_filter(c, (36, 9), mode=('nearest', 'wrap')) for c in (first, second)]
    glare = blur(smoothstep(wide[0] - wide[1], 0.02, 0.07) * water, 5)
    clouds = first * (1 - glare) + second * glare

    night, _ = read(get_map('earth_night.png'), 4096)
    lamps = np.clip((night[..., 0] - 0.85 * night[..., 2] - 9) / 150, 0, 1) ** 0.8

    # 三张灰度图从上到下摞在一起: 城市灯火、云、水面
    save('earth-layers', np.vstack([lamps, clouds, water]) * 255, 80)

    tiles = np.asarray(Image.open(get_map('earth_terrain.png')).convert('RGB'), np.float32)
    height = np.maximum(tiles[..., 0] * 256 + tiles[..., 1] + tiles[..., 2] / 256 - 32768, 0)
    latitude = np.pi / 2 - (np.arange(2048) + 0.5) / 2048 * np.pi
    rows = (1 - np.arcsinh(np.tan(np.clip(latitude, -1.4844, 1.4844))) / np.pi) / 2 * height.shape[0] - 0.5
    columns = (np.arange(4096) + 0.5) / 4096 * height.shape[1] - 0.5
    save('earth-relief', relief(ndimage.map_coordinates(height, np.meshgrid(rows, columns, indexing='ij'), order=1, mode='nearest'), 6371000), 72)


def venus(get_map):
    colour, _ = read(OUT / 'venus.jpg', 2048)  # 金星的云顶 (Solar System Scope)。肉眼几乎看不出花纹, 反差减掉一半
    save('venus', soften(colour, 0.7, 0.5) * np.array([1.05, 1.06, 1.12]) + 12, 88)


def moon(get_map):
    colour, _ = read(get_map('moon_color_8k.tif'), 8192)
    save('moon-8k', colour, 80)
    save('moon', np.asarray(Image.fromarray(colour.astype(np.uint8)).resize((4096, 2048), Image.LANCZOS)), 82)
    height, _ = elevation(get_map('moon_dem_64.tif'), 4096)  # 0.5 米一级
    save('moon-relief', relief(height * 0.5, 1737400), 74)


def mercury(get_map):
    grey, known = read(get_map('mercury_loi.png'), 4096)
    hue, hued = read(get_map('mercury_md3.png'), 4096)
    known, hued = grey[..., 0] > 3, hue.max(axis=2) > 12
    grey, hue = fill(grey, known), blur(fill(hue, hued), 2)
    ratio = hue / np.maximum(hue.mean(axis=2, keepdims=True), 1)
    ratio /= ratio[600:1400].mean(axis=(0, 1))
    save('mercury', grey[..., :1] * 1.12 * np.array([1.05, 0.99, 0.93]) * (1 + 0.3 * (ratio - 1)))
    height, _ = elevation(get_map('mercury_dem.tif'), 4096)
    save('mercury-relief', relief(shift(height), 2439400), 74)


def mars(get_map):
    colour, known = read(get_map('mars_color.png'), 8192)
    # 拼图偏紫, 暗处偏蓝。明暗照旧, 颜色换成火星平常的黄褐色; 极冠和白霜保持白色
    light = colour.mean(axis=2)
    ice = np.clip((colour.min(axis=2, keepdims=True) - 140) / 50, 0, 1)
    ground = tint(light, [(0, (28, 20, 15)), (60, (96, 69, 51)), (95, (152, 101, 66)), (125, (201, 135, 82)), (160, (229, 168, 110)), (255, (250, 218, 178))])
    colour = ground * (1 - ice) + (light[..., None] * np.array([1.0, 0.97, 0.92]) + 18) * ice
    save('mars-8k', colour, 80)
    save('mars', np.asarray(Image.fromarray(np.clip(colour, 0, 255).astype(np.uint8)).resize((4096, 2048), Image.LANCZOS)), 82)
    height = np.fromfile(get_map('mars_mola_32.img'), '>i2').reshape(5760, 11520).astype(np.float32)
    small = np.asarray(Image.fromarray(height).resize((4096, 2048), Image.BOX))
    save('mars-relief', relief(shift(small), 3389500), 74)


def jupiter(get_map):
    colour, _ = read(get_map('jupiter_opal.tif'), 3600)
    latitude = 90 - (np.arange(1800) + 0.5) / 10
    known = (colour.min(axis=2) > 40) & (np.abs(latitude) < 79)[:, None]
    colour = fill(colour, known, 14)
    colour = soften(colour, 0.82) * np.array([1.0, 0.985, 0.94])  # 窄波段滤光片拍的, 比肉眼看到的浓
    big = np.asarray(Image.fromarray(np.clip(shift(colour), 0, 255).astype(np.uint8)).resize((4096, 2048), Image.LANCZOS)).astype(np.float32)
    save('jupiter', oblate(big, 71492 / 66854), 84)


def zonal(colour, known):
    """每条纬线的平均颜色; 整条都没拍到的, 用上下相邻的接上"""
    with warnings.catch_warnings():
        warnings.simplefilter('ignore')
        belt = np.nanmedian(np.where(known[..., None], colour, np.nan), axis=1)
    for c in range(belt.shape[1]):
        gap = np.isnan(belt[:, c])
        belt[gap, c] = np.interp(np.flatnonzero(gap), np.flatnonzero(~gap), belt[~gap, c])
    return belt


def saturn(get_map):
    colour, _ = read(get_map('saturn_opal.tif'), 1800)
    latitude = 90 - (np.arange(900) + 0.5) / 5
    known = ndimage.binary_erosion((colour.max(axis=2) > 60) & (np.abs(latitude) < 86)[:, None], iterations=12, border_value=1)
    light = colour.mean(axis=2, keepdims=True)
    belt = zonal(light, known)[:, None, :]
    spots = np.where(known[..., None], light / belt - 1, 0)
    spots -= blur(spots, 60)  # 几张照片拼起来的接缝
    bands = belt / ndimage.gaussian_filter1d(belt, 40, axis=0, mode='nearest') - 1
    # 哈勃的窄波段合成色偏绿; 底色用按卡西尼号照片调好的那张 (Solar System Scope)
    old, _ = read(OUT / 'saturn.jpg', 1800)
    base = ndimage.gaussian_filter1d(np.median(old, axis=1), 3, axis=0)[:, None, :]
    colour = base * (1 + 0.55 * np.clip(bands, -0.12, 0.12) + 1.2 * np.clip(spots, -0.06, 0.1))
    big = np.asarray(Image.fromarray(np.clip(shift(colour), 0, 255).astype(np.uint8)).resize((2048, 1024), Image.LANCZOS)).astype(np.float32)
    save('saturn', oblate(big, 60268 / 54364), 90)


RING_SPAN = (74400, 141000)  # 贴图两端离土星中心多远, 公里


def rings(get_map):
    """土星环的径向剖面, 三行: 受光面的颜色、背光面的颜色、垂直方向挡住多少光"""
    radius = np.linspace(*RING_SPAN, 4096)

    # 横坐标 → 半径: 用提坦缝、麦克斯韦缝、拉普拉斯缝、恩克缝和 A 环外缘这几处, 与掩星测出的位置对上
    def scan(name, row, half, marks):
        picture = np.asarray(Image.open(get_map(name)).convert('RGB'), np.float32)[row - half:row + half + 1].mean(axis=0)
        x, r = np.array(marks, float).T
        at = np.polyval(np.polyfit(x, r, 2), np.arange(len(picture)))
        smooth = ndimage.gaussian_filter1d(picture, 1.2, axis=0)
        return np.stack([np.interp(radius, at, smooth[:, c], left=0, right=0) for c in range(3)], axis=1)

    lit = scan('ring_lit.jpg', 725, 14, [(1666, 77670), (3284, 87360), (3309, 87510), (8450, 119845), (10559, 133430), (11068, 136770)])
    unlit = scan('ring_unlit.jpg', 565, 40, [(931, 77670), (2465, 87360), (2490, 87510), (7616, 119845), (9774, 133430), (10317, 136770)])
    table = np.genfromtxt(get_map('ring_depth.tab'), delimiter=',')
    table = table[(table[:, 4] > -0.5)][:, [0, 4]]
    table = table[np.argsort(table[:, 0])]
    depth = np.interp(radius, table[:, 0], ndimage.gaussian_filter1d(np.maximum(table[:, 1], 0), 0.7))
    depth[lit.max(axis=1) < 3] = 0  # 空隙里剩下的只是噪声
    strip = np.stack([lit, unlit, np.repeat((1 - np.exp(-depth))[:, None] * 255, 3, axis=1)])
    Image.fromarray(np.clip(np.round(strip), 0, 255).astype(np.uint8)).save(OUT / 'saturn-rings.webp', lossless=True, method=6)
    print('saturn-rings', strip.shape, (OUT / 'saturn-rings.webp').stat().st_size // 1024, 'KB')


def ice_giant(name, get_map, base, contrast, north, south, ratio):
    """天王星、海王星: 颜色按 Irwin 等 2024 重新校准的结果, 两颗其实都是淡青色; 云带和云斑来自哈勃。
    north、south: 照片里看得清楚的纬度范围, 以外的用同一条纬线的平均值接着画"""
    colour, _ = read(get_map(f'{name}_opal.tif'), 720)
    latitude = 90 - (np.arange(360) + 0.5) / 2
    known = np.broadcast_to(((latitude < north) & (latitude > south))[:, None], colour.shape[:2])
    light = colour.mean(axis=2, keepdims=True)
    belt = ndimage.gaussian_filter1d(zonal(light, known), 3, axis=0)[:, None, :]
    middle = np.median(belt[known[:, 0]])
    clouds = np.where(known[..., None], np.clip(light / belt - 1.03, 0, 1), 0)
    bands = np.clip(belt / middle - 1, -0.3, 0.6) * contrast
    base, white = np.array(base, float), np.array([240, 248, 246])
    out = base * (1 + np.minimum(bands, 0)) + (white - base) * np.clip(np.maximum(bands, 0) + blur(clouds, 1) * 3, 0, 0.85)
    big = np.dstack([np.asarray(Image.fromarray(shift(out)[..., c].astype(np.float32)).resize((1024, 512), Image.BICUBIC)) for c in range(3)])
    save(name, oblate(big, ratio), 94)


def uranus(get_map):
    ice_giant('uranus', get_map, (178, 221, 225), 0.9, 90, 12, 25559 / 24973)


def neptune(get_map):
    ice_giant('neptune', get_map, (150, 199, 226), 0.7, 22, -88, 24764 / 24341)


def io_moon(get_map):
    colour, known = read(get_map('io.tif'), 4096)
    colour = soften(fill(colour, known), 0.9)
    save('io', 255 * (np.clip(colour, 0, 255) / 255) ** 0.82 * np.array([1.12, 1.03, 0.86]))


def europa(get_map):
    grey, known = read(get_map('europa.tif'), 4096, 1)
    grey = shift(fill(grey, known))[..., 0]
    save('europa', tint(grey, [(0, (60, 40, 30)), (70, (118, 88, 68)), (125, (176, 152, 128)), (165, (214, 203, 186)), (215, (244, 242, 236)), (255, (255, 255, 252))]))


def ganymede(get_map):
    colour, known = read(get_map('ganymede.tif'), 4096)
    save('ganymede', soften(shift(fill(colour, known)), 0.4) * np.array([1.2, 1.12, 1.03]) + 8, 78)


def callisto(get_map):
    grey, known = read(get_map('callisto.tif'), 4096, 1)
    grey = shift(fill(grey, known & (grey[..., 0] > 6), 10))[..., 0]
    save('callisto', tint(grey, [(0, (30, 26, 22)), (55, (92, 80, 68)), (110, (146, 130, 112)), (200, (216, 206, 192)), (255, (244, 240, 232))]))


def titan(get_map):
    grey, known = read(get_map('titan.tif'), 2048, 1)
    grey = blur(shift(fill(grey, known))[..., 0], 1.2)
    save('titan', tint(grey, [(0, (150, 96, 38)), (128, (196, 138, 62)), (255, (226, 176, 100))]), 80)


def saturnian(name, tone, contrast=1.0, saturation=0.15):
    """卡西尼号的彩色地图用了近红外和紫外, 颜色夸张; 肉眼看这些冰卫星几乎都是灰白的"""
    def build(get_map):
        colour, _ = read(get_map(f'{name}.jpg'), 4096)
        save(name, soften(shift(colour), saturation, contrast) * np.array(tone), 72)
    return build


def uranian(name, tone, contrast):
    """天王星的卫星: 旅行者 2 号的黑白照片, 几乎没有颜色"""
    def build(get_map):
        if name == 'ariel':
            with zipfile.ZipFile(get_map('ariel.zip')) as archive:
                picture = Image.open(io.BytesIO(archive.read(archive.namelist()[0])))
        else:
            picture = Image.open(get_map(f'{name}.tif'))
        grey = np.asarray(picture.convert('L').resize((2048, 1024), Image.LANCZOS), np.float32)
        known = ndimage.binary_opening(grey > 14, iterations=3)
        known = ndimage.binary_erosion(known, iterations=5, border_value=1)
        full = fill(grey[..., None], known, 10)[..., 0]
        level = np.median(grey[known])
        shade = np.clip(1 + (full / level - 1) * contrast, 0.3, 1.75)
        save(name, shade[..., None] * np.array(tone, np.float32), 84)
    return build


def triton(get_map):
    colour, known = read(get_map('triton.tif'), 4096)
    known &= colour.min(axis=2) > 8
    out = soften(fill(colour, known, 16), 0.3)
    save('triton', out * np.array([1.12, 1.02, 0.98]) + 14)


def pluto(get_map):
    colour, _ = read(get_map('pluto.jpg'), 4096)
    colour = shift(colour)
    known = colour.max(axis=2) > 14
    known = ndimage.binary_opening(ndimage.binary_closing(known, iterations=4, border_value=1), iterations=4)
    save('pluto', soften(fill(colour, known, 14), 0.62) * np.array([1.06, 1.0, 0.94]))
    height, measured = elevation(get_map('pluto_dem.tif'), 4096)
    save('pluto-relief', relief(flatten_edges(shift(height), shift(measured)), 1188300), 74)


def charon(get_map):
    grey, known = read(get_map('charon.tif'), 4096, 1)
    grey = fill(grey, known, 14)[..., 0]
    latitude = np.radians(90 - (np.arange(2048) + 0.5) / 2048 * 180)[:, None]
    red = np.clip((latitude - 1.02) / 0.35, 0, 1)  # 北极是一片红褐色 (魔多斑)
    colour = tint(grey, [(0, (40, 38, 37)), (90, (112, 108, 104)), (150, (160, 156, 150)), (255, (228, 226, 222))])
    save('charon', colour * (1 - red[..., None] * np.array([0.0, 0.16, 0.26])))
    height, measured = elevation(get_map('charon_dem.tif'), 4096)
    save('charon-relief', relief(flatten_edges(height, measured), 606000), 74)


def ceres(get_map):
    grey, _ = read(get_map('ceres_color.png'), 4096, 1)
    grey = fill(grey, grey[..., 0] > 6)[..., 0]
    # 照片里自带太阳照出来的阴影, 会和按高程算的阴影打架: 只留大片的明暗, 再加上几处盐斑
    latitude = np.abs(90 - (np.arange(2048) + 0.5) / 2048 * 180)[:, None]
    flat = blur(grey, 7)
    polar = smoothstep(latitude, 38, 58)
    flat = flat * (1 - polar) + blur(grey, 50) * polar
    salt = np.clip((grey - flat - 34) * (latitude < 55), 0, 160)
    save('ceres', tint(np.clip(118 + (flat - blur(grey, 160)) * 1.3 + salt * 1.5, 0, 255), [(0, (40, 38, 37)), (118, (112, 109, 105)), (180, (170, 167, 162)), (255, (250, 250, 248))]), 86)
    height, _ = elevation(get_map('ceres_dem.tif'), 4096)
    save('ceres-relief', relief(shift(height), 470000), 72)


BODIES = {
    'earth': earth, 'venus': venus, 'moon': moon, 'mercury': mercury, 'mars': mars, 'jupiter': jupiter, 'saturn': saturn, 'rings': rings, 'uranus': uranus, 'neptune': neptune,
    'io': io_moon, 'europa': europa, 'ganymede': ganymede, 'callisto': callisto, 'titan': titan, 'triton': triton,
    'dione': saturnian('dione', (1.12, 1.1, 1.06)), 'enceladus': saturnian('enceladus', (1.42, 1.44, 1.46), 0.75, 0.2), 'iapetus': saturnian('iapetus', (1.08, 1.02, 0.94), 1.0, 0.6),
    'mimas': saturnian('mimas', (1.12, 1.1, 1.07)), 'rhea': saturnian('rhea', (1.14, 1.12, 1.07)), 'tethys': saturnian('tethys', (1.22, 1.21, 1.18)),
    'miranda': uranian('miranda', (158, 157, 153), 0.9), 'ariel': uranian('ariel', (172, 169, 163), 1.0), 'umbriel': uranian('umbriel', (112, 110, 107), 1.0),
    'titania': uranian('titania', (152, 147, 139), 0.8), 'oberon': uranian('oberon', (142, 135, 126), 0.55),
    'pluto': pluto, 'charon': charon, 'ceres': ceres,
}

if __name__ == '__main__':
    where = pathlib.Path(sys.argv[1]).resolve()
    for each in sys.argv[2:] or BODIES:
        BODIES[each](lambda name: fetch(where, name))
