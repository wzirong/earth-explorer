// 光环: 土星的主环用卡西尼号的照片和实测的透明度, 其他行星的细环画成线
import { loadMap } from './maps.js';
import { ribbon } from './view-kit.js';

const { THREE } = window;
export const RING_SPAN = [74400, 141000]; // 贴图两端离土星中心多远, 公里

/**
 * 土星环, 单位是土星的赤道半径。globe: 土星的球面 (环要借用它的阳光方向和镜头位置); squash: 两极半径 / 赤道半径
 * 受光面和背光面各有一张照片。冰粒本身的光, 加上被它挡掉一部分的背景; 斜着看, 视线穿过的冰更多, 就更不透明
 */
export function createSaturnRings(globe, equator, squash) {
  const span = RING_SPAN.map((km) => km / equator);
  const ring = new THREE.Mesh(new THREE.RingGeometry(...span, 256, 1).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({
    uniforms: {
      lit: { value: null }, unlit: { value: null }, block: { value: null },
      sun: globe.uniforms.sun, eye: globe.uniforms.eye, polar: { value: 1 / squash }, span: { value: new THREE.Vector2(...span) },
    },
    vertexShader: 'varying vec3 at; void main() { at = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `
      uniform sampler2D lit, unlit, block; uniform vec3 sun, eye; uniform vec2 span; uniform float polar; varying vec3 at;
      void main() {
        vec2 place = vec2((length(at.xz) - span.x) / (span.y - span.x), 0.5);
        float depth = -log(max(0.004, 1.0 - texture2D(block, place).r));
        float slant = max(0.02, abs(normalize(eye - at).y)), low = max(0.02, abs(sun.y));
        // 照片是在离环面 11° 的高度拍的; 站得越高, 薄的地方越暗
        float thin = (1.0 - exp(-depth * (1.0 / slant + 1.0 / low))) / (1.0 - exp(-max(depth, 0.004) * (1.0 / 0.2 + 1.0 / 0.08)));
        vec3 ice = sun.y * eye.y > 0.0 ? texture2D(lit, place).rgb * mix(1.0, clamp(thin, 0.0, 1.0), 0.8) : texture2D(unlit, place).rgb * 0.42;
        // 从环上这一点朝太阳看, 会不会被土星挡住 (先把扁球压回正球)
        vec3 s = normalize(vec3(sun.x, sun.y * polar, sun.z));
        float ahead = -dot(at, s), miss = length(at + ahead * s) - 1.0;
        float open = ahead > 0.0 ? smoothstep(-0.006, 0.006, miss) : 1.0;
        gl_FragColor = vec4(ice * mix(0.025, 1.0, open), 1.0 - exp(-depth / slant));
      }`,
    transparent: true, side: THREE.DoubleSide, depthWrite: false,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
  }));
  ring.visible = false;
  return Object.assign(ring, {
    async wear() {
      const [lit, unlit, block] = await Promise.all([0, 1, 2].map((row) => loadMap('textures/planets/saturn-rings.webp', { data: true, colour: row < 2, wrap: false, row })));
      Object.assign(ring.material.uniforms, { lit: { value: lit }, unlit: { value: unlit }, block: { value: block } });
      globe.wear('rings', block); // 光环投在土星上的影子
      globe.uniforms.ringSpan.value.set(...span);
      ring.visible = true;
    },
  });
}

/** 天王星、海王星那样的细环, 单位是行星的赤道半径 */
export function createRinglets(list, equator, colour) {
  const group = new THREE.Group();
  for (const [km, opacity] of list) {
    const r = km / equator;
    group.add(ribbon(Array.from({ length: 257 }, (_, i) => new THREE.Vector3(r * Math.cos((i / 128) * Math.PI), 0, r * Math.sin((i / 128) * Math.PI))), { colour, opacity, width: 1 }));
  }
  return Object.assign(group, { fade(value) { for (const line of group.children) line.fade(value); } });
}
