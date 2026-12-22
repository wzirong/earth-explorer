// 宇宙视图共用的画法: 边缘清晰的圆点、固定像素宽的线、真实星空
import { fromSupergalactic, toSupergalactic } from './astro.js';
import { loadStars, starColour, starLook } from './stars.js';

const { THREE } = window;
const viewport = new THREE.Vector2(1, 1); // 画布的物理像素尺寸, 所有线条共用
export { viewport as viewportSize };
export const pixelRatio = { value: 1 };

/** 画布尺寸变化时由 space-view 调用 */
export function setViewport(width, height, ratio) {
  viewport.set(width * ratio, height * ratio);
  pixelRatio.value = ratio;
}

/** '#ffcc88' 或 [r, g, b] (0–1) → [r, g, b], 直接是屏幕颜色 */
export function rgb(colour) {
  if (Array.isArray(colour)) return colour;
  const value = parseInt(colour.slice(1), 16);
  return [(value >> 16) / 255, ((value >> 8) & 255) / 255, (value & 255) / 255];
}

/**
 * 一批圆点。count 个, 用返回的 set(i, {x,y,z}, 颜色, 直径像素, 不透明度) 填
 * options.world: 直径改用世界单位, 近大远小, 屏幕上限制在 [min, max] 像素
 * options.sky:   贴在无穷远处, 只跟着相机转, 不跟着相机走; 会被近处的天体挡住
 */
export function dots(count, { world = false, min = 1.2, max = 60, sky = false, depth = true, additive = false } = {}) {
  const geometry = new THREE.BufferGeometry();
  const position = new Float32Array(count * 3);
  const tint = new Float32Array(count * 4);
  const size = new Float32Array(count);
  geometry.setAttribute('position', new THREE.BufferAttribute(position, 3));
  geometry.setAttribute('tint', new THREE.BufferAttribute(tint, 4));
  geometry.setAttribute('size', new THREE.BufferAttribute(size, 1));
  const material = new THREE.ShaderMaterial({
    uniforms: { ratio: pixelRatio, viewport: { value: viewport }, opacity: { value: 1 }, scale: { value: 1 }, least: { value: min }, most: { value: max } },
    vertexShader: `
      attribute vec4 tint; attribute float size;
      uniform float ratio, opacity, scale, least, most; uniform vec2 viewport;
      varying vec4 colour; varying float radius;
      void main() {
        vec4 seen = ${sky ? 'vec4(mat3(viewMatrix) * mat3(modelMatrix) * position, 1.0)' : 'modelViewMatrix * vec4(position, 1.0)'};
        gl_Position = projectionMatrix * seen;
        ${sky ? 'gl_Position.z = gl_Position.w;' : ''}
        float wanted = scale * ${world ? 'size * projectionMatrix[1][1] * viewport.y * 0.5 / max(-seen.z, 1e-9) / ratio' : 'size'};
        float shown = clamp(wanted, least, most);
        // 小于下限的点保持下限大小, 改用变淡来表示, 不会忽闪
        float dim = min(1.0, wanted / least);
        colour = vec4(tint.rgb, tint.a * opacity * mix(1.0, dim, 0.75));
        radius = shown * ratio * 0.5;
        gl_PointSize = shown * ratio + 1.0;
        if (colour.a < 0.004) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
      }`,
    fragmentShader: `
      varying vec4 colour; varying float radius;
      void main() {
        float edge = radius - length(gl_PointCoord - 0.5) * (radius * 2.0 + 1.0);
        float cover = clamp(edge + 0.5, 0.0, 1.0);
        if (cover <= 0.0) discard;
        gl_FragColor = vec4(colour.rgb, colour.a * cover);
      }`,
    transparent: true, depthWrite: false, depthTest: depth, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
  });
  const points = new THREE.Points(geometry, material);
  points.frustumCulled = false;
  if (sky) points.renderOrder = -10;
  return Object.assign(points, {
    set(i, at, colour, diameter, alpha = 1) {
      if (at) position.set([at.x, at.y, at.z], i * 3);
      if (colour) tint.set(rgb(colour), i * 4);
      if (alpha !== null) tint[i * 4 + 3] = alpha;
      if (diameter != null) size[i] = diameter;
    },
    changed() { for (const name of ['position', 'tint', 'size']) geometry.attributes[name].needsUpdate = true; },
    fade(value) { material.uniforms.opacity.value = value; points.visible = value > 0.004; },
    grow(value) { material.uniforms.scale.value = value; },
  });
}

/**
 * 固定像素宽的折线 (WebGL 自带的线在高分屏上只有头发丝粗)。
 * options.trail: 从 head 往回渐隐, 看得出往哪边走; head 用 setHead(0–1) 更新
 */
export function ribbon(points, { colour = '#ffffff', opacity = 1, width = 1.5, trail = 0, dashes = 0, depth = true } = {}) {
  const n = points.length;
  const position = new Float32Array(n * 6), along = new Float32Array(n * 6), side = new Float32Array(n * 2), phase = new Float32Array(n * 2);
  const index = [];
  for (let i = 0; i < n; i++) {
    side.set([-1, 1], i * 2);
    phase.fill(i / (n - 1), i * 2, i * 2 + 2);
    if (i < n - 1) index.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
  }
  const geometry = new THREE.BufferGeometry();
  for (const [name, array, size] of [['position', position, 3], ['along', along, 3], ['side', side, 1], ['phase', phase, 1]]) {
    geometry.setAttribute(name, new THREE.BufferAttribute(array, size));
  }
  geometry.setIndex(index);

  function setPoints(path) {
    const first = path[0], end = path[n - 1];
    const closed = Math.hypot(first.x - end.x, first.y - end.y, first.z - end.z) < 1e-9;
    for (let i = 0; i < n; i++) {
      const before = path[i > 0 ? i - 1 : closed ? n - 2 : 0];
      const after = path[i < n - 1 ? i + 1 : closed ? 1 : n - 1];
      const { x, y, z } = path[i];
      position.set([x, y, z, x, y, z], i * 6);
      const t = [after.x - before.x, after.y - before.y, after.z - before.z];
      along.set([...t, ...t], i * 6);
    }
    geometry.attributes.position.needsUpdate = true;
    geometry.attributes.along.needsUpdate = true;
  }
  setPoints(points);

  const material = new THREE.ShaderMaterial({
    uniforms: {
      viewport: { value: viewport }, ratio: pixelRatio, width: { value: width }, colour: { value: new THREE.Vector3(...rgb(colour)) },
      opacity: { value: opacity }, trail: { value: trail }, head: { value: 0 }, dashes: { value: dashes },
    },
    vertexShader: `
      attribute vec3 along; attribute float side, phase;
      uniform vec2 viewport; uniform float width, ratio;
      varying float vPhase, vSide;
      void main() {
        vec4 seen = modelViewMatrix * vec4(position, 1.0);
        vec3 t = mat3(modelViewMatrix) * along;
        // 投影后的走向: 对 x/−z 求导, 相邻点在相机背后时也算得对
        vec2 way = (t.xy * -seen.z + seen.xy * t.z) * vec2(projectionMatrix[0][0] * viewport.x, projectionMatrix[1][1] * viewport.y);
        way = length(way) > 0.0 ? normalize(way) : vec2(1.0, 0.0);
        gl_Position = projectionMatrix * seen;
        gl_Position.xy += vec2(-way.y, way.x) * side * (width * ratio + 1.0) / viewport * gl_Position.w;
        vPhase = phase; vSide = side * (width * ratio + 1.0) * 0.5;
      }`,
    fragmentShader: `
      uniform vec3 colour; uniform float opacity, trail, head, dashes, width, ratio;
      varying float vPhase, vSide;
      void main() {
        float cover = clamp(width * ratio * 0.5 + 0.5 - abs(vSide), 0.0, 1.0);
        float behind = fract(head - vPhase);
        float fade = mix(1.0, 0.2 + 0.8 * pow(1.0 - behind, 1.8), trail);
        if (dashes > 0.0 && fract(vPhase * dashes) > 0.5) discard;
        gl_FragColor = vec4(colour, opacity * cover * fade);
        if (gl_FragColor.a < 0.004) discard;
      }`,
    transparent: true, depthWrite: false, depthTest: depth, side: THREE.DoubleSide,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.frustumCulled = false;
  return Object.assign(mesh, {
    setPoints,
    setHead(value) { material.uniforms.head.value = value; },
    fade(value) { material.uniforms.opacity.value = opacity * value; mesh.visible = opacity * value > 0.004; },
  });
}

const RAD = Math.PI / 180;

/** 黄道直角坐标 → 画面坐标: 黄道北极朝上, 画面里 y 轴朝上。从北面看, 逆时针还是逆时针 */
export const fromEcliptic = ({ x, y, z }) => new THREE.Vector3(x, z, -y);
/** 赤道直角坐标 → 画面坐标, 超银道北极朝上: 附近的星系大多铺在一张薄饼里, 这样它是平躺着的。本星系群往外都用它 */
export const fromSky = (equatorial) => fromEcliptic(toSupergalactic(equatorial));
export const toSky = ({ x, y, z }) => fromSupergalactic({ x, y: -z, z: y });

/** 真实星空。toView 把赤道坐标转到这个视图的坐标 */
export async function starfield(toView, { strength = 1 } = {}) {
  const stars = await loadStars();
  const field = dots(stars.length, { sky: true, min: 0.9, max: 4 });
  stars.forEach(([ra, dec, magnitude, bv], i) => {
    const cos = Math.cos(dec * RAD);
    const [size, alpha] = starLook(magnitude);
    field.set(i, toView({ x: cos * Math.cos(ra * RAD), y: cos * Math.sin(ra * RAD), z: Math.sin(dec * RAD) }), starColour(bv), size, alpha * strength);
  });
  return field;
}

/**
 * 贴在圆盘上的一张照片, 躺在 xy 平面里。wear(路径) 开始加载, 加载完才显示, 返回 Promise<图片>, 没下载下来是 null
 * options.clear: 照片是黑底的, 把黑色当成透明 (叠在黑底上与原图一样, 又不会挡住后面的东西)
 */
export function photoDisc(radius, { clear = false } = {}) {
  const material = new THREE.ShaderMaterial({
    uniforms: { map: { value: null }, opacity: { value: 1 } },
    vertexShader: 'varying vec2 at; void main() { at = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `
      uniform sampler2D map; uniform float opacity; varying vec2 at;
      void main() {
        vec4 light = texture2D(map, at);
        ${clear ? 'float bright = max(light.r, max(light.g, light.b)); light = vec4(light.rgb / max(bright, 0.004), bright);' : ''}
        if (light.a < 0.008) discard;
        gl_FragColor = vec4(light.rgb, light.a * opacity);
      }`,
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
  });
  const mesh = new THREE.Mesh(new THREE.CircleGeometry(radius, 96), material);
  let shown = 1;
  const paint = () => { material.uniforms.opacity.value = shown; mesh.visible = Boolean(material.uniforms.map.value) && shown > 0.004; };
  paint();
  let loading = null;
  return Object.assign(mesh, {
    wear(path) {
      loading ??= new Promise((resolve) => {
        const map = texture(path, (ready) => { material.uniforms.map.value = ready; paint(); resolve(ready.image); }, () => resolve(null));
        map.colorSpace = THREE.NoColorSpace; // 着色器直接输出屏幕颜色
      });
      return loading;
    },
    fade(value) { shown = value; paint(); },
  });
}

/** 贴图: 带正确的色彩空间和各向异性过滤 */
const loader = new THREE.TextureLoader();
export function texture(path, onLoad, onError) {
  const map = loader.load(path, onLoad, undefined, onError);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  return map;
}
