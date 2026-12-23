// 星系在引力下往哪儿流: 从星系的分布算出来的流线 (tools/build-flows.py), 一段段亮光顺着流线走, 指着流动的方向
import { fromSky } from './view-kit.js';

const { THREE } = window;

const FINER = 3; // 数据里每 8 百万秒差距一个点, 中间插成圆滑的曲线

/** data: data/flows.json。colours: [属于拉尼亚凯亚的, 别处的], 各是 [r, g, b] (0–1) */
export function createFlows({ lengths, laniakea, xyz }, colours) {
  const total = lengths.reduce((sum, n) => sum + (n - 1) * FINER * 2, 0);
  const position = new Float32Array(total * 3), look = new Float32Array(total * 4), tint = new Float32Array(total * 3);
  let read = 0, write = 0, seed = 7;
  const random = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
  lengths.forEach((count, i) => {
    const stored = Array.from({ length: count }, (_, k) => fromSky({ x: xyz[(read + k) * 3] / 10, y: xyz[(read + k) * 3 + 1] / 10, z: xyz[(read + k) * 3 + 2] / 10 }));
    read += count;
    const points = new THREE.CatmullRomCurve3(stored, false, 'centripetal').getPoints((count - 1) * FINER), n = points.length;
    const along = [0]; // 离出发点多远
    for (let k = 1; k < n; k++) along.push(along[k - 1] + points[k].distanceTo(points[k - 1]));
    const phase = random(), long = along[n - 1], colour = colours[laniakea[i] === '1' ? 0 : 1];
    for (let k = 1; k < n; k++) for (const j of [k - 1, k]) {
      position.set(points[j].toArray(), write * 3);
      look.set([along[j], long, phase, laniakea[i] === '1' ? 1 : 0], write * 4);
      tint.set(colour, write * 3);
      write++;
    }
  });
  const geometry = new THREE.BufferGeometry();
  for (const [name, values, size] of [['position', position, 3], ['look', look, 4], ['tint', tint, 3]]) geometry.setAttribute(name, new THREE.BufferAttribute(values, size));
  const material = new THREE.ShaderMaterial({
    uniforms: { opacity: { value: 0 }, time: { value: 0 }, others: { value: 1 } },
    vertexShader: `
      attribute vec4 look; attribute vec3 tint; varying vec4 at; varying vec3 colour;
      void main() { at = look; colour = tint; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `
      uniform float opacity, time, others; varying vec4 at; varying vec3 colour;
      void main() {
        float down = at.x / at.y;                                  // 走了几成: 源头淡, 汇拢的地方浓
        float beat = fract(at.x / 46.0 - time + at.z);             // 每 46 百万秒差距一段亮光
        float glow = smoothstep(0.62, 0.97, beat) * (1.0 - smoothstep(0.97, 1.0, beat));
        float a = opacity * mix(others, 1.0, at.w) * smoothstep(0.0, 0.12, down) * (0.12 + 0.14 * down + 0.5 * glow);
        gl_FragColor = vec4(mix(colour, vec3(1.0), glow * 0.22) * a, a);
      }`,
    transparent: true, depthWrite: false, depthTest: false,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
  });
  const lines = new THREE.LineSegments(geometry, material);
  lines.frustumCulled = false;
  return Object.assign(lines, {
    fade(value, others = 1) { material.uniforms.opacity.value = value; material.uniforms.others.value = others; lines.visible = value > 0.004; },
    flow(seconds) { material.uniforms.time.value = (material.uniforms.time.value + seconds * 0.16) % 1000; },
  });
}
