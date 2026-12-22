// 行星和卫星的球面: 按实测地形打光、互相投影 (日食、月食、光环的影子), 以及大气
//
// 所有计算都在天体自己的坐标里做, 半径 = 1: x 指向本初子午线, y 指向北极, z 指向西经 90°。
// 贴图正中是 0° 经线, 右边是东。坡度贴图的编码见 tools/build-planet-maps.py
const { THREE } = window;

export const MAX_SHADOWS = 4; // 同时可能把影子投在一个天体上的别的天体

/** 一点上能看见太阳的几成: 太阳和挡在前面的天体都是圆面, 有本影、半影, 也有环食 */
const SUNLIGHT = `
  uniform vec3 sun; uniform float sunRadius; uniform vec4 shadows[${MAX_SHADOWS}];
  float sunlight(vec3 p) {
    float light = 1.0;
    for (int i = 0; i < ${MAX_SHADOWS}; i++) {
      if (shadows[i].w <= 0.0) continue;
      vec3 d = shadows[i].xyz - p;
      float away = length(d);
      d /= away;
      if (dot(d, sun) <= 0.0) continue;
      float apart = length(cross(d, sun)), wide = shadows[i].w / away; // 角距离与角半径, 都很小
      float most = min(1.0, (wide * wide) / (sunRadius * sunRadius)); // 正中间时挡住多少
      light *= 1.0 - most * (1.0 - smoothstep(abs(wide - sunRadius), wide + sunRadius, apart));
    }
    return light;
  }`;

const VERTEX = `
  uniform vec3 axes;
  varying vec2 at; varying vec3 p;
  void main() {
    at = uv;
    p = position * axes;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
  }`;

const FRAGMENT = `
  uniform sampler2D map; uniform float mapShift; uniform vec3 colour; uniform float mapped;
  uniform sampler2D relief; uniform float rough;
  uniform vec3 eye, axes; uniform float lunar, limb, exposure, ambient;
  varying vec2 at; varying vec3 p;
  ${SUNLIGHT}
  #ifdef RINGS
    uniform sampler2D rings; uniform vec2 ringSpan;
  #endif
  #ifdef EARTH
    uniform sampler2D layers; uniform float layered, cloudy;
    // 三张灰度图从上到下摞在一起
    float layer(vec2 uv, float i) { return texture2D(layers, vec2(uv.x, (clamp(uv.y, 0.002, 0.998) + i) / 3.0)).r; }
    float lamps(vec2 uv) { return layer(uv, 0.0); }
    float clouds(vec2 uv) { return layer(uv, 1.0); }
    float water(vec2 uv) { return layer(uv, 2.0); }
  #endif
  float slope(float v) { float e = v * 2.0 - 1.0; return 0.8 * sign(e) * pow(abs(e), 1.5); }

  void main() {
    vec2 uv = vec2(at.x + mapShift, 1.0 - at.y); // 贴图第一行是北极
    vec3 ground = mix(colour, texture2D(map, uv).rgb, mapped);
    vec3 up = normalize(p / (axes * axes));
    vec3 view = normalize(eye - p);
    vec3 n = up, east = normalize(vec3(p.z, 0.0, -p.x) + vec3(0.0, 0.0, 1e-6)), north = cross(up, east);
    if (rough > 0.0) { // 上半张是朝东的坡度, 下半张是朝北的
      float v = clamp(uv.y, 0.001, 0.999) * 0.5;
      n = normalize(up - rough * (slope(texture2D(relief, vec2(uv.x, v)).r) * east + slope(texture2D(relief, vec2(uv.x, v + 0.5)).r) * north));
    }

    float facing = dot(up, sun), incoming = max(0.0, dot(n, sun)), outgoing = max(0.02, dot(n, view));
    // 没有大气的岩石表面 (月球、水星) 正对太阳时边缘不变暗: Lommel–Seeliger 与 Lambert 混合, 相位越大越接近后者
    float rocky = lunar * exp(-0.9 * acos(clamp(dot(sun, view), -1.0, 1.0)));
    float shade = mix(incoming, 2.0 * incoming / (incoming + outgoing), rocky) * smoothstep(-0.03, 0.03, facing);
    shade *= mix(1.0, pow(max(0.02, dot(up, view)), 0.45), limb); // 气体行星越往边缘越暗
    float open = sunlight(p);
    #ifdef RINGS
      float reach = -p.y / sun.y; // 朝太阳走多远穿过光环所在的平面
      if (reach > 0.0) {
        float r = length((p + reach * sun).xz);
        // 贴图里是垂直方向挡住多少; 阳光斜着穿过去, 走的路更长
        if (r > ringSpan.x && r < ringSpan.y) open *= pow(max(0.004, 1.0 - texture2D(rings, vec2((r - ringSpan.x) / (ringSpan.y - ringSpan.x), 0.5)).r), 1.0 / max(0.03, abs(sun.y)));
      }
    #endif

    vec3 light = vec3(shade * open);
    #ifdef COPPER
      light += vec3(0.075, 0.018, 0.006) * shade * (1.0 - open); // 月全食: 地球大气折过来的一点红光
    #endif
    vec3 seen = ground * (light * exposure + ambient);

    #ifdef EARTH
      if (layered > 0.0) {
        float day = shade * open;
        vec2 toSun = vec2(dot(sun, east) / max(0.2, length(p.xz)) * 0.5, -dot(sun, north)) * 0.0007 / max(0.2, facing);
        float cover = clouds(uv) * cloudy, below = clouds(uv + toSun) * cloudy; // 云, 以及云投在地上的影子
        float sea = water(uv);
        vec3 h = normalize(sun + view);
        float glint = pow(max(0.0, dot(up, h)), 180.0) * sea * 0.14; // 太阳在海面上的倒影
        vec3 surface = ground * (1.0 - 0.5 * below * (1.0 - cover));
        seen = surface * (day * exposure + ambient) + vec3(1.0, 0.93, 0.8) * glint * day * (1.0 - below);
        seen = mix(seen, vec3(0.93, 0.95, 0.98) * (pow(max(0.0, facing), 0.85) * smoothstep(-0.03, 0.05, facing) * open * exposure * 0.94 + ambient * 0.6), cover * 0.94);
        float dark = 1.0 - smoothstep(-0.12, 0.06, facing) * open;
        seen += ground * vec3(0.028, 0.032, 0.075) * dark * (1.0 - cover); // 夜里的陆地泛一点蓝, 与地球视图的夜间影像一致
        seen += vec3(1.0, 0.68, 0.36) * lamps(uv) * dark * (1.0 - 0.75 * cover) * layered * 0.95;
      }
    #endif
    gl_FragColor = vec4(seen, 1.0);
    #include <colorspace_fragment>
  }`;

const BLANK = new THREE.DataTexture(new Uint8Array([128, 128, 128, 255]), 1, 1);
BLANK.needsUpdate = true;
const BALL = new THREE.SphereGeometry(1, 224, 144), COARSE_BALL = new THREE.SphereGeometry(1, 48, 32);

/**
 * options:
 *   colour   贴图到之前的颜色 (线性)
 *   axes     三个方向的半径
 *   lunar    0–1, 没有大气的岩石表面用 1
 *   limb     0–1, 气体行星越往边缘越暗
 *   rough    地形的起伏放大几倍。1 是真实的
 *   kind     'earth' | 'rings' | 'copper' (会被地球的影子染红) | undefined
 */
export function createGlobe({ colour, axes = [1, 1, 1], lunar = 0, limb = 0, rough = 1, exposure = 1.12, ambient = 0.022, kind }) {
  const material = new THREE.ShaderMaterial({
    defines: { earth: { EARTH: '' }, rings: { RINGS: '' }, copper: { COPPER: '' } }[kind] || {},
    uniforms: {
      map: { value: BLANK }, mapShift: { value: 0 }, mapped: { value: 0 }, colour: { value: new THREE.Vector3(...colour) },
      relief: { value: BLANK }, rough: { value: 0 }, layers: { value: BLANK }, layered: { value: 0 }, cloudy: { value: 0 },
      sun: { value: new THREE.Vector3(1, 0, 0) }, sunRadius: { value: 0.005 }, shadows: { value: Array.from({ length: MAX_SHADOWS }, () => new THREE.Vector4()) },
      eye: { value: new THREE.Vector3(0, 0, 5) }, axes: { value: new THREE.Vector3(...axes) }, lunar: { value: lunar }, limb: { value: limb },
      exposure: { value: exposure }, ambient: { value: ambient }, rings: { value: BLANK }, ringSpan: { value: new THREE.Vector2(1.2, 2.3) },
    },
    vertexShader: VERTEX, fragmentShader: FRAGMENT,
  });
  const mesh = new THREE.Mesh(COARSE_BALL, material);
  const { uniforms } = material;
  return Object.assign(mesh, {
    uniforms,
    /** 屏幕上只有几十个像素宽时, 用面少的球 */
    refine(across) { mesh.geometry = across > 90 ? BALL : COARSE_BALL; },
    /** 换上贴图; null 表示拿掉。name: map | relief | layers | rings */
    wear(name, texture) {
      uniforms[name].value = texture || BLANK;
      if (name === 'map') uniforms.mapped.value = texture ? 1 : 0;
      if (name === 'relief') uniforms.rough.value = texture ? rough : 0;
      if (name === 'layers') uniforms.layered.value = uniforms.cloudy.value = texture ? 1 : 0;
    },
  });
}

// ── 大气 ──────────────────────────────────────────────────
/**
 * 罩在球面外的一层: 沿视线把散射光加起来。日落处自然发红, 边缘自然发蓝。
 * height  标高 / 半径: 每升高这么多, 空气稀薄到 1/e
 * scatter 每走一个半径散射掉多少 (红、绿、蓝)
 * dust    大颗粒 (尘埃、霾) 的散射与颜色, 迎着太阳看时特别亮
 */
export function createAtmosphere({ height, scatter, dust = [0, 0, 0], forward = 0.75, strength = 1 }) {
  const top = 1 + height * 9;
  const material = new THREE.ShaderMaterial({
    uniforms: {
      sun: { value: new THREE.Vector3(1, 0, 0) }, sunRadius: { value: 0.005 }, shadows: { value: Array.from({ length: MAX_SHADOWS }, () => new THREE.Vector4()) },
      eye: { value: new THREE.Vector3(0, 0, 5) }, opacity: { value: 1 },
    },
    vertexShader: `
      varying vec3 p;
      void main() { p = position * ${top.toFixed(6)}; gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0); }`,
    fragmentShader: `
      uniform vec3 eye; uniform float opacity; varying vec3 p;
      ${SUNLIGHT}
      const float H = ${height.toFixed(7)}, X = ${(1 / height).toFixed(4)}, TOP = ${top.toFixed(6)};
      const vec3 RAY = vec3(${scatter.map((v) => v.toFixed(4)).join(', ')}), DUST = vec3(${dust.map((v) => v.toFixed(4)).join(', ')});
      // 从高度 h (以标高计) 朝天顶角余弦 c 的方向看出去, 一路上有多少空气 (Schüler 2012 对 Chapman 函数的近似), 以标高计
      float air(float h, float c) {
        float s = sqrt(X + h);
        if (c >= 0.0) return s / (s * c + 1.0) * exp(-h);
        float x0 = sqrt(1.0 - c * c) * (X + h);
        return 2.0 * sqrt(x0) * exp(min(30.0, X - x0)) - s / (1.0 - s * c) * exp(-h);
      }
      void main() {
        vec3 o = eye, d = normalize(p - o), s = sun;
        float b = dot(o, d), c = dot(o, o);
        float outer = b * b - c + TOP * TOP;
        if (outer <= 0.0) discard;
        float inner = b * b - c + 1.0;
        float from = max(0.0, -b - sqrt(outer)), to = -b + sqrt(outer);
        bool lands = inner > 0.0 && -b - sqrt(inner) > 0.0;
        if (lands) to = -b - sqrt(inner);
        const int STEPS = 14;
        float along = (to - from) / float(STEPS), behind = 0.0;
        vec3 sum = vec3(0.0);
        for (int i = 0; i < STEPS; i++) {
          vec3 x = o + d * (from + along * (float(i) + 0.5));
          float r = length(x), h = max(0.0, (r - 1.0) / H), thin = exp(-h);
          behind += thin * along * 0.5;
          float zenith = dot(x, s) / r, grazing = sqrt(max(0.0, 1.0 - zenith * zenith)) * r;
          float lit = zenith >= 0.0 ? 1.0 : smoothstep(1.0 - sunRadius, 1.0 + sunRadius, grazing); // 太阳在地平线下面
          if (lit > 0.0) {
            vec3 through = exp(-(RAY + DUST) * (behind + air(h, zenith) * H));
            sum += thin * through * lit * sunlight(x);
          }
          behind += thin * along * 0.5;
        }
        float mu = dot(d, s), g = ${forward.toFixed(3)};
        float rayleigh = 0.75 * (1.0 + mu * mu), mie = (1.0 - g * g) / pow(1.0 + g * g - 2.0 * g * mu, 1.5);
        // 除以“阳光直射下一张白纸有多亮”, 就能和地面用同一套曝光
        vec3 glow = sum * (RAY * rayleigh + DUST * mie) * 0.25 * along * ${strength.toFixed(3)};
        vec3 dim = exp(-(RAY + DUST) * behind);
        float cover = clamp(1.0 - dot(dim, vec3(0.3333)), 0.0, 1.0);
        glow = 1.0 - exp(-glow * 1.12);
        gl_FragColor = vec4(glow * opacity, 1.0);
        #include <colorspace_fragment>
        gl_FragColor.a = cover * opacity;
      }`,
    transparent: true, depthWrite: false,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
  });
  const mesh = new THREE.Mesh(BALL, material);
  return Object.assign(mesh, { uniforms: material.uniforms });
}
