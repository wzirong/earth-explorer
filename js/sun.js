// 太阳: 边缘昏暗、米粒组织、今天真实的黑子。
// 边缘变暗变红是因为斜着看进去, 看到的是更高、更冷的一层; 三种颜色的系数是实测的
import { MAX_SPOTS } from './sunspots.js';

const { THREE } = window;


/** 光球。半径 1, 坐标与 globe.js 相同 (x 指向卡林顿经度 0°) */
export function createSun() {
  const material = new THREE.ShaderMaterial({
    uniforms: { eye: { value: new THREE.Vector3(0, 0, 5) }, time: { value: 0 }, pixel: { value: 0.01 }, spots: { value: Array.from({ length: MAX_SPOTS }, () => new THREE.Vector4()) } },
    vertexShader: 'varying vec3 p; void main() { p = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `
      uniform vec3 eye; uniform float time, pixel; uniform vec4 spots[${MAX_SPOTS}]; varying vec3 p;
      vec3 hash(vec3 q) { q = fract(q * vec3(0.1031, 0.1030, 0.0973)); q += dot(q, q.yxz + 33.33); return fract((q.xxy + q.yxx) * q.zyx); }
      float noise(vec3 q) {
        vec3 i = floor(q), f = fract(q); f = f * f * (3.0 - 2.0 * f);
        float n = 0.0;
        for (int k = 0; k < 8; k++) { vec3 c = vec3(float(k & 1), float((k >> 1) & 1), float((k >> 2) & 1)); vec3 w = mix(1.0 - f, f, c); n += hash(i + c).x * w.x * w.y * w.z; }
        return n;
      }
      // 米粒: 到最近两个细胞中心的距离差, 细胞之间是一圈暗缝
      float cells(vec3 q) {
        vec3 i = floor(q), f = fract(q); float a = 9.0, b = 9.0;
        for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) for (int z = -1; z <= 1; z++) {
          vec3 c = vec3(float(x), float(y), float(z)); vec3 h = hash(i + c);
          float d = length(c + 0.5 + 0.42 * sin(time * 0.35 + 6.2831 * h) - f);
          if (d < a) { b = a; a = d; } else if (d < b) b = d;
        }
        return smoothstep(0.0, 0.5, b - a);
      }
      // 比一个半像素还细的花纹就不画, 免得闪
      float fine(float size) { return 1.0 - smoothstep(0.25, 0.65, size * pixel); }
      void main() {
        vec3 n = normalize(p); float mu = max(0.03, dot(n, normalize(eye - p)));
        // 边缘昏暗: 蓝光暗得最快, 所以边缘偏橙
        vec3 colour = vec3(1.0, 0.81, 0.47) * vec3(pow(mu, 0.32), pow(mu, 0.62), pow(mu, 1.05));
        float mottle = 0.0;
        mottle += (noise(n * 14.0) - 0.5) * 0.05 + (noise(n * 36.0 + 5.0) - 0.5) * 0.07;
        mottle += (noise(n * 90.0) - 0.5) * 0.12 * fine(90.0) + (noise(n * 210.0) - 0.5) * 0.18 * fine(210.0);
        if (fine(170.0) > 0.0) mottle += (cells(n * 170.0) - 0.75) * 0.20 * fine(170.0) * smoothstep(0.05, 0.4, mu);
        colour *= 1.0 + mottle * vec3(0.55, 1.0, 1.7); // 暗的地方温度低, 偏红
        float faculae = 0.0, dark = 1.0;
        for (int k = 0; k < ${MAX_SPOTS}; k++) {
          float r = spots[k].w;
          if (r <= 0.0) break;
          float d = length(n - spots[k].xyz);
          if (d > r * 7.0) continue;
          float rag = noise(n * (3.0 / r) + float(k)) - 0.5, e = d / r + rag * 0.55; // 边缘参差不齐
          float speckle = noise(n * (9.0 / r) + 7.0 * float(k));
          dark *= 1.0 - 0.80 * (1.0 - smoothstep(0.38, 0.56, e)) - 0.30 * (1.0 - smoothstep(0.85, 1.05, e)) * smoothstep(0.38, 0.56, e);
          dark *= 1.0 - 0.7 * smoothstep(0.74, 0.8, speckle) * (1.0 - smoothstep(1.2, 2.6, d / r)); // 主黑子旁边的小黑子
          faculae += (1.0 - smoothstep(1.0, 5.0, d / r)) * smoothstep(0.45, 0.75, speckle);
        }
        colour *= dark;
        colour *= 1.0 + 0.45 * faculae * (1.0 - smoothstep(0.25, 0.75, mu)); // 光斑: 只有靠近边缘才看得出来
        gl_FragColor = vec4(colour, 1.0);
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 160, 100), material);
  return Object.assign(mesh, { uniforms: material.uniforms });
}

/** 一圈很收敛的光芒: 紧贴边缘最亮, 很快就暗下去 */
export function createCorona() {
  const material = new THREE.ShaderMaterial({
    uniforms: { opacity: { value: 1 } },
    vertexShader: 'varying vec2 at; void main() { at = uv * 2.0 - 1.0; vec4 c = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0); c.xy += position.xy * length(modelMatrix[0].xyz); gl_Position = projectionMatrix * c; }',
    fragmentShader: `
      uniform float opacity; varying vec2 at;
      void main() {
        float r = length(at) * 3.0; if (r > 3.0) discard; // 以太阳半径计
        float glow = pow(max(1.0, r), -7.0) * 0.34 * (1.0 - smoothstep(1.2, 3.0, r));
        gl_FragColor = vec4(vec3(1.0, 0.80, 0.52) * glow * opacity, 1.0);
      }`,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material);
  mesh.frustumCulled = false;
  return Object.assign(mesh, { fade(value) { material.uniforms.opacity.value = value; mesh.visible = value > 0.004; } });
}
