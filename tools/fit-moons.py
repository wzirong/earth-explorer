"""卫星的位置: 用 NASA JPL Horizons 星历拟合出短短几行公式

    pip install numpy scipy
    python3 tools/fit-moons.py <放下载数据的目录>

在 1800–2050 年里随机取几千个时刻, 向 Horizons 要每颗卫星相对行星中心的位置, 再把它分解成若干个匀速转动的分量:

    轨道面内  x + iy = Σ A·exp(i(φ + ωt))        高出轨道面  z = Σ B·cos(ψ + νt)

一颗在进动的椭圆轨道上走的卫星只要几项就够, 互相拉扯出来的摄动再多几项。结果写进 js/moon-orbits.js,
由 test/moons.test.js 用另外一批时刻检验。
"""
import json
import pathlib
import sys
import time
import urllib.parse
import urllib.request

import numpy as np

API = 'https://ssd.jpl.nasa.gov/api/horizons_file.api'
AGENT = {'User-Agent': 'Mozilla/5.0 (compatible; map-builder/1.0)'}
START, STOP = 2378497.0, 2469807.0  # 1800-01-01 — 2049-12-31, 儒略日
J2000 = 2451545.0

# 名字: (Horizons 编号, 中心, 近似周期 (天), 最多几项, 误差降到半长轴的多少就停)
MOONS = {
    'phobos': (401, 499, 0.31891, 10, 4e-4), 'deimos': (402, 499, 1.26244, 8, 4e-4),
    'io': (501, 599, 1.769138, 12, 3e-4), 'europa': (502, 599, 3.551181, 14, 3e-4), 'ganymede': (503, 599, 7.154553, 12, 3e-4), 'callisto': (504, 599, 16.689017, 12, 3e-4),
    'mimas': (601, 699, 0.942422, 14, 6e-4), 'enceladus': (602, 699, 1.370218, 12, 5e-4), 'tethys': (603, 699, 1.887802, 12, 5e-4), 'dione': (604, 699, 2.736915, 12, 4e-4),
    'rhea': (605, 699, 4.518212, 10, 4e-4), 'titan': (606, 699, 15.945, 12, 4e-4), 'hyperion': (607, 699, 21.27661, 26, 1.5e-3), 'iapetus': (608, 699, 79.3215, 24, 8e-4),
    'miranda': (705, 799, 1.413479, 12, 5e-4), 'ariel': (701, 799, 2.520379, 10, 4e-4), 'umbriel': (702, 799, 4.144177, 12, 4e-4), 'titania': (703, 799, 8.705872, 12, 4e-4), 'oberon': (704, 799, 13.463239, 10, 4e-4),
    'triton': (801, 899, 5.876854, 8, 4e-4), 'charon': (901, 999, 6.387230, 6, 4e-4),
}


def horizons(target, centre, days, frame='ECLIPTIC'):
    """位置, 公里, 黄道坐标 (J2000)。days: 儒略日 (TDB)"""
    lines = [
        '!$$SOF', f"COMMAND='{target}'", f"CENTER='500@{centre}'", "MAKE_EPHEM='YES'", "EPHEM_TYPE='VECTORS'", "OUT_UNITS='KM-S'", f"REF_PLANE='{frame}'",
        "REF_SYSTEM='ICRF'", "VEC_TABLE='1'", "CSV_FORMAT='YES'", "VEC_LABELS='NO'", "OBJ_DATA='NO'", "TLIST_TYPE='JD'", "TIME_TYPE='TDB'", 'TLIST=',
        *[f"'{day:.6f}'" for day in days], '!$$EOF',
    ]
    body = urllib.parse.urlencode({'format': 'json', 'input': '\n'.join(lines)}).encode()
    for attempt in range(4):
        try:
            answer = json.load(urllib.request.urlopen(urllib.request.Request(API, body, AGENT), timeout=90))
            text = answer.get('result', '')
            if '$$SOE' in text:
                rows = [line.split(',') for line in text.split('$$SOE')[1].split('$$EOE')[0].strip().splitlines()]
                return np.array([[float(v) for v in (row[0], *row[2:5])] for row in rows])
            raise RuntimeError((answer.get('error') or text)[-600:])
        except Exception as error:
            if attempt == 3:
                raise
            print('  重试', str(error)[:300], flush=True)
            time.sleep(2 * (attempt + 1))


def samples(folder, name, count=6000, seed=1):
    """随机时刻的位置, 下载一次就存着"""
    target, centre = (301, 399) if name == 'moon' else MOONS[name][:2]
    path = folder / f'{name}-{count}-{seed}.npy'
    if not path.exists():
        days = np.sort(np.random.default_rng(seed).uniform(START, STOP, count))
        np.save(path, np.vstack([horizons(target, centre, part) for part in np.array_split(days, max(1, count // 2000))]))
    return np.load(path)


# ── 分解成匀速转动 ────────────────────────────────────────
def strongest(t, value, limit):
    """不均匀采样的频谱里最高的峰, 弧度/天"""
    span = t.max() - t.min()
    size = int(2 ** np.ceil(np.log2(span * limit / np.pi * 4)))
    step = 2 * span / size  # 时间轴补零到两倍长, 频率分辨率更细
    place = (t - t.min()) / step
    left = place.astype(int)
    share = place - left
    grid = np.zeros(size, complex)
    np.add.at(grid, left, value * (1 - share))
    np.add.at(grid, np.minimum(left + 1, size - 1), value * share)
    power = np.abs(np.fft.fft(grid))
    omega = 2 * np.pi * np.fft.fftfreq(size, step)
    power[np.abs(omega) > limit] = 0
    peak = omega[np.argmax(power)]
    fine = peak + np.linspace(-1, 1, 81) * np.pi / span
    return fine[np.argmax(np.abs(np.exp(-1j * np.outer(fine, t)) @ value))]


def decompose(t, value, limit, most, goal, real=False):
    """value(t) ≈ Σ c·exp(iωt)。real: 只要实部。逐项加入最强的频率, 每次都把全部系数和频率一起重新拟合"""
    omegas = np.zeros(0)
    parts = (lambda a: np.concatenate([a.real, a.imag])) if not real else (lambda a: a.real)

    def solve(w):
        waves = np.exp(1j * np.outer(t, w))
        design = np.hstack([parts(waves), parts(1j * waves)])
        c = np.linalg.lstsq(design, parts(value), rcond=None)[0]
        c = c[:len(w)] + 1j * c[len(w):]
        return c, waves, value - (waves @ c if not real else (waves @ c).real)

    left = value.astype(complex)
    while len(omegas) < most:
        w = strongest(t, left, limit)
        omegas = np.append(omegas, abs(w) if real else w)
        for _ in range(5):  # 高斯–牛顿: 频率也跟着调
            c, waves, left = solve(omegas)
            slope = waves * (1j * t[:, None]) * c
            design = np.hstack([parts(waves), parts(1j * waves), parts(slope)])
            scale = np.maximum(np.linalg.norm(design, axis=0), 1e-12)
            change = np.linalg.lstsq(design / scale, parts(left), rcond=1e-9)[0] / scale
            move = change[2 * len(omegas):]
            omegas = omegas + np.clip(move, -1 / np.ptp(t), 1 / np.ptp(t))
            if np.abs(move).max() * np.ptp(t) < 1e-4:
                break
        c, waves, left = solve(omegas)
        if np.sqrt(np.mean(np.abs(left) ** 2)) < goal:
            break
    return [(abs(k), float(np.angle(k)), float(w)) for k, w in sorted(zip(c, omegas), key=lambda pair: -abs(pair[0]))]


def fit(folder, name):
    _, _, period, most, goal = MOONS[name]
    data = samples(folder, name)
    t, xyz = data[:, 0] - J2000, data[:, 1:]
    size = float(np.sqrt((xyz ** 2).sum(axis=1)).mean())
    pole = np.linalg.svd(xyz - 0)[2][2]  # 轨道面平均的法线
    near = np.argsort(t)[:]
    later = horizons(*MOONS[name][:2], [J2000, J2000 + period / 5])[:, 1:]
    if np.dot(pole, np.cross(later[0], later[1])) < 0:
        pole = -pole
    u = np.cross([0, 0, 1], pole)
    u /= np.linalg.norm(u)
    v = np.cross(pole, u)
    limit = 2.6 * 2 * np.pi / period
    around = (xyz @ u + 1j * (xyz @ v)) / size
    bend = 0.0
    if name == 'phobos':  # 潮汐正把它往下拉, 一圈比一圈快: 黄经里有一项随时间平方增长
        steady = lambda q: abs(np.vdot(np.exp(1j * (strongest(t, around * np.exp(-1j * q * t * t), limit) * t + q * t * t)), around))
        guess = np.radians(1.27e-3) / 365.25 ** 2
        for wide in (0.05, 0.01, 0.002, 0.0004):
            guess = max(guess * (1 + np.linspace(-wide, wide, 11)), key=steady)
        bend = float(guess)
    plane = decompose(t, around * np.exp(-1j * bend * t * t), limit, most, goal * 0.75)
    tilt = decompose(t, xyz @ pole / size, limit, max(2, most // 2), goal * 0.6, real=True)
    return {'size': size, 'pole': pole, 'plane': plane, 'tilt': tilt, 'bend': bend, 'period': 2 * np.pi / abs(plane[0][2])}


def position(orbit, t):
    """与 js/moons.js 的 satellitePosition 同一个算法"""
    pole = np.array(orbit['pole'])
    u = np.cross([0, 0, 1], pole)
    u /= np.linalg.norm(u)
    v = np.cross(pole, u)
    x = sum(a * np.cos(p + w * t + orbit['bend'] * t * t) for a, p, w in orbit['plane'])
    y = sum(a * np.sin(p + w * t + orbit['bend'] * t * t) for a, p, w in orbit['plane'])
    z = sum(a * np.cos(p + w * t) for a, p, w in orbit['tilt'])
    return orbit['size'] * (np.outer(x, u) + np.outer(y, v) + np.outer(z, pole))


# ── 月球 ──────────────────────────────────────────────────
# 我们自己的月亮要准到能算日食: 用经典月球理论的四个角度 (Delaunay 角), 系数对 Horizons 拟合
def lunar_angles(T):
    """弧度: 平黄经 (J2000 黄道), 日月平角距 D, 太阳平近点角 M, 月球平近点角 M', 升交点平角距 F"""
    rows = [
        (218.3164477, 481267.88123421, -0.0015786, 1 / 538841, -1 / 65194000), (297.8501921, 445267.1114034, -0.0018819, 1 / 545868, -1 / 113065000),
        (357.5291092, 35999.0502909, -0.0001536, 1 / 24490000, 0), (134.9633964, 477198.8675055, 0.0087414, 1 / 69699, -1 / 14712000),
        (93.2720950, 483202.0175233, -0.0036539, -1 / 3526000, 1 / 863310000),
    ]
    return [np.radians(sum(c * T ** k for k, c in enumerate(row))) for row in rows]


def fit_moon(folder, terms=(46, 34, 26)):
    """返回 {drift: 平黄经的修正, lon, lat, dist: [[D, M, M', F, 系数], …]}。黄经、黄纬单位角秒, 距离公里"""
    data = samples(folder, 'moon', 10000)
    T, xyz = (data[:, 0] - J2000) / 36525, data[:, 1:]
    mean, D, M, Mp, F = lunar_angles(T)
    E = 1 - 0.002516 * T - 0.0000074 * T ** 2
    dist = np.linalg.norm(xyz, axis=1)
    lat = np.degrees(np.arcsin(xyz[:, 2] / dist)) * 3600
    lon = np.degrees(np.angle(np.exp(1j * (np.arctan2(xyz[:, 1], xyz[:, 0]) - mean)))) * 3600
    grid = [(d, m, mp, f) for d in range(-4, 5) for m in range(-2, 3) for mp in range(-4, 5) for f in range(-3, 4) if (d, m, mp, f) > (0, 0, 0, 0) and abs(d) + abs(m) + abs(mp) + abs(f) <= 7]
    out = {}
    for name, value, kind, most in (('lon', lon, np.sin, terms[0]), ('lat', lat, np.sin, terms[1]), ('dist', dist, np.cos, terms[2])):
        odd = 1 if name == 'lat' else 0
        names = [g for g in grid if abs(g[3]) % 2 == odd]
        waves = np.stack([kind(d * D + m * M + mp * Mp + f * F) * E ** abs(m) for d, m, mp, f in names], axis=1)
        L = mean  # 黄道面本身在缓慢转动, 岁差: 固定用 J2000 黄道时, 黄纬里会多出随时间增长的一小项
        slow = [np.ones_like(T), T, T ** 2] if name != 'lat' else [T * np.sin(L), T * np.cos(L)]
        chosen, left = [], value.copy()
        while len(chosen) < most:  # 一次挑一批最显著的, 再全部一起重新拟合
            power = np.abs(waves.T @ left)
            power[chosen] = 0
            chosen += [int(k) for k in np.argsort(-power)[:max(1, min(3, most - len(chosen)))]]
            design = np.hstack([waves[:, chosen], np.stack(slow, axis=1)])
            c = np.linalg.lstsq(design, value, rcond=None)[0]
            left = value - design @ c
        rows = sorted(([*names[k], round(float(v), 2)] for k, v in zip(chosen, c)), key=lambda row: -abs(row[4]))
        out[name] = {'terms': rows, 'slow': [round(float(v), 3) for v in c[len(chosen):]]}
        print(f'  月球 {name}: {len(rows)} 项, 剩余均方根 {np.sqrt(np.mean(left ** 2)):.1f} {"公里" if name == "dist" else "角秒"}')
    return out


def write_module(folder):
    """把拟合结果写成 js/moon-orbits.js"""
    number = lambda v, digits: f'{v:.{digits}g}' if abs(v) < 1e-4 or abs(v) >= 1e5 else f'{round(v, digits)}'
    lines = [
        '// 由 tools/fit-moons.py 对 NASA JPL Horizons 星历 (1800–2050 年) 拟合生成, 不要手改。怎么用见 moons.js', '',
        '// 每颗卫星: size 平均轨道半径 (公里), pole 轨道面法线 (黄道坐标), plane 面内各分量 [振幅, 相位, 每天转过的弧度], tilt 垂直方向的分量',
        'export const SATELLITES = {',
    ]
    for name in MOONS:
        orbit = json.loads((folder / f'{name}.json').read_text())
        rows = lambda key: ', '.join(f"[{number(a, 5)}, {round(p, 4)}, {round(w, 10)}]" for a, p, w in orbit[key])
        bend = f" bend: {orbit['bend']:.6g}," if orbit['bend'] else ''
        lines.append(f"  {name}: {{ size: {round(orbit['size'])}, pole: [{', '.join(str(round(v, 6)) for v in orbit['pole'])}],{bend}")
        lines.append(f"    plane: [{rows('plane')}],")
        lines.append(f"    tilt: [{rows('tilt')}] }},")
    moon = json.loads((folder / 'moon.json').read_text())
    lines += ['};', '', "// 月球: 每行 [D, M, M', F 的倍数, 系数]。黄经、黄纬单位角秒 (正弦), 距离公里 (余弦); slow 是随时间缓慢变化的部分", 'export const LUNAR = {']
    for key in ('lon', 'lat', 'dist'):
        lines.append(f"  {key}: {{ slow: {json.dumps(moon[key]['slow'])}, terms: [")
        rows = [json.dumps(row) for row in moon[key]['terms'] if abs(row[4]) >= 1]
        lines += ['    ' + ', '.join(rows[k:k + 6]) + ',' for k in range(0, len(rows), 6)]
        lines.append('  ] },')
    lines += ['};', '']
    (pathlib.Path(__file__).resolve().parent.parent / 'js' / 'moon-orbits.js').write_text('\n'.join(lines), encoding='utf8')


if __name__ == '__main__':
    where = pathlib.Path(sys.argv[1]).resolve()
    where.mkdir(parents=True, exist_ok=True)
    for name in sys.argv[2:] or [*MOONS, 'moon']:
        if name == 'moon':
            (where / 'moon.json').write_text(json.dumps(fit_moon(where)))
            continue
        began = time.time()
        orbit = fit(where, name)
        fresh = samples(where, name, 400, 77)
        off = np.linalg.norm(position(orbit, fresh[:, 0] - J2000) - fresh[:, 1:], axis=1) / orbit['size']
        print(f"{name:10} a={orbit['size']:.0f} P={orbit['period']:.5f} 项数 {len(orbit['plane'])}+{len(orbit['tilt'])}  误差 (半长轴的比例) 中位 {np.median(off):.1e} 最大 {off.max():.1e}  {time.time() - began:.0f}s", flush=True)
        (where / f'{name}.json').write_text(json.dumps({**orbit, 'pole': list(orbit['pole'])}))
    if len(sys.argv) == 2:
        write_module(where)
