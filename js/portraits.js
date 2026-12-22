// 一个个真实的星系: 照片按它们真实的大小、位置和朝向摆在空间里。清单在 js/catalog-galaxies.js, 照片由 tools/build-gallery.py 生成
//
// 照片只在看得清的时候才下载: 先用小图, 走近了换大图, 走远了把显存还回去
import { smoothed, unfold } from './abel.js';
import { discBasis } from './astro.js';
import { galaxyDisc } from './galaxy-disc.js';
import { dresser } from './maps.js';
import { fromSky } from './view-kit.js';

const { THREE } = window;
const COARSE = matchMedia('(pointer: coarse)').matches;
const SMALL = 384, LARGE = COARSE ? 1024 : 0;       // 小图和大图各多宽, 0 是原大
const TALL = 0.42;                                  // 侧面的照片, 高是宽的这么多 (tools/build-gallery.py)
const SHAPE = { thick: 0.014, bulge: [0.032, 0.09], dust: 9 };
export const photoOf = (id) => `textures/galaxies/${id}.webp`;

/** 一张黑底的照片, 黑色是透明的 */
export function photoPlane(radius, tall = 1) {
  const material = new THREE.ShaderMaterial({
    uniforms: { map: { value: null }, opacity: { value: 1 } },
    vertexShader: 'varying vec2 at; void main() { at = vec2(uv.x, 1.0 - uv.y); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `
      uniform sampler2D map; uniform float opacity; varying vec2 at;
      void main() {
        vec3 light = texture2D(map, at).rgb;
        float a = max(light.r, max(light.g, light.b));
        if (a < 0.004) discard;
        gl_FragColor = vec4(light, a) * opacity;
      }`,
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2 * tall), material);
  mesh.scale.setScalar(radius);
  let shown = 1;
  const paint = () => { material.uniforms.opacity.value = shown; mesh.visible = Boolean(material.uniforms.map.value) && shown > 0.004; };
  const dress = dresser((map) => { if (map) map.anisotropy = 4; material.uniforms.map.value = map; paint(); });
  paint();
  return Object.assign(mesh, dress, { fade(value) { shown = value; paint(); } });
}

/** 侧面的照片 → 推算出来的正面, 一圈圈都是平滑的 */
async function guessFace(path) {
  const response = await fetch(path);
  if (!response.ok) throw new Error(`${path} ${response.status}`);
  const image = await createImageBitmap(await response.blob());
  const width = 192, height = Math.round(width * TALL), canvas = document.createElement('canvas');
  Object.assign(canvas, { width, height });
  const context = canvas.getContext('2d', { willReadFrequently: true });
  context.drawImage(image, 0, 0, width, height);
  image.close();
  const { data } = context.getImageData(0, 0, width, height);
  const rings = [0, 1, 2].map((c) => {
    const column = new Array(width / 2).fill(0);
    for (let x = 0; x < width; x++) { const at = Math.floor(Math.abs(x + 0.5 - width / 2)); for (let y = 0; y < height; y++) column[at] += data[(y * width + x) * 4 + c]; }
    return smoothed(unfold(smoothed(column, 3)), 3);
  });
  const top = Math.max(...rings.flat()) || 1, size = 256, pixels = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const r = Math.min(1, Math.hypot(x + 0.5 - size / 2, y + 0.5 - size / 2) / (size / 2)) * (width / 2 - 1), i = Math.floor(r);
    rings.forEach((ring, c) => { pixels[(y * size + x) * 4 + c] = 185 * (((ring[i] * (i + 1 - r) + (ring[i + 1] ?? 0) * (r - i)) / top) ** 0.8) * Math.min(1, (width / 2 - 1 - r) / 14); });
    pixels[(y * size + x) * 4 + 3] = 255;
  }
  const map = new THREE.DataTexture(pixels, size, size);
  Object.assign(map, { minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: true, needsUpdate: true });
  return map;
}

/** 侧对着我们的盘: 平着看是照片, 绕着它转, 照片跟着转; 升到盘面上方, 换成推算出来的正面 */
function edgeOn(radius, invalidate) {
  const group = new THREE.Group();
  const photo = photoPlane(radius, TALL);
  const face = galaxyDisc(radius, { ...SHAPE, thick: 0.02, dust: 20, clear: true });
  group.add(photo, face);
  let shown = 1, guess = null, lift = 0;
  const paint = () => {
    const over = THREE.MathUtils.smoothstep(lift, 0.13, 0.36);
    photo.fade(shown * (1 - over));
    face.fade(shown * over);
  };
  return Object.assign(group, {
    worn: photo.worn, wear: photo.wear, bare: photo.bare,
    fade(value) { shown = value; paint(); },
    /** toward: 从星系指向镜头; pole: 盘的转轴 */
    turn(toward, pole, path) {
      lift = Math.abs(toward.dot(pole));
      if (lift > 0.1 && shown > 0.3) guess ??= guessFace(path).then((map) => { face.put(map, map.image.width); paint(); invalidate(); }).catch(console.warn);
      paint();
    },
    photo, face,
  });
}

/**
 * 该不该显示、穿多大的图。one: { mesh, path, across: 看上去有多大 (像素), shown, idle, most }, 记着上次的状态
 * least: 多大才开始看得出是照片
 */
export function keepDressed(one, view, least = 5) {
  const { mesh, path } = one, now = performance.now();
  if (one.across < least * 0.8) {
    one.shown = 0;
    mesh.fade(0);
    if (mesh.worn() && now - one.idle > 4000) mesh.bare();
    return false;
  }
  one.idle = now;
  const most = one.across * view.renderer.getPixelRatio() > SMALL * 1.1 ? LARGE : SMALL;
  if (!mesh.worn() || most === LARGE || one.most === SMALL) { // 已经穿着大图就不换回小图
    if (one.most !== most || !mesh.worn()) { one.most = most; mesh.wear(path, most)?.then((width) => width && view.invalidate()); }
  }
  one.shown = mesh.worn() ? THREE.MathUtils.smoothstep(one.across, least, least * 2.6) : 0;
  return true;
}

/** view: createSpaceView 的返回值。unit: 角分 → 场景单位要乘的数由距离算出, 所以 at 必须是以太阳为原点的位置 */
export function createPortraits(view) {
  const all = new Map();
  const x = new THREE.Vector3(), y = new THREE.Vector3(), toward = new THREE.Vector3(), basis = new THREE.Matrix4();
  const axes = (ra, dec, pa, incl) => Object.fromEntries(Object.entries(discBasis(ra, dec, pa, incl)).map(([name, axis]) => [name, fromSky(axis)]));

  return {
    all,
    /** entry: catalog-galaxies.js 里的一条, 加上 at: 位置。返回 { radius, see, angle } */
    add({ id, ra, dec, look, pa = 0, incl = 0, r, axis = pa, shape = SHAPE, see }, at) {
      const radius = at.length() * r / 3437.747; // 角分 → 弧度 → 场景单位
      const { u, v, normal } = axes(ra, dec, pa, look === 'edge' ? 90 : look === 'ball' ? 0 : incl);
      const earthward = at.clone().normalize().negate();
      const slant = look === 'slant';
      let mesh, angle = earthward, up = v;
      if (look === 'disc' || slant) {
        mesh = galaxyDisc(radius, { ...shape, ...(slant ? { thick: 0.14, bulge: [0, 0.1], dust: 0, turn: pa - axis } : {}), clear: true });
        mesh.quaternion.setFromRotationMatrix(basis.makeBasis(u, v, normal));
        if (slant) mesh.scale.y /= Math.cos(incl * Math.PI / 180);
        const lean = slant ? 0.5 : Math.max(0.8, Math.min(1.2, (incl - 10) * Math.PI / 180)); // 斜着看, 才有立体感; 本来就很斜的, 离实际看到的角度别太远
        angle = normal.clone().multiplyScalar(Math.cos(lean)).addScaledVector(v, -Math.sin(lean));
        up = v.clone().multiplyScalar(Math.cos(lean)).addScaledVector(normal, Math.sin(lean)); // 长轴放平, 远的一侧在上
      } else if (look === 'edge') {
        mesh = edgeOn(radius, view.invalidate);
        angle = earthward.clone().addScaledVector(normal, 0.07);
        up = normal;
      } else mesh = photoPlane(radius);
      mesh.position.copy(at);
      view.scene.add(mesh);
      const one = { id, at, radius, mesh, look, major: u.clone(), pole: normal.clone(), path: photoOf(id), across: 0, shown: 0, idle: 0, see: see ?? radius * (look === 'edge' ? 2.7 : 3.1), angle, up: up.clone().normalize() };
      all.set(id, one);
      return one;
    },

    /** 离得近时, 画面该以哪个方向为上: 长轴放平 */
    up({ target, distance }) {
      let best = null, weight = 0;
      for (const { at, see, radius, up } of all.values()) {
        const off = target.distanceTo(at) / (distance * 0.6 + radius);
        if (off > 1.2 || distance > see * 24) continue;
        const near = (1 - THREE.MathUtils.smoothstep(Math.log(distance / see), 1.3, 3.1)) * (1 - THREE.MathUtils.smoothstep(off, 0.35, 1.2));
        if (near > weight) { weight = near; best = up; }
      }
      return best && { up: best, weight, soft: true };
    },

    /** 每次绘制之前: 该显示的显示, 该转向镜头的转向镜头。least: 多大 (像素) 才开始看得出是照片 */
    update(camera, { least = 5 } = {}) {
      for (const one of all.values()) {
        const { mesh, at, radius, look, major, pole } = one;
        toward.copy(camera.position).sub(at);
        one.across = 2 * radius * view.pixelsPerUnit(Math.max(toward.length(), radius * 0.2));
        if (!keepDressed(one, view, least)) continue;
        toward.normalize();
        if (look === 'ball') { // 永远正对镜头, 长轴不跟着歪
          x.copy(major).addScaledVector(toward, -major.dot(toward));
          if (x.lengthSq() < 0.02) x.setFromMatrixColumn(camera.matrixWorld, 0).addScaledVector(toward, -x.dot(toward));
          x.normalize();
          mesh.quaternion.setFromRotationMatrix(basis.makeBasis(x, y.crossVectors(toward, x), toward));
        } else if (look === 'edge') { // 绕着盘的转轴转, 始终侧对着我们
          x.crossVectors(pole, toward);
          if (x.lengthSq() < 0.001) x.copy(major);
          x.normalize();
          mesh.photo.quaternion.setFromRotationMatrix(basis.makeBasis(x, pole, y.crossVectors(x, pole)));
          mesh.face.quaternion.setFromRotationMatrix(basis.makeBasis(major, y.crossVectors(pole, major), pole));
          mesh.turn(toward, pole, one.path);
        }
        mesh.fade(one.shown);
      }
    },
  };
}
