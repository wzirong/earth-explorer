// 有厚度的星系: 一张正对着看的照片, 中间鼓起来, 侧着看有一条暗带。
//
// 照片拆成两层: 星团、星云、尘埃这些细节本来就贴着盘面, 原样画在正中那个平面上, 一点不糊;
// 剩下那层平滑的光 (年老的恒星) 才有厚度, 沿视线取十来个点加起来。正对着看, 两层合起来就是原来的照片
import { dresser } from './maps.js';

const { THREE } = window;
const COARSE = matchMedia('(pointer: coarse)').matches;
const STEPS = COARSE ? 8 : 12;
const SMOOTH = 0.016; // 比这还小的 (以直径计) 算细节

/**
 * 躺在 xy 平面里、半径为 radius 的星系盘。wear(路径) 开始加载, 加载完才显示, 返回 Promise<图片宽度>, 没下载下来是 null
 * thick:  盘的标高 (每升高这么多, 星光稀到 1/e), 以半径计
 * bulge:  [中间鼓起来多高, 鼓包有多大], 以半径计
 * dust:   侧着看时中间那条尘埃暗带有多浓
 * clear:  照片是黑底的, 把黑色当成透明; 否则照片自带透明度
 * turn:   照片的上方比盘面的 y 轴多转了多少度
 */
export function galaxyDisc(radius, { thick = 0.012, bulge = [0, 0.1], dust = 0, clear = false, turn = 0 } = {}) {
  const tall = 3.6 * (thick + bulge[0]);
  const [c, si] = [Math.cos(turn * Math.PI / 180), Math.sin(turn * Math.PI / 180)].map((v) => (v / 2).toFixed(6));
  const onPhoto = turn ? `mat2(${c}, ${-si}, ${-si}, ${-c}) * p` : 'p * vec2(0.5, -0.5)'; // 盘面上的位置 → 照片上的位置
  const premultiply = clear ? 'light.a = max(light.r, max(light.g, light.b));' : 'light.rgb *= light.a;';
  const material = new THREE.ShaderMaterial({
    uniforms: { map: { value: null }, opacity: { value: 1 }, eye: { value: new THREE.Vector3(0, 0, 5) }, size: { value: 1024 } },
    vertexShader: 'varying vec3 at; void main() { at = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `
      uniform sampler2D map; uniform vec3 eye; uniform float opacity, size; varying vec3 at;
      const float THICK = ${thick.toFixed(5)}, TALL = ${tall.toFixed(5)}, DUST = ${dust.toFixed(3)};
      const vec2 BULGE = vec2(${bulge[0].toFixed(5)}, ${bulge[1].toFixed(5)}); const float SOFT = ${SMOOTH.toFixed(4)};
      vec4 look(vec2 p, float level) {
        vec4 light = textureLod(map, ${onPhoto} + 0.5, level);
        ${premultiply}
        return light;
      }
      vec4 sharp(vec2 p, vec2 dx, vec2 dy) {
        vec4 light = textureGrad(map, ${onPhoto} + 0.5, dx, dy);
        ${premultiply}
        return light;
      }
      // 从盘面往上到 z 为止, 占了全部星光的多少 (−½ 到 ½)
      float share(float z, float h) { return 0.5 * sign(z) * (1.0 - exp(-abs(z) / h)); }
      float unwarp(float z) { return sign(z) * sqrt(abs(z) / TALL); }

      vec2 shiftOf(vec3 e, vec3 d) { return (e.xy - d.xy * (e.z / (abs(d.z) < 0.004 ? 0.004 * sign(d.z + 1e-9) : d.z))) * vec2(0.5, -0.5); }

      void main() {
        vec3 d = normalize(at - eye);
        // 视线转过一个像素, 在离它 1 那么远的盘面上挪多少 (乘上距离就是取样的范围)
        vec2 dx = shiftOf(dFdx(d), d), dy = shiftOf(dFdy(d), d);
        // 视线在薄饼里走的那一段: 上下两个平面、外面一圈圆柱
        float from = 0.0, to = 1e6;
        if (abs(d.z) > 1e-6) {
          float a = (-TALL - eye.z) / d.z, b = (TALL - eye.z) / d.z;
          from = max(from, min(a, b)); to = min(to, max(a, b));
        } else if (abs(eye.z) > TALL) discard;
        float A = dot(d.xy, d.xy), B = dot(eye.xy, d.xy), C = dot(eye.xy, eye.xy) - 1.0;
        if (A > 1e-9) {
          float D = B * B - A * C;
          if (D <= 0.0) discard;
          D = sqrt(D);
          from = max(from, (-B - D) / A); to = min(to, (-B + D) / A);
        } else if (C > 0.0) discard;
        if (to <= from) discard;

        float low = eye.z + d.z * from, high = eye.z + d.z * to;
        float s0 = unwarp(clamp(low, -TALL, TALL)), s1 = unwarp(clamp(high, -TALL, TALL));
        float warped = smoothstep(0.4 * THICK, 2.0 * THICK, abs(high - low)); // 横穿盘面时, 取样点往盘面附近集中; 顺着盘面看就平均分
        vec4 sum = vec4(0.0);
        float weight = 0.0, open = 1.0, before = from, edge = 1.0 - abs(d.z), least = log2(SOFT * size);
        int steps = int(mix(${STEPS.toFixed(1)}, ${(STEPS / 2).toFixed(1)}, smoothstep(0.2, 0.6, abs(d.z)))); // 从上往下看, 用不着那么多步
        for (int i = 1; i <= steps; i++) {
          float f = float(i) / float(steps), s = mix(s0, s1, f);
          float even = mix(from, to, f), after = even;
          if (warped > 0.0) after = mix(even, clamp((TALL * s * abs(s) - eye.z) / d.z, from, to), warped);
          float t = 0.5 * (before + after), step_ = after - before;
          vec3 p = eye + d * t;
          float r = length(p.xy), h = THICK + BULGE.x * exp(-(r * r) / (BULGE.y * BULGE.y));
          float z0 = eye.z + d.z * before, z1 = eye.z + d.z * after, dz = abs(z1 - z0);
          float part = dz < 0.01 * h ? exp(-abs(p.z) / h) / (2.0 * h) * step_ : abs(share(z1, h) - share(z0, h)) / dz * step_;
          before = after;
          if (part <= 0.0 || r >= 1.0) continue;
          vec4 light = look(p.xy, max(least, log2(length(d.xy) * step_ * 0.35 * size)));
          if (DUST > 0.0) open *= exp(-DUST * edge * edge * edge * step_ * exp(-abs(p.z) / (0.3 * THICK)) * (0.35 + light.a) * smoothstep(1.0, 0.75, r));
          sum += light * part * open;
          weight += part;
        }
        // 斜着看, 视线穿过的星星更多, 会亮一些; 但不让它按倍数亮上去
        float calm = pow(max(1.0, weight), -0.82);
        // 细节: 视线穿过盘面正中的那一点。贴边的地方取样坐标会跳变, 自己算好取多粗的一级, 免得露出一条线
        float t = -eye.z / d.z;
        vec2 spot = eye.xy + d.xy * t;
        if (t > 0.0 && dot(spot, spot) < 1.0) sum += (sharp(spot, dx * t, dy * t) - look(spot, least)) * min(1.0 / abs(d.z), 6.0) * mix(1.0, open, 0.5);
        sum = max(sum * calm, vec4(0.0));
        if (sum.a < 0.004) discard;
        gl_FragColor = vec4(min(sum.rgb, 1.0), min(sum.a, 1.0)) * opacity;
      }`,
    transparent: true, depthWrite: false, side: THREE.BackSide, // 画背面: 镜头钻进薄饼里也照样看得见
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
  });
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(2, 2, tall * 2), material);
  mesh.scale.setScalar(radius);
  mesh.frustumCulled = false;
  const inverse = new THREE.Matrix4();
  mesh.onBeforeRender = (_renderer, _scene, camera) => {
    material.uniforms.eye.value.setFromMatrixPosition(camera.matrixWorld).applyMatrix4(inverse.copy(mesh.matrixWorld).invert());
  };

  let shown = 1;
  const put = (map, width) => {
    if (map) map.anisotropy = COARSE ? 4 : 8;
    material.uniforms.map.value = map;
    material.uniforms.size.value = width || 1024;
    paint();
  };
  const paint = () => { material.uniforms.opacity.value = shown; mesh.visible = Boolean(material.uniforms.map.value) && shown > 0.004; };
  paint();
  return Object.assign(mesh, dresser(put), { put, fade(value) { shown = value; paint(); } });
}
