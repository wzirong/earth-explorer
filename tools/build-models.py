"""小天体和探测器的三维模型: 把 NASA 公开的 GLB 摆正方向、压小

    pip install numpy pillow DracoPy
    python3 tools/build-models.py <放原始模型的目录> [名字...]

原始模型来自 https://science.nasa.gov/3d-resources/ (公有领域), 目录里没有就自动下载。
输出 models/<名字>.glb: 仍是标准的 glTF 2.0, 坐标压成 16 位、贴图压成 WebP, 每种材质一个网格。
坐标约定与 js/globe.js 相同: x 指向本初子午线, y 指向北极, z 指向西经 90°; 长度以 catalog 里的 radius 为 1。
探测器: y 轴指向天线对着的方向 (地球)。
"""
import io
import json
import pathlib
import struct
import sys
import urllib.request

import numpy as np
from PIL import Image

OUT = pathlib.Path(__file__).resolve().parent.parent / 'models'
NASA = 'https://assets.science.nasa.gov/content/dam/science/'
SOLAR = NASA + 'psd/solar/2023/09/'
AXES = {'x': (1, 0, 0), 'y': (0, 1, 0), 'z': (0, 0, 1)}

MARS, SHIPS = NASA + 'psd/mars/resources/gltf_files/', NASA + 'cds/3d/resources/model/'

# pole、prime: 原模型里北极 (探测器: 天线) 和本初子午线各是哪根轴; west: 还要绕北极往西转多少度
# unit: 小天体的一个单位是多少公里; span: 探测器从机身到最远处多少公里; radius: catalog 里的半径 (公里)
# side: 贴图边长; tint: 原贴图是黑白的, 乘上实测的色调; faces: 最多留多少个三角形
MODELS = {
    'phobos': dict(url=MARS + '24878_Phobos_1_1000.glb', pole='y', prime='z', unit=1, radius=11.08),
    'deimos': dict(url=MARS + '24879_Deimos_1_1000.glb', pole='-z', prime='-x', unit=1, radius=6.2),
    'hyperion': dict(url=SOLAR + 'h/Hyperion_1_1000.glb', pole='z', prime='y', unit=1, radius=135),
    'vesta': dict(url=SOLAR + 'v/Vesta_1_100.glb', pole='y', prime='x', west=6, unit=0.1, radius=262.7, side=2048, tint=(1.45, 1.38, 1.28)),
    'eros': dict(url=SOLAR + 'e/Eros_1_10.glb', pole='z', prime='x', unit=0.01, radius=8.42, tint=(1.05, 0.84, 0.62)),
    'bennu': dict(url=SOLAR + 'b/Bennu_1_1.glb', pole='y', prime='x', unit=0.001, radius=0.245, tint=(0.72, 0.73, 0.76)),
    'itokawa': dict(url=SOLAR + 'i/Itokawa_1_1.glb', pole='y', prime='x', unit=0.001, radius=0.165, tint=(2.3, 2.05, 1.75)),
    'arrokoth': dict(url=SOLAR + 'a/Arrokoth.glb', pole='-z', prime='x', unit=36 / 2975, radius=9.1, side=512, tint=(1.0, 0.52, 0.34)),
    'voyager': dict(url=SOLAR + 'v/Voyager.glb', pole='y', prime='x', span=0.0102, radius=0.0035),
    'newhorizons': dict(url=SOLAR + 'n/New_Horizons.glb', pole='y', prime='x', span=0.0022, radius=0.0014),
    'pioneer': dict(url=SHIPS + 'pioneer-10/Pioneer%2010.glb', pole='-z', prime='x', span=0.0041, radius=0.0022, side=512),
    'webb': dict(url=SHIPS + 'james-webb-space-telescope-(b)/James%20Webb%20Space%20Telescope%20(B).glb', pole='y', prime='x', span=0.0125, radius=0.0106, faces=24000),
    'parker': dict(url=SOLAR + 'p/s/PSP.glb', pole='y', prime='x', span=0.0024, radius=0.0016, side=512),
}
TYPES = {5120: np.int8, 5121: np.uint8, 5122: np.int16, 5123: np.uint16, 5125: np.uint32, 5126: np.float32}
SIZES = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4}


def unpack(data):
    size, = struct.unpack('<I', data[12:16])
    return json.loads(data[20:20 + size]), data[28 + size:]


def node_matrix(node):
    if 'matrix' in node:
        return np.array(node['matrix'], float).reshape(4, 4).T
    x, y, z, w = node.get('rotation', (0, 0, 0, 1))
    turn = np.array([[1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)], [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)], [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]])
    out = np.eye(4)
    out[:3, :3] = turn * np.array(node.get('scale', (1, 1, 1)))
    out[:3, 3] = node.get('translation', (0, 0, 0))
    return out


def read(data):
    """GLB → [(材质编号, 顶点, 法线, 贴图坐标, 三角形)], 以及材质和图片"""
    info, body = unpack(data)

    def view(i):
        v = info['bufferViews'][i]
        start = v.get('byteOffset', 0)
        return body[start:start + v['byteLength']]

    def accessor(i):
        a = info['accessors'][i]
        kind, width = np.dtype(TYPES[a['componentType']]), SIZES[a['type']]
        v = info['bufferViews'][a['bufferView']]
        stride = v.get('byteStride') or kind.itemsize * width
        start = v.get('byteOffset', 0) + a.get('byteOffset', 0)
        raw = np.frombuffer(body, np.uint8, (a['count'] - 1) * stride + kind.itemsize * width, start)
        return raw[np.arange(a['count'])[:, None] * stride + np.arange(kind.itemsize * width)].copy().view(kind).reshape(a['count'], width)

    parts = []

    def walk(i, above):
        node = info['nodes'][i]
        matrix = above @ node_matrix(node)
        for p in info['meshes'][node['mesh']]['primitives'] if 'mesh' in node else []:
            packed = p.get('extensions', {}).get('KHR_draco_mesh_compression')
            if packed:
                import DracoPy
                mesh = DracoPy.decode(view(packed['bufferView']))
                points, faces = np.array(mesh.points, float), np.array(mesh.faces)
                normals = np.array(mesh.normals, float) if len(mesh.normals) else None
                uv = np.array(mesh.tex_coord, float) if mesh.tex_coord is not None and len(mesh.tex_coord) else None
            else:
                points, faces = accessor(p['attributes']['POSITION']).astype(float), accessor(p['indices']).reshape(-1, 3)
                normals = accessor(p['attributes']['NORMAL']).astype(float) if 'NORMAL' in p['attributes'] else None
                uv = accessor(p['attributes']['TEXCOORD_0']).astype(float) if 'TEXCOORD_0' in p['attributes'] else None
            if normals is None:
                normals = np.zeros_like(points)
                flat = np.cross(points[faces[:, 1]] - points[faces[:, 0]], points[faces[:, 2]] - points[faces[:, 0]])
                for c in range(3):
                    np.add.at(normals, faces[:, c], flat)
            points = points @ matrix[:3, :3].T + matrix[:3, 3]
            normals = normals @ np.linalg.inv(matrix[:3, :3])
            parts.append((p.get('material', 0), points, normals, np.zeros((len(points), 2)) if uv is None else uv, faces.astype(np.uint32)))
        for child in node.get('children', []):
            walk(child, matrix)

    for root in info['scenes'][info.get('scene', 0)]['nodes']:
        walk(root, np.eye(4))
    pictures = [Image.open(io.BytesIO(view(i['bufferView']))) if 'bufferView' in i else None for i in info.get('images', [])]
    return parts, info, pictures


def build(folder, name):
    how = {'west': 0, 'side': 1024, 'tint': (1, 1, 1), 'faces': None, **MODELS[name]}
    side, radius = how['side'], how['radius']
    path = folder / f'{name}.glb'
    if not path.exists():
        path.write_bytes(urllib.request.urlopen(urllib.request.Request(how['url'], headers={'User-Agent': 'Mozilla/5.0 (compatible; map-builder/1.0)'}), timeout=120).read())
    parts, info, pictures = read(path.read_bytes())
    axis = lambda text: np.array(AXES[text[-1]], float) * (-1 if text[0] == '-' else 1)
    y, x = axis(how['pole']), axis(how['prime'])
    turn = np.stack([x, y, np.cross(x, y)])  # 三行是新坐标轴在原模型里的方向
    a = np.radians(how['west'])
    turn = np.array([[np.cos(a), 0, np.sin(a)], [0, 1, 0], [-np.sin(a), 0, np.cos(a)]]) @ turn
    every = np.vstack([p[1] for p in parts]) @ turn.T
    if 'span' in how:  # 探测器: 机身居中 (顶点最密的地方), 长长的支架伸出去
        middle = np.median(every, axis=0)
        scale = how['span'] / np.linalg.norm(every - middle, axis=1).max() / radius
    else:
        middle, scale = np.zeros(3), how['unit'] / radius
    reach = float(np.abs((every - middle) * scale).max())

    blob, views, accessors, meshes, nodes, materials, textures, images = bytearray(), [], [], [], [], [], [], []

    def store(array, target=None, stride=None):
        while len(blob) % 4:
            blob.append(0)
        views.append({'buffer': 0, 'byteOffset': len(blob), 'byteLength': array.nbytes if hasattr(array, 'nbytes') else len(array), **({'byteStride': stride} if stride else {}), **({'target': target} if target else {})})
        blob.extend(array.tobytes() if hasattr(array, 'tobytes') else array)
        return len(views) - 1

    def picture(index, limit, clear=False):
        source = info['textures'][index]
        where = source.get('extensions', {}).get('EXT_texture_webp', source).get('source')
        image = pictures[where].convert('RGBA' if clear else 'RGB')
        if max(image.size) > limit:
            image = image.resize([max(1, round(v * limit / max(image.size))) for v in image.size], Image.LANCZOS)
        out = io.BytesIO()
        image.save(out, 'WEBP', quality=82, method=6)
        images.append({'bufferView': store(out.getvalue()), 'mimeType': 'image/webp'})
        textures.append({'extensions': {'EXT_texture_webp': {'source': len(images) - 1}}})
        return {'index': len(textures) - 1}

    count = 0
    for material in sorted({p[0] for p in parts}):
        mine = [p for p in parts if p[0] == material]
        start, faces = 0, []
        for _, points, _, _, face in mine:
            faces.append(face + start)
            start += len(points)
        points = (np.vstack([p[1] for p in mine]) @ turn.T - middle) * scale / reach
        normals = np.vstack([p[2] for p in mine]) @ turn.T
        normals /= np.maximum(np.linalg.norm(normals, axis=1, keepdims=True), 1e-9)
        uv = np.vstack([p[3] for p in mine])
        faces = np.vstack(faces)
        share = how['faces'] and how['faces'] / sum(len(p[4]) for p in parts)
        tone = info['materials'][material].get('pbrMetallicRoughness', {}).get('baseColorFactor', [1, 1, 1, 1])
        if share and share < 1 and len(faces) > 1500 and tone[0] < 1.3 * tone[2]:  # 太细的模型减面 (只用在纯色的材质上); 金色的镜面不动, 一减就缺角
            import fast_simplification
            whole, where = np.unique(np.round(points, 5), axis=0, return_inverse=True)
            points, faces = fast_simplification.simplify(whole.astype(np.float32), where.reshape(-1)[faces].astype(np.int32), 1 - share)
            points, faces = points[faces].reshape(-1, 3).astype(float), np.arange(faces.size).reshape(-1, 3)
            normals = np.repeat(np.cross(points[1::3] - points[::3], points[2::3] - points[::3]), 3, axis=0)
            normals /= np.maximum(np.linalg.norm(normals, axis=1, keepdims=True), 1e-12)
            uv = np.zeros((len(points), 2))
            rows, first, where = np.unique(np.round(np.hstack([points * 32767, normals * 127])), axis=0, return_index=True, return_inverse=True)
            points, normals, uv, faces = points[first], normals[first], uv[first], where.reshape(-1)[faces]
        count += len(faces)
        pad = lambda a, kind, top: np.hstack([np.round(a * top), np.zeros((len(a), 1))]).astype(kind)
        where = {}
        for key, array, kind in (('POSITION', pad(points, np.int16, 32767), 5122), ('NORMAL', pad(normals, np.int8, 127), 5120)):
            accessors.append({'bufferView': store(array, 34962, array.itemsize * 4), 'componentType': kind, 'normalized': True, 'count': len(array), 'type': 'VEC3',
                              **({'min': [float(v) / 32767 for v in array[:, :3].min(axis=0)], 'max': [float(v) / 32767 for v in array[:, :3].max(axis=0)]} if key == 'POSITION' else {})})
            where[key] = len(accessors) - 1
        look = info['materials'][material] if info.get('materials') else {}
        base = look.get('pbrMetallicRoughness', {})
        if 'baseColorTexture' in base or 'normalTexture' in look:
            accessors.append({'bufferView': store(uv.astype(np.float32), 34962, 8), 'componentType': 5126, 'count': len(uv), 'type': 'VEC2'})
            where['TEXCOORD_0'] = len(accessors) - 1
        short = len(points) < 65536
        accessors.append({'bufferView': store(faces.astype(np.uint16 if short else np.uint32).ravel(), 34963), 'componentType': 5123 if short else 5125, 'count': faces.size, 'type': 'SCALAR'})
        colour = base.get('baseColorFactor', [1, 1, 1, 1])
        clear = look.get('alphaMode', 'OPAQUE') != 'OPAQUE'
        made = {'pbrMetallicRoughness': {'metallicFactor': base.get('metallicFactor', 1), 'roughnessFactor': base.get('roughnessFactor', 1), 'baseColorFactor': [round(c * t, 4) for c, t in zip(colour, how['tint'])] + [1]},
                'doubleSided': look.get('doubleSided', False) or clear, **({'alphaMode': 'MASK', 'alphaCutoff': 0.4} if clear else {})}
        if 'baseColorTexture' in base:
            made['pbrMetallicRoughness']['baseColorTexture'] = picture(base['baseColorTexture']['index'], side, clear)
        if 'normalTexture' in look:
            made['normalTexture'] = picture(look['normalTexture']['index'], side)
        materials.append(made)
        meshes.append({'primitives': [{'attributes': where, 'indices': len(accessors) - 1, 'material': len(materials) - 1}]})
        nodes.append({'mesh': len(meshes) - 1, 'scale': [reach] * 3})

    while len(blob) % 4:
        blob.append(0)
    head = json.dumps({
        'asset': {'version': '2.0', 'generator': 'tools/build-models.py', 'copyright': 'NASA', **({'extras': {'probe': True}} if 'span' in how else {})}, 'scene': 0, 'scenes': [{'nodes': list(range(len(nodes)))}], 'nodes': nodes, 'meshes': meshes,
        'materials': materials, 'accessors': accessors, 'bufferViews': views, 'buffers': [{'byteLength': len(blob)}],
        **({'textures': textures, 'images': images} if images else {}), 'extensionsUsed': ['KHR_mesh_quantization', 'EXT_texture_webp'], 'extensionsRequired': ['KHR_mesh_quantization', 'EXT_texture_webp'],
    }, separators=(',', ':')).encode()
    head += b' ' * (-len(head) % 4)
    OUT.mkdir(exist_ok=True)
    (OUT / f'{name}.glb').write_bytes(struct.pack('<4sIIII', b'glTF', 2, 28 + len(head) + len(blob), len(head), 0x4E4F534A) + head + struct.pack('<II', len(blob), 0x004E4942) + blob)
    print(f'{name:12} {count} 个三角形, {len(materials)} 种材质, 最远 {reach:.2f} 半径, {(OUT / f"{name}.glb").stat().st_size // 1024} KB')


if __name__ == '__main__':
    where = pathlib.Path(sys.argv[1]).resolve()
    for each in sys.argv[2:] or MODELS:
        build(where, each)
