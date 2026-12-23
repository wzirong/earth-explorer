#!/usr/bin/env python3
"""两个麦哲伦云在空间里怎么摆: 用 OGLE 的近一万颗造父变星量出来

    python3 -I tools/fit-clouds.py

造父变星越亮, 变得越慢。先从一个云里的变星拟合出“周期 → 亮度”的直线, 每颗星比直线亮多少, 就说明它比平均近多少。
把远近对着天上的位置拟合一个平面, 平面的倾角和朝向就是 js/catalog-galaxies.js 里 NEIGHBOURS 的 lmc、smc 用的数:

    大麦哲伦云  倾角 25°, 长轴方位角 149° (常用值 30°、139°, 取自恒星运动, 照片按常用值还原)
    小麦哲伦云  倾角 64°, 长轴方位角 166°, 远的那头朝西南

数据: OGLE 造父变星星表, Soszyński 等 2015 (VizieR J/AcA/65/297)。平均距离: Pietrzyński 等 2019, Graczyk 等 2020
"""
import urllib.parse
import urllib.request

import numpy as np

CLOUDS = {'lmc': (80.894, -69.756, 18.477), 'smc': (13.187, -72.829, 18.977)}  # 中心, 距离模数


def table(name):
    query = urllib.parse.urlencode({'-source': f'J/AcA/65/297/{name}', '-out.max': '20000', '-out': '**'})
    request = urllib.request.Request('https://vizier.cfa.harvard.edu/viz-bin/asu-tsv?' + query, headers={'User-Agent': 'Mozilla/5.0 (compatible; map-builder/1.0)'})
    with urllib.request.urlopen(request, timeout=60) as response:
        rows = [line.split('\t') for line in response.read().decode('utf8', 'replace').split('\n') if line.strip() and line[0] != '#']
    return [dict(zip([cell.strip() for cell in rows[0]], [cell.strip() for cell in row])) for row in rows[3:]]


def degrees(text):
    parts = [abs(float(part)) for part in text.split()]
    return (-1 if text.startswith('-') else 1) * (parts[0] + parts[1] / 60 + parts[2] / 3600)


for cloud, (ra0, dec0, modulus) in CLOUDS.items():
    place = {row['Star']: (degrees(row['RAJ2000']) * 15, degrees(row['DEJ2000'])) for row in table(cloud + 'ident')}
    stars = []
    for row in table(cloud + 'cep'):
        if row['Mode'] in ('F', '1O') and row['<Vmag>'] and row['<Imag>']:
            i, v = float(row['<Imag>']), float(row['<Vmag>'])
            stars.append((*place[row['Star']], np.log10(float(row['Per'])), i - 1.55 * (v - i), row['Mode'] == 'F'))  # 这个组合不受尘埃影响
    ra, dec, period, light, basic = np.array(stars, float).T
    offset, good = np.zeros(len(ra)), np.ones(len(ra), bool)
    for mode in (0, 1):
        # 小麦哲伦云的直线在周期 2.5 天处有个折
        for low, high in ((-9, 0.4), (0.4, 9)) if cloud == 'smc' and mode else ((-9, 9),):
            part = (basic == mode) & (period >= low) & (period < high)
            keep = part.copy()
            for _ in range(8):
                line = np.polyfit(period[keep], light[keep], 1)
                rest = light - np.polyval(line, period)
                spread = 1.4826 * np.median(abs(rest[keep] - np.median(rest[keep])))
                keep = part & (abs(rest) < 4 * spread)
            offset[part] = rest[part]
            good[part & ~keep] = False
            print(f'{cloud} {"基频" if mode else "一次谐频"}: 亮度 = {line[0]:.3f} lg周期 + {line[1]:.3f}, 散开 {spread:.3f} 等, {keep.sum()} 颗')
    distance = 10 ** ((modulus + offset + 5) / 5) / 1000  # 千秒差距
    a, d, d0 = np.radians(ra - ra0), np.radians(dec), np.radians(dec0)
    c = np.sin(d0) * np.sin(d) + np.cos(d0) * np.cos(d) * np.cos(a)
    middle = np.median(distance[good])
    east = np.cos(d) * np.sin(a) / c * middle
    north = (np.cos(d0) * np.sin(d) - np.sin(d0) * np.cos(d) * np.cos(a)) / c * middle
    keep = good.copy()
    for _ in range(6):
        plane, *_ = np.linalg.lstsq(np.c_[east, north, np.ones_like(east)][keep], (distance - middle)[keep], rcond=None)
        rest = distance - middle - np.c_[east, north, np.ones_like(east)] @ plane
        keep = good & (abs(rest) < 3 * rest[keep].std())
    tilt, far = np.degrees(np.arctan(np.hypot(*plane[:2]))), np.degrees(np.arctan2(plane[0], plane[1])) % 360
    print(f'{cloud}: {good.sum()} 颗, 平均 {middle:.1f} 千秒差距; 倾角 {tilt:.0f}°, 远的一头朝方位角 {far:.0f}°, 长轴 {(far - 90) % 180:.0f}°, 前后散开 {rest[keep].std():.1f} 千秒差距')
