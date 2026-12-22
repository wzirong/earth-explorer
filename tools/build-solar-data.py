"""小天体和探测器的位置: 从 NASA JPL 取数, 写成页面用的小文件

    pip install numpy scipy
    python3 tools/build-solar-data.py

输出:
    data/small_bodies.json   矮行星、小行星、哈雷彗星的轨道根数 (1800–2050 年每五年一组), 探测器和星际来客的航迹
    data/asteroids.bin       小行星带、特洛伊群、柯伊伯带等两万颗已编号的小天体, 每颗 16 字节, 格式见 js/small-bodies.js

来源: JPL Horizons (https://ssd.jpl.nasa.gov/horizons/) 和 Small-Body Database (https://ssd-api.jpl.nasa.gov/doc/sbdb_query.html)
"""
import importlib.util
import json
import pathlib
import sys
import time
import urllib.parse
import urllib.request

import numpy as np

HERE = pathlib.Path(__file__).resolve().parent
OUT = HERE.parent / 'data'
sys.dont_write_bytecode = True
spec = importlib.util.spec_from_file_location('fit_moons', HERE / 'fit-moons.py')
moons = importlib.util.module_from_spec(spec)
spec.loader.exec_module(moons)
J2000, RAD = moons.J2000, np.pi / 180

# 名字: (Horizons 编号, 绕谁算)。远处的天体绕太阳系质心算, 根数才稳定: 太阳自己也被木星带着晃
BODIES = {
    'ceres': ('1;', 10), 'vesta': ('4;', 10), 'eros': ('433;', 10), 'bennu': ('101955;', 10), 'itokawa': ('25143;', 10), 'halley': ('DES=1P;CAP;NOFRAG', 10),
    'haumea': ('136108;', 0), 'makemake': ('136472;', 0), 'eris': ('136199;', 0), 'sedna': ('90377;', 0), 'arrokoth': ('486958;', 0),
}
# 名字: (编号, 从哪天起 (儒略日))
PATHS = {
    'voyager1': ('-31', 2443392.2), 'voyager2': ('-32', 2443376.2), 'pioneer10': ('-23', 2441379.7), 'pioneer11': ('-24', 2441778.7), 'newhorizons': ('-98', 2453755.5),
    'atlas3i': ('DES=C/2025 N1;', 2459580.5), 'oumuamua': ('DES=1I;', 2457023.5),
}
# 帕克探测器: 两次飞掠金星之间走的是椭圆, 每段一组根数。[从哪天起, 取根数的日子]
PARKER = [('2018-08-13', '2018-09-15'), ('2018-10-04', '2019-05-01'), ('2019-12-27', '2020-04-01'), ('2020-07-12', '2020-11-01'), ('2021-02-21', '2021-06-01'),
          ('2021-10-17', '2022-09-01'), ('2023-08-22', '2024-04-01'), ('2024-11-07', '2026-07-01')]


def ask(target, centre, days=None, kind='VECTORS', **more):
    """向 Horizons 要一张表 → 数字数组, 第一列是儒略日 (TDB)。长度单位天文单位, 时间单位天"""
    lines = ['!$$SOF', f"COMMAND='{target}'", f"CENTER='500@{centre}'", "MAKE_EPHEM='YES'", f"EPHEM_TYPE='{kind}'", "OUT_UNITS='AU-D'", "REF_PLANE='ECLIPTIC'", "REF_SYSTEM='ICRF'",
             "CSV_FORMAT='YES'", "VEC_TABLE='2'", "OBJ_DATA='NO'", "TIME_TYPE='TDB'", *[f"{key}='{value}'" for key, value in more.items()]]
    if days is not None:
        lines += ["TLIST_TYPE='JD'", 'TLIST=', *[f"'{day:.6f}'" for day in days]]
    body = urllib.parse.urlencode({'format': 'json', 'input': '\n'.join([*lines, '!$$EOF'])}).encode()
    for attempt in range(4):
        try:
            text = json.load(urllib.request.urlopen(urllib.request.Request(moons.API, body, moons.AGENT), timeout=90)).get('result', '')
            if '$$SOE' not in text:
                raise RuntimeError(text[-400:])
            rows = [row.split(',') for row in text.split('$$SOE')[1].split('$$EOE')[0].strip().splitlines()]
            return np.array([[float(row[0]), *[float(v) for v in row[2:] if v.strip()]] for row in rows])
        except Exception as error:
            if attempt == 3:
                raise
            print('  重试', str(error)[:200], flush=True)
            time.sleep(2 + 2 * attempt)


def elements(rows):
    """Horizons 的根数表 → [半长轴, 偏心率, 倾角, 升交点黄经, 近日点幅角, 平近点角], 角度用度"""
    # 列: 日期, EC, QR, IN, OM, W, Tp, N, MA, TA, A, AD, PR
    return np.stack([rows[:, 10], rows[:, 1], rows[:, 3], rows[:, 4], rows[:, 5], rows[:, 8]], axis=1)


def kepler(row):
    """根数 → 位置"""
    a, e, i, node, peri, M = row[..., 0], row[..., 1], *(row[..., k] * RAD for k in range(2, 6))
    M = np.mod(M, 2 * np.pi)
    E = np.where(e > 0.8, np.pi, M + e * np.sin(M))
    for _ in range(60):
        E = E - np.clip((E - e * np.sin(E) - M) / (1 - e * np.cos(E)), -1, 1)
    x, y = a * (np.cos(E) - e), a * np.sqrt(1 - e * e) * np.sin(E)
    cw, sw, cn, sn, ci, si = np.cos(peri), np.sin(peri), np.cos(node), np.sin(node), np.cos(i), np.sin(i)
    return np.stack([(cw * cn - sw * sn * ci) * x + (-sw * cn - cw * sn * ci) * y, (cw * sn + sw * cn * ci) * x + (-sw * sn + cw * cn * ci) * y, sw * si * x + cw * si * y], axis=-1)


STEP = 1826.25  # 五年
SINCE = {'bennu': 21, 'itokawa': 21}  # 贝努、糸川只推算到 1900 年: 离地球太近, 再早就算不准了


def body_tables():
    every = np.arange(moons.START, moons.STOP + STEP, STEP)
    out = {}
    for name, (target, centre) in BODIES.items():
        days = every[SINCE.get(name, 0):]
        table = elements(ask(target, centre, days, 'ELEMENTS'))
        for k in (3, 4, 5):  # 角度首尾接起来, 才能在两组之间插值
            table[:, k] = np.degrees(np.unwrap(np.radians(table[:, k])))
        speed = 0.9856076686 / table[:, 0] ** 1.5  # 度/天
        for k in range(1, len(table)):  # 平近点角: 五年里转了好几圈, 按平均速度补上整圈
            guess = table[k - 1, 5] + (speed[k - 1] + speed[k]) / 2 * STEP
            table[k, 5] += 360 * np.round((guess - table[k, 5]) / 360)
        check = np.sort(np.random.default_rng(5).uniform(days[0], moons.STOP, 200))
        true = ask(target, centre, check)[:, 1:4]
        at = (check - days[0]) / STEP
        left = np.minimum(at.astype(int), len(days) - 2)
        got = kepler(table[left] + (table[left + 1] - table[left]) * (at - left)[:, None])
        off = np.linalg.norm(got - true, axis=1) / np.linalg.norm(true, axis=1) / RAD
        print(f'{name:10} {len(table)} 组根数, 方向误差 中位 {np.median(off):.3f}° 最大 {off.max():.2f}°', flush=True)
        out[name] = {'from': float(days[0]), 'rows': [[round(float(v), d) for v, d in zip(row, (6, 7, 4, 4, 4, 4))] for row in table]}
    return out


def path_tables():
    out = {}
    for name, (target, start) in PATHS.items():
        # 每天一个点取回来, 再挑出尽量少的点: 相邻两点之间用位置和速度做三次插值, 误差不超过万分之三天文单位
        end = moons.STOP
        early = ask(target, 10, START_TIME=f'JD{start + 1:.1f}', STOP_TIME=f'JD{min(start + 4000, end):.1f}', STEP_SIZE='1d')
        late = ask(target, 10, START_TIME=f'JD{start + 4001:.1f}', STOP_TIME=f'JD{end:.1f}', STEP_SIZE='10d')
        table = np.vstack([early, late])
        t, p, v = table[:, 0], table[:, 1:4], table[:, 4:7]
        keep, k = [0], 0
        while k < len(t) - 1:
            low, high = k + 1, len(t) - 1
            def error(j):
                h = t[j] - t[k]
                s = ((t[k:j + 1] - t[k]) / h)[:, None]
                got = (1 + 2 * s) * (1 - s) ** 2 * p[k] + s * (1 - s) ** 2 * h * v[k] + s * s * (3 - 2 * s) * p[j] + s * s * (s - 1) * h * v[j]
                return np.linalg.norm(got - p[k:j + 1], axis=1).max()
            reach = 1
            while k + reach < len(t) - 1 and error(min(k + reach, len(t) - 1)) < 3e-4:
                reach *= 2
            low, high = k + max(1, reach // 2), min(k + reach, len(t) - 1)
            while low < high:
                middle = (low + high + 1) // 2
                if error(middle) < 3e-4:
                    low = middle
                else:
                    high = middle - 1
            k = low
            keep.append(k)
        out[name] = [[round(float(t[k]), 1), *[round(float(x), 5) for x in p[k]], *[round(float(x), 8) for x in v[k]]] for k in keep]
        print(f'{name:12} {len(t)} 个点 → {len(keep)} 个', flush=True)
    return out


def webb_orbit():
    """韦布绕日地第二拉格朗日点转: 在跟着地球走的坐标里 (x 背向太阳, z 朝黄道北), 分解成几个周期"""
    days = np.arange(2459640.5, 2463200.5, 2.0)
    craft, earth = ask('-170', 10, days)[:, 1:4], ask('399', 10, days)[:, 1:4]
    x = earth / np.linalg.norm(earth, axis=1)[:, None]
    z = np.array([0, 0, 1.0]) - x * x[:, 2:3]
    z /= np.linalg.norm(z, axis=1)[:, None]
    y = np.cross(z, x)
    offset = craft - earth
    out = {}
    for key, axis in (('x', x), ('y', y), ('z', z)):
        value = (offset * axis).sum(axis=1)
        mean = float(value.mean())
        waves = moons.decompose(days - J2000, value - mean, 0.12, 8, 4e-5, real=True)
        left = value - mean - sum(a * np.cos(p + w * (days - J2000)) for a, p, w in waves)
        print(f'webb {key}: 平均 {mean:.5f}, {len(waves)} 项, 剩余 {np.std(left) * 1.496e8:.0f} 公里', flush=True)
        out[key] = [round(mean, 7), [[round(a, 7), round(p, 4), round(w, 8)] for a, p, w in waves]]
    return out


def parker_legs():
    to_day = lambda text: 2440587.5 + np.datetime64(text).astype('datetime64[D]').astype(int)
    table = elements(ask('-96', 10, [to_day(day) for _, day in PARKER], 'ELEMENTS'))
    return [[to_day(since), to_day(day), *[round(float(v), d) for v, d in zip(row, (6, 6, 4, 4, 4, 4))]] for (since, day), row in zip(PARKER, table)]


# ── 小行星带、特洛伊群、柯伊伯带 ──────────────────────────
EPOCH = 2461400.5  # 2026-12-26: 所有天体的平近点角都换算到这一天
# 轨道类别: (代号, 绝对星等比多少亮, 在文件里的编号)
CLASSES = [('MBA', 13.0, 0), ('IMB', 14.5, 0), ('OMB', 13.0, 0), ('TJN', 13.6, 1), ('TNO', 99, 2), ('CEN', 99, 2), ('AMO', 18.0, 3), ('APO', 18.5, 3), ('ATE', 19.0, 3), ('MCA', 14.0, 3)]


def belts():
    rows = []
    for name, bright, group in CLASSES:
        limits = {'AND': [f'H|LT|{bright}', 'e|LT|0.97']}
        address = 'https://ssd-api.jpl.nasa.gov/sbdb_query.api?' + urllib.parse.urlencode({'fields': 'epoch,a,e,i,om,w,ma,H', 'sb-class': name, 'sb-cdata': json.dumps(limits), 'full-prec': '0'})
        answer = json.load(urllib.request.urlopen(urllib.request.Request(address, headers=moons.AGENT), timeout=90))
        got = [[float(v) for v in row] + [group] for row in answer.get('data', []) if all(v is not None for v in row)]
        print(name, len(got), flush=True)
        rows += got
    table = np.array(rows)
    epoch, a, e, i, node, peri, M, H, group = table.T
    speed = 0.9856076686 / a ** 1.5
    M = np.mod(M + speed * (EPOCH - epoch), 360)
    order = np.lexsort((H, group))
    pack = np.zeros(len(table), dtype=[('v', '<u2', 8)])
    turn = lambda angle: np.round(np.mod(angle, 360) / 360 * 65536).astype(np.int64) % 65536
    pack['v'] = np.stack([np.round(np.log(np.clip(a, 0.5, 3000) / 0.5) / np.log(6000) * 65535).astype(int), np.round(e * 65535).astype(int), np.round(i / 180 * 65535).astype(int),
                          turn(node), turn(peri), turn(M), np.round(np.clip(H + 2, 0, 32) / 32 * 65535).astype(int), group.astype(int)], axis=1)[:, :]
    (OUT / 'asteroids.bin').write_bytes(pack[order].tobytes())
    print('asteroids.bin', len(table), '颗', (OUT / 'asteroids.bin').stat().st_size // 1024, 'KB', np.bincount(group.astype(int)))


if __name__ == '__main__':
    what = sys.argv[1:] or ['belts', 'bodies']
    if 'belts' in what:
        belts()
    if 'bodies' in what:
        data = {'step': STEP, 'bodies': body_tables(), 'paths': path_tables(), 'webb': webb_orbit(), 'parker': parker_legs(), 'epoch': EPOCH}
        (OUT / 'small_bodies.json').write_text(json.dumps(data, separators=(',', ':')))
        print('small_bodies.json', (OUT / 'small_bodies.json').stat().st_size // 1024, 'KB')
