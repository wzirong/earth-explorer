// 读三维模型 (glTF 2.0 的 .glb): 小天体的真实形状和探测器。只认 tools/build-models.py 写出来的那种, 没有骨架和动画
const { THREE } = window;

const ARRAYS = { 5120: Int8Array, 5121: Uint8Array, 5122: Int16Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array };
const SIZES = { SCALAR: 1, VEC2: 2, VEC3: 3 };

/** → Promise<THREE.Group>, 半径约为 1。用普通的受光材质, 场景里要有一盏灯放在太阳那里。fill: 照不到太阳的地方补多少光 */
export async function loadModel(path, fill = 0) {
  const response = await fetch(path);
  if (!response.ok) throw new Error(`${path} ${response.status}`);
  const file = await response.arrayBuffer();
  const length = new DataView(file).getUint32(12, true);
  const info = JSON.parse(new TextDecoder().decode(new Uint8Array(file, 20, length)));
  const body = 28 + length; // 两段各有 8 字节的段头, 文件头 12 字节

  function attribute(index) {
    const { bufferView, componentType, count, type, normalized = false } = info.accessors[index];
    const { byteOffset, byteStride } = info.bufferViews[bufferView];
    const Kind = ARRAYS[componentType], size = SIZES[type];
    const step = byteStride ? byteStride / Kind.BYTES_PER_ELEMENT : size;
    const values = new Kind(file.slice(body + byteOffset, body + byteOffset + count * step * Kind.BYTES_PER_ELEMENT));
    return step === size ? new THREE.BufferAttribute(values, size, normalized)
      : new THREE.InterleavedBufferAttribute(new THREE.InterleavedBuffer(values, step), size, 0, normalized);
  }

  const pictures = await Promise.all((info.images || []).map(async ({ bufferView, mimeType }) => {
    const { byteOffset, byteLength } = info.bufferViews[bufferView];
    return createImageBitmap(new Blob([new Uint8Array(file, body + byteOffset, byteLength)], { type: mimeType }), { colorSpaceConversion: 'none' });
  }));
  function texture({ index }, colour) {
    const map = new THREE.Texture(pictures[info.textures[index].extensions.EXT_texture_webp.source]);
    map.flipY = false; // glTF 的贴图坐标从左上角算起
    map.colorSpace = colour ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    map.wrapS = map.wrapT = THREE.RepeatWrapping;
    map.anisotropy = 4;
    map.needsUpdate = true;
    return map;
  }

  const materials = info.materials.map(({ pbrMetallicRoughness: { baseColorFactor, baseColorTexture, metallicFactor }, normalTexture, doubleSided, alphaCutoff = 0 }) => new THREE.MeshPhongMaterial({
    color: new THREE.Color(...baseColorFactor.slice(0, 3)), map: baseColorTexture ? texture(baseColorTexture, true) : null, normalMap: normalTexture ? texture(normalTexture, false) : null,
    specular: new THREE.Color(1, 1, 1).multiplyScalar(info.asset.extras?.probe ? 0.05 + 0.25 * metallicFactor : 0), shininess: 30, alphaTest: alphaCutoff, side: doubleSided ? THREE.DoubleSide : THREE.FrontSide,
  }));

  if (fill) for (const each of materials) { each.emissive.copy(each.color).multiplyScalar(fill); each.emissiveMap = each.map; }

  const model = new THREE.Group();
  for (const { mesh, scale } of info.nodes) {
    for (const { attributes, indices, material } of info.meshes[mesh].primitives) {
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', attribute(attributes.POSITION));
      geometry.setAttribute('normal', attribute(attributes.NORMAL));
      if ('TEXCOORD_0' in attributes) geometry.setAttribute('uv', attribute(attributes.TEXCOORD_0));
      geometry.setIndex(attribute(indices));
      const part = new THREE.Mesh(geometry, materials[material]);
      part.scale.fromArray(scale);
      part.frustumCulled = false;
      model.add(part);
    }
  }
  model.userData.dispose = () => {
    for (const { geometry } of model.children) geometry.dispose();
    for (const each of materials) { each.map?.dispose(); each.normalMap?.dispose(); each.dispose(); }
    for (const each of pictures) each.close();
  };
  return model;
}
