// 近两万个星系: 远看是一个个点, 走近了就是一张张小照片, 大小、位置、倾角都是真的。
// 全部只要一次绘制。每个星系的样子在 data/galaxy-shapes.bin, 照片拼在 textures/galaxy-atlas.webp (tools/build-galaxy-atlas.py)
import { equatorialToCartesian } from './astro.js';
import { crowdAlpha, crowdColour } from './galaxy-field.js';
import { shapeOf } from './galaxy-shapes.js';
import { loadMap } from './maps.js';
import { fromSky, pixelRatio, viewportSize } from './view-kit.js';

const { THREE } = window;
const SIDE = 32; // 每行多少张小照片

/** 每个星系的大小和样子, 顺序与 loadGalaxies() 相同 */
export async function loadShapes(count) {
  const response = await fetch('data/galaxy-shapes.bin');
  if (!response.ok) throw new Error(`galaxy-shapes.bin ${response.status}`);
  const bytes = new Uint8Array(await response.arrayBuffer());
  if (bytes.length !== count * 6) throw new Error('星系的样子与名单对不上');
  return bytes;
}

/**
 * 只画离我们 [from, to) 的。paint(at, crowd) → [颜色, 不透明度]: 画成点的时候什么颜色。skip(at): 不画哪些。
 * 用法与 dots 一样: fade(亮度), grow(点的大小)
 */
export function galaxyCrowd(galaxies, shapes, { from = 3.2, to = Infinity, paint = null, skip = null } = {}) {
  const chosen = [];
  for (let i = 0; i < galaxies.count; i++) {
    const at = galaxies.at(i), away = Math.hypot(at.x, at.y, at.z);
    if (away >= from && away < to && !skip?.(at)) chosen.push([i, at]);
  }
  const place = new Float32Array(chosen.length * 3), along = new Float32Array(chosen.length * 3), across = new Float32Array(chosen.length * 3);
  const look = new Float32Array(chosen.length * 4), tint = new Float32Array(chosen.length * 4);
  chosen.forEach(([i, at], k) => {
    const crowd = galaxies.crowding(i), { radius, ball, tile, u, v } = shapeOf(shapes, i, at);
    const [colour, alpha] = paint ? paint(at, crowd, i) : [crowdColour(crowd), crowdAlpha(crowd)];
    place.set(fromSky(at).toArray(), k * 3);
    along.set(fromSky(u).toArray(), k * 3);
    across.set(fromSky(v).toArray(), k * 3);
    look.set([radius, tile, ball ? 1 : 0, 0.11 + 0.05 * crowd], k * 4);
    tint.set([...colour, alpha], k * 4);
  });
  const geometry = new THREE.InstancedBufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
  geometry.setIndex([0, 1, 2, 0, 2, 3]);
  for (const [name, values, size] of [['place', place, 3], ['along', along, 3], ['across', across, 3], ['look', look, 4], ['tint', tint, 4]]) geometry.setAttribute(name, new THREE.InstancedBufferAttribute(values, size));
  geometry.instanceCount = chosen.length;

  const material = new THREE.ShaderMaterial({
    uniforms: { atlas: { value: null }, ready: { value: 0 }, ratio: pixelRatio, viewport: { value: viewportSize }, opacity: { value: 1 }, scale: { value: 1 } },
    vertexShader: `
      attribute vec3 place, along, across; attribute vec4 look, tint;
      uniform float ratio, opacity, scale, ready; uniform vec2 viewport;
      varying vec2 spot, off; varying vec4 colour; varying float photo, dotted; varying vec2 corner;
      void main() {
        vec4 centre = modelViewMatrix * vec4(place, 1.0);
        float each = projectionMatrix[1][1] * viewport.y * 0.5 / max(-centre.z, 1e-9); // 这么远的地方, 一个单位是多少像素
        float wanted = scale * look.w * each / ratio, shown = clamp(wanted, 1.1, 3.6);
        photo = ready * smoothstep(4.0, 9.0, 2.0 * look.x * each / ratio);
        colour = vec4(tint.rgb, tint.a * opacity * mix(1.0, min(1.0, wanted / 1.1), 0.75));
        dotted = shown * ratio * 0.5;
        float tile = look.y;
        corner = vec2(mod(tile, ${SIDE}.0), floor(tile / ${SIDE}.0));

        vec3 shift;
        if (photo <= 0.0) {
          shift = vec3(position.xy * (dotted + 1.0) / each, 0.0);
          spot = vec2(0.0);
        } else {
          vec3 toward = normalize(-centre.xyz), U = mat3(modelViewMatrix) * along, V = mat3(modelViewMatrix) * across;
          if (look.z > 0.5) { // 椭圆的: 正对镜头, 只让长轴跟着转
            vec3 x = U - toward * dot(U, toward);
            x = dot(x, x) < 0.01 ? vec3(1.0, 0.0, 0.0) : normalize(x);
            shift = x * position.x + cross(toward, x) * position.y;
            spot = position.xy;
          } else { // 盘: 躺在自己的平面里。快要侧对着我们时留一点厚度, 不会缩成一条看不见的线
            vec3 n = cross(U, V), line = cross(n, toward);
            line = dot(line, line) < 1e-4 ? U : normalize(line);
            vec3 b = cross(n, line), up = cross(toward, line);
            float c = dot(b, up);
            shift = line * position.x + up * position.y * (c < 0.0 ? min(c, -0.17) : max(c, 0.17));
            spot = vec2(dot(line, U) * position.x + dot(b, U) * position.y, dot(line, V) * position.x + dot(b, V) * position.y);
          }
          shift *= look.x;
        }
        off = shift.xy * each;
        gl_Position = projectionMatrix * (centre + vec4(shift, 0.0));
        if (colour.a < 0.004 && photo <= 0.0) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
      }`,
    fragmentShader: `
      uniform sampler2D atlas; uniform float opacity;
      varying vec2 spot, off; varying vec4 colour; varying float photo, dotted; varying vec2 corner;
      void main() {
        vec4 light = vec4(0.0);
        if (photo > 0.0 && dot(spot, spot) < 1.0) {
          light.rgb = texture2D(atlas, (corner + vec2(0.5) + spot * vec2(0.484, -0.484)) / ${SIDE}.0).rgb;
          light.a = max(light.r, max(light.g, light.b));
          light *= photo;
        }
        float cover = clamp(dotted - length(off) + 0.5, 0.0, 1.0) * (1.0 - photo) * colour.a;
        light = light * (1.0 - cover) + vec4(colour.rgb, 1.0) * cover;
        if (light.a < 0.004) discard;
        gl_FragColor = light;
      }`,
    transparent: true, depthWrite: false, depthTest: false,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.frustumCulled = false;
  return Object.assign(mesh, {
    /** 小照片可以晚点到: 没到之前都是点 */
    wear() {
      return loadMap('textures/galaxy-atlas.webp', { data: true, colour: true, wrap: false }).then((map) => {
        map.anisotropy = 1;
        material.uniforms.atlas.value = map;
        material.uniforms.ready.value = 1;
        return true;
      }).catch((error) => { console.warn(error); return false; });
    },
    fade(value) { material.uniforms.opacity.value = value; mesh.visible = value > 0.004; },
    grow(value) { material.uniforms.scale.value = value; },
  });
}

/** 画廊里的星系有大照片, 不用再画小的: 位置对得上的就是同一个 */
export function without(list) {
  const places = list.map(({ ra, dec, d }) => equatorialToCartesian(ra, dec, d));
  return (at) => places.some((other) => Math.abs(at.x - other.x) < 0.012 && Math.abs(at.y - other.y) < 0.012 && Math.abs(at.z - other.z) < 0.012);
}
