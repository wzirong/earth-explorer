#!/usr/bin/env python3
"""从星系的分布算出引力让它们往哪儿流: data/flows.json, 并在 data/galaxies.json 里标出哪些属于拉尼亚凯亚

    python3 -I tools/build-flows.py <下载目录>      (先跑 tools/build-galaxies.mjs)

做法与发现拉尼亚凯亚的论文 (Tully 等 2014) 一样, 只是那篇论文从实测速度反推, 这里从星系的位置正算:

  1. 2MASS 红移巡天 (Huchra 等 2012) 的 4.3 万个星系按亮度称重; 太远的地方看不见暗星系, 按光度函数补上; 银河系挡住的一条, 从两侧搬来填
  2. 哪里星系多, 哪里引力就大。线性理论: 速度场的散度正比于密度的起伏, 用傅里叶变换解出来
  3. 比例系数由 Cosmicflows-4 (Tully 等 2023) 实测的 7,000 个星系群的速度定出: 0.40 (Carrick 等 2015 用别的数据得到 0.43)。
     检验: 算出来本星系群每秒走 510 公里, 朝银经 273° 银纬 29°; 对着宇宙微波背景实测的是 620 公里, 朝 272° 28°。方向只差一度, 大小差的那些来自更远处
  4. 减掉 8,000 万秒差距以上的整体漂移, 剩下的就是一个个流域; 从真实的星系出发顺流而下, 最后停在巨引源一带的, 属于拉尼亚凯亚

需要 numpy、scipy
"""
import json
import sys
import urllib.parse
import urllib.request
from pathlib import Path

import numpy as np
from scipy import ndimage
from scipy.spatial import cKDTree
from scipy.special import gammaincc

ROOT = Path(__file__).resolve().parent.parent
folder = Path(sys.argv[1]).resolve()
H0 = 70.0
N, BOX, REACH = 160, 640.0, 285.0  # 网格, 百万秒差距
CELL = BOX / N
SMOOTH, STREAM, DRIFT = 5.7, 8.0, 80.0  # 定比例时抹平多少 (与 Carrick 等 2015 相同, 才好比较); 画流线时; 多大范围以上算整体漂移
rad = np.radians
GALACTIC = np.array([[-0.0548755604, -0.8734370902, -0.4838350155], [0.4941094279, -0.4448296300, 0.7469822445], [-0.8676661490, -0.1980763734, 0.4559837762]])
ATTRACTOR = 65.4 * np.array([np.cos(rad(-47.75)) * np.cos(rad(202.5)), np.cos(rad(-47.75)) * np.sin(rad(202.5)), np.sin(rad(-47.75))])  # 与 js/catalog.js 一致


def table(source, columns, name, **limits):
    path = folder / f'{name}.tsv'
    if not path.exists():
        query = urllib.parse.urlencode({'-source': source, '-out': ','.join(columns), '-out.max': '60000', **limits})
        with urllib.request.urlopen(urllib.request.Request('https://vizier.cfa.harvard.edu/viz-bin/asu-tsv?' + query, headers={'User-Agent': 'Mozilla/5.0 (compatible; map-builder/1.0)'}), timeout=170) as response:
            folder.mkdir(parents=True, exist_ok=True)
            path.write_bytes(response.read())
    lines = [[cell.strip() for cell in line.split('\t')] for line in path.read_text(encoding='utf8').split('\n') if line.strip() and line[0] != '#']
    return lines[3:]


def direction(ra, dec):
    ra, dec = rad(ra), rad(dec)
    return np.stack([np.cos(dec) * np.cos(ra), np.cos(dec) * np.sin(ra), np.sin(dec)], -1)


stored = json.loads((ROOT / 'data' / 'galaxies.json').read_text(encoding='utf8'))
places = np.array(stored['xyz'], float).reshape(-1, 3) / 100
far = np.linalg.norm(places, axis=1)

# ── 1. 称重 ───────────────────────────────────────────────
rows = [row for row in table('J/ApJS/199/26/table3', ['ID', 'RAJ2000', 'DEJ2000', 'Ktmag', 'Riso', 'b/a', 'type', 'cz'], 'mrs') if row[7] and row[3]]
toward = direction(np.array([float(row[1]) for row in rows]), np.array([float(row[2]) for row in rows]))
bright, speed = np.array([float(row[3]) for row in rows]), np.array([float(row[7]) for row in rows])
pole = direction(np.array(167.942), np.array(-6.944))  # 太阳对着微波背景的运动: 每秒 370 公里
drift = 370 * toward @ pole
use = (bright < 11.75) & (speed > -500) & (speed + drift < 22000)
toward, bright, away = toward[use], bright[use], np.maximum((speed + drift)[use] / H0, 0.5)
gap, near = cKDTree(places / far[:, None]).query(toward)  # 星系团里互相绕着转的速度已经在 galaxies.json 里压掉了, 借用那边的距离
known = gap < np.maximum(rad(0.02), 0.0095 / far[near])
away = np.where(known, np.where(far[near] > 12, far[near] + drift[use] / H0, far[near]), away)

galactic = toward @ GALACTIC.T
latitude, longitude = np.degrees(np.arcsin(galactic[:, 2])), np.degrees(np.arctan2(galactic[:, 1], galactic[:, 0])) % 360
blind = np.where((longitude < 30) | (longitude > 330), 10, 5)
parts = [(toward[abs(latitude) > blind], away[abs(latitude) > blind], bright[abs(latitude) > blind])]
for side in (1, -1):
    strip = (side * latitude > blind) & (side * latitude < 2 * blind)
    b, l = rad(side * (side * latitude[strip] - blind[strip])), rad(longitude[strip])
    parts.append((np.stack([np.cos(b) * np.cos(l), np.cos(b) * np.sin(l), np.sin(b)], -1) @ GALACTIC, away[strip], bright[strip]))
toward, away, bright = (np.concatenate(values) for values in zip(*parts))

knee, slope = -23.39 + 5 * np.log10(H0 / 100), -1.09  # K 波段光度函数, Kochanek 等 2001
light = 10 ** (-0.4 * (bright - 5 * np.log10(away * 1e5) - knee))
seen = np.maximum(gammaincc(slope + 2, 10 ** (-0.4 * (11.75 - 5 * np.log10(np.maximum(away, 3) * 1e5) - knee))), 1e-3)
inside = (away > 1) & (away < REACH)
weight = light[inside] / seen[inside]
weight = np.minimum(weight, np.percentile(weight, 99.95))
grid, _ = np.histogramdd(toward[inside] * away[inside, None], bins=N, range=[[-BOX / 2, BOX / 2]] * 3, weights=weight)
axis = (np.arange(N) + 0.5) * CELL - BOX / 2
r = np.sqrt(axis[:, None, None] ** 2 + axis[None, :, None] ** 2 + axis[None, None, :] ** 2)

# ── 2. 解出速度场 ─────────────────────────────────────────
density = ndimage.gaussian_filter(np.where(r < REACH, grid / grid[r < 170].mean() - 1, 0), SMOOTH / CELL)
k = np.fft.fftfreq(N, CELL) * 2 * np.pi
waves = np.meshgrid(k, k, k, indexing='ij')
square = sum(wave ** 2 for wave in waves)
square[0, 0, 0] = 1
spectrum = np.fft.fftn(density)
spectrum[0, 0, 0] = 0
velocity = np.stack([np.real(np.fft.ifftn(1j * wave / square * spectrum)) for wave in waves], -1) * H0


def look(field, points):
    where = ((points + BOX / 2) / CELL - 0.5).T
    return np.stack([ndimage.map_coordinates(field[..., j], where, order=1, mode='nearest') for j in range(3)], -1)


# ── 3. 用实测速度定比例 ───────────────────────────────────
measured = [row for row in table('J/ApJ/944/94/table2', ['PGC', '1PGC', 'Vcmb', 'DM', 'e_DM', 'RAJ2000', 'DEJ2000'], 'cf4') if row[3] and row[2]]
group, recede, modulus, error, ra, dec = (np.array([float(row[j] or 0) for row in measured]) for j in (1, 2, 3, 4, 5, 6))
good = (recede > 1200) & (recede < 9000) & (error < 0.5) & (error > 0)
sight = direction(ra[good], dec[good])
predicted = (look(velocity, sight * recede[good, None] / H0) * sight).sum(1)
own = recede[good] * np.log(recede[good] / (75 * 10 ** ((modulus[good] - 25) / 5)))
_, index = np.unique(group[good], return_inverse=True)
w = 1 / error[good] ** 2
mean = lambda values: np.bincount(index, w * values) / np.bincount(index, w)
P, V, C, W = mean(predicted), mean(own), mean(recede[good]), np.sqrt(np.bincount(index, w)) / mean(recede[good])
(beta, _), *_ = np.linalg.lstsq(np.c_[P, C] * W[:, None], V * W, rcond=None)
home = look(velocity, np.zeros((1, 3)))[0] * beta
gal = GALACTIC @ home / np.linalg.norm(home)
print(f'比例系数 {beta:.3f} ({len(P)} 个星系群); 本星系群每秒 {np.linalg.norm(home):.0f} 公里, 朝银经 {np.degrees(np.arctan2(gal[1], gal[0])) % 360:.0f}° 银纬 {np.degrees(np.arcsin(gal[2])):.0f}°')
assert 0.35 < beta < 0.55
velocity *= beta
velocity = np.stack([ndimage.gaussian_filter(velocity[..., j], (STREAM ** 2 - SMOOTH ** 2) ** 0.5 / CELL) for j in range(3)], -1)

# ── 4. 顺流而下 ───────────────────────────────────────────
local = velocity - np.stack([ndimage.gaussian_filter(velocity[..., j], DRIFT / CELL) for j in range(3)], -1)


def follow(start, step=2.0, most=170):
    path = [start]
    for _ in range(most):
        v = look(local, path[-1])
        middle = path[-1] + step / 2 * v / np.maximum(np.linalg.norm(v, axis=1, keepdims=True), 1e-6)
        v = look(local, middle)
        size = np.linalg.norm(v, axis=1, keepdims=True)
        path.append(path[-1] + np.where(size > 8, step * v / np.maximum(size, 1e-6), 0))
    return np.stack(path, 1)


ours = np.zeros(len(places), bool)
nearby = np.flatnonzero(far < 190)
paths = follow(places[nearby])
ours[nearby] = np.linalg.norm(paths[:, -1] - ATTRACTOR, axis=1) < 60
sphere = np.linalg.norm(places - ATTRACTOR, axis=1) < 80
print(f'流向巨引源的 {ours.sum()} 个; 论文给的球里有 {sphere.sum()} 个, 两边都算的 {(ours & sphere).sum()} 个')

rng = np.random.default_rng(20140904)
chosen, taken = [], np.zeros((0, 3))
for i in rng.permutation(len(nearby)):  # 从真实的星系出发, 出发点互相隔开
    at = places[nearby[i]]
    if far[nearby[i]] > 165 or (len(taken) and np.min(np.linalg.norm(taken - at, axis=1)) < (8.5 if ours[nearby[i]] else 12.5)):
        continue
    chosen.append(i)
    taken = np.vstack([taken, at])
lengths, flat, flags = [], [], ''
for i in chosen:
    path = paths[i]
    moving = np.linalg.norm(path - path[-1], axis=1) > 4  # 快到头时在原地打转, 不要
    path = path[:max(np.count_nonzero(moving), 1)]
    if len(path) < 6:
        continue
    keep = np.unique(np.r_[np.arange(0, len(path), 4), len(path) - 1])
    lengths.append(len(keep))
    flat += np.round(path[keep] * 10).astype(int).ravel().tolist()
    flags += '1' if ours[nearby[i]] else '0'
(ROOT / 'data' / 'flows.json').write_text(json.dumps({
    'source': 'computed by tools/build-flows.py from the 2MASS Redshift Survey (linear theory, scaled to Cosmicflows-4)',
    'frame': 'equatorial J2000, 0.1 Mpc', 'beta': round(float(beta), 3), 'count': len(lengths), 'lengths': lengths, 'laniakea': flags, 'xyz': flat}, separators=(',', ':')), encoding='utf8')
stored['laniakea'] = ''.join('1' if flag else '0' for flag in ours)
(ROOT / 'data' / 'galaxies.json').write_text(json.dumps(stored, separators=(',', ':'), ensure_ascii=False), encoding='utf8')
print(f"{len(lengths)} 条流线, 其中 {flags.count('1')} 条属于拉尼亚凯亚, flows.json {(ROOT / 'data' / 'flows.json').stat().st_size // 1024} KB")
