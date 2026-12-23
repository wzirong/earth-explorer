#!/usr/bin/env python3
"""DESI 巡天的一片切片: data/desi.bin

    python3 -I tools/build-desi.py <下载目录>

暗能量光谱仪 DESI 第一次公开的数据 (DR1, 2025, CC BY 4.0) 量了近一千万个星系和类星体的距离。全画出来只是一团雾,
所以沿天赤道切一片, 厚度处处一样 (近处两千万秒差距, 远处星系稀, 切厚一些), 星系排成的丝和墙就看得出来了。

每个点 7 个字节: 赤经 (0–65535 → 0–360°, 小端), 赤纬 (0–65535 → −10° – 10°), 共动距离 (0.2 百万秒差距), 种类 × 16 + 有多挤 (0–9)
种类: 0 亮星系, 1 发红的大星系, 2 正在造星的星系, 3 类星体。由近到远排好, 页面可以边下载边画
下载约 1 GB。需要 numpy、scipy、astropy 和 node (距离与页面用同一个公式)
"""
import json
import subprocess
import sys
import urllib.request
from pathlib import Path

import numpy as np
from astropy.io import fits
from scipy.spatial import cKDTree

ROOT = Path(__file__).resolve().parent.parent
SITE = 'https://data.desi.lbl.gov/public/dr1/survey/catalogs/dr1/LSS/iron/LSScats/v1.5'
folder = Path(sys.argv[1]).resolve()
MIDDLE = 0.5  # 切片的赤纬
SAMPLES = [('BGS_BRIGHT', 10, 82000), ('LRG', 20, 46000), ('ELG_LOPnotqso', 20, 24000), ('QSO', 120, 20000)]  # 名称, 半个厚度, 最多画多少

script = f"import {{ comovingDistance }} from {json.dumps((ROOT / 'js' / 'astro.js').as_uri())}; process.stdout.write(JSON.stringify(Array.from({{ length: 1001 }}, (_, i) => comovingDistance(i / 200 + 1e-9) * 306.601)))"
table = np.array(json.loads(subprocess.run(['node', '--input-type=module', '-e', script], capture_output=True, text=True, check=True).stdout))
rng = np.random.default_rng(20250319)

chosen = []
for kind, (name, half, most) in enumerate(SAMPLES):
    parts = []
    for cap in ('NGC', 'SGC'):
        path = folder / f'{name}_{cap}.fits'
        if not path.exists():
            folder.mkdir(parents=True, exist_ok=True)
            urllib.request.urlretrieve(f'{SITE}/{name}_{cap}_clustering.dat.fits', path)
        with fits.open(path, memmap=True) as file:
            rows = file[1].data
            parts.append(np.stack([np.array(rows[column], float) for column in ('RA', 'DEC', 'Z')], 1))
    ra, dec, z = np.concatenate(parts).T
    far = np.interp(z, np.arange(1001) / 200, table)
    ok = (np.abs(far * np.sin(np.radians(dec - MIDDLE))) < half) & (np.abs(dec - MIDDLE) < 9) & (far > 40)
    ra, dec, far = ra[ok], dec[ok], far[ok]
    at = far[:, None] * np.stack([np.cos(np.radians(dec)) * np.cos(np.radians(ra)), np.cos(np.radians(dec)) * np.sin(np.radians(ra)), np.sin(np.radians(dec))], 1)
    gap = np.log(cKDTree(at).query(at, k=7)[0][:, 6])
    order = np.argsort(far)
    crowd = np.zeros(len(far), int)
    for start in range(0, len(order), 1500):  # 只与离我们差不多远的比: 越远看到的越稀
        block = order[start:start + 1500]
        crowd[block] = np.minimum(9, np.argsort(np.argsort(-gap[block])) * 10 // len(block))
    take = rng.permutation(len(far))[:most]
    print(f'{name}: 切片里 {len(far)} 个, 画 {len(take)} 个, {far[take].min():.0f}–{far[take].max():.0f} 百万秒差距')
    chosen.append(np.stack([ra[take], dec[take], far[take], kind * 16 + crowd[take]], 1))

points = np.concatenate(chosen)
points = points[np.argsort(points[:, 2])]
record = np.zeros(len(points), dtype=[('ra', '<u2'), ('dec', '<u2'), ('far', '<u2'), ('kind', 'u1')])
record['ra'] = np.round(points[:, 0] / 360 * 65536) % 65536
record['dec'] = np.round((points[:, 1] + 10) / 20 * 65535)
record['far'] = np.round(np.minimum(points[:, 2], 13000) * 5)
record['kind'] = points[:, 3]
(ROOT / 'data' / 'desi.bin').write_bytes(record.tobytes())
print(f'{len(points)} 个点, desi.bin {record.nbytes // 1024} KB')
