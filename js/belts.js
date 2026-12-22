// 两万颗真实的小天体: 小行星带、特洛伊群、柯伊伯带、近地小行星。每颗的位置都由显卡现场解开普勒方程
// 数据 data/asteroids.bin: 每颗 8 个 16 位整数 [半长轴 (对数), 偏心率, 倾角, 升交点, 近日点幅角, 平近点角, 绝对星等, 类别]
import { pixelRatio } from './view-kit.js';

const { THREE } = window;
export const GROUPS = ['belt', 'trojans', 'kuiper', 'near'];

export function createBelts(buffer) {
  const data = new THREE.InterleavedBuffer(new Uint16Array(buffer), 8);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('shape', new THREE.InterleavedBufferAttribute(data, 4, 0, true));
  geometry.setAttribute('state', new THREE.InterleavedBufferAttribute(data, 4, 4, true));
  geometry.setAttribute('position', new THREE.InterleavedBufferAttribute(data, 3, 0, true)); // three.js 靠它数点数
  const material = new THREE.ShaderMaterial({
    uniforms: { days: { value: 0 }, show: { value: new THREE.Vector4() }, ratio: pixelRatio },
    vertexShader: `
      attribute vec4 shape, state; uniform float days, ratio; uniform vec4 show;
      varying vec4 colour; varying float radius;
      const float TURN = 6.28318530718;
      void main() {
        int group = int(state.w * 65535.0 + 0.5);
        float alpha = group == 0 ? show.x : group == 1 ? show.y : group == 2 ? show.z : show.w;
        gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
        gl_PointSize = 1.0; colour = vec4(0.0); radius = 0.5;
        if (alpha < 0.01) return;
        float a = 0.5 * pow(6000.0, shape.x), e = shape.y, tilt = shape.z * 3.14159265359, node = shape.w * TURN, peri = state.x * TURN;
        // 特洛伊小行星被木星锁在同一条轨道上, 长期看和木星一样快
        float speed = group == 1 ? 0.0014502 : 0.01720209895 / (a * sqrt(a));
        float M = mod(state.y * TURN + mod(speed * days, TURN), TURN);
        float E = e > 0.8 ? 3.14159265 : M + e * sin(M);
        for (int i = 0; i < 7; i++) E -= clamp((E - e * sin(E) - M) / (1.0 - e * cos(E)), -1.0, 1.0);
        vec2 flat_ = vec2(a * (cos(E) - e), a * sqrt(1.0 - e * e) * sin(E));
        float cw = cos(peri), sw = sin(peri), cn = cos(node), sn = sin(node), ci = cos(tilt), si = sin(tilt);
        vec3 p = vec3((cw * cn - sw * sn * ci) * flat_.x + (-sw * cn - cw * sn * ci) * flat_.y,
                      (cw * sn + sw * cn * ci) * flat_.x + (-sw * sn + cw * cn * ci) * flat_.y, sw * si * flat_.x + cw * si * flat_.y);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p.x, p.z, -p.y, 1.0);
        float size = state.z * 32.0 - 2.0, big = group == 2 ? 6.5 - size : 11.5 - size; // 越大的天体越亮
        float shown = clamp(1.25 + 0.22 * big, 1.15, 2.8);
        colour = vec4(group == 0 ? vec3(0.80, 0.70, 0.58) : group == 1 ? vec3(0.66, 0.78, 0.58) : group == 2 ? vec3(0.58, 0.72, 0.86) : vec3(0.88, 0.60, 0.50), alpha * clamp(0.62 + 0.10 * big, 0.4, 1.0));
        radius = shown * ratio * 0.5;
        gl_PointSize = shown * ratio + 1.0;
      }`,
    fragmentShader: `
      varying vec4 colour; varying float radius;
      void main() {
        float cover = clamp(radius - length(gl_PointCoord - 0.5) * (radius * 2.0 + 1.0) + 0.5, 0.0, 1.0);
        if (cover <= 0.0) discard;
        gl_FragColor = vec4(colour.rgb, colour.a * cover);
      }`,
    transparent: true, depthWrite: false,
  });
  const points = new THREE.Points(geometry, material);
  points.frustumCulled = false;
  return Object.assign(points, {
    /** 离数据历元多少天 */
    setDays(value) { material.uniforms.days.value = value; },
    /** 四类各自的不透明度 */
    fade(values) { material.uniforms.show.value.fromArray(values); points.visible = values.some((value) => value > 0.01); },
  });
}
