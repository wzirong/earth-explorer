// 生成应用图标 build/icon.png (1024) 和 favicon.png (64): 用自带的地球贴图渲染一颗地球
//
//   node tools/build-icon.mjs        需要 playwright 和能跑 WebGL 的 Chromium
import { createRequire } from 'node:module';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';

const { chromium } = createRequire(import.meta.url)('playwright');
const root = new URL('../', import.meta.url);
const read = (path) => readFileSync(new URL(path, root));
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage();
await page.setContent('<canvas id="out" width="1024" height="1024"></canvas>');
await page.addScriptTag({ content: read('three.min.js').toString() });

const [icon, favicon] = await page.evaluate(async (texture) => {
  const image = new Image();
  image.src = texture;
  await image.decode();
  const map = new THREE.Texture(image);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  map.needsUpdate = true;
  const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true });
  renderer.setSize(2048, 2048);
  const scene = new THREE.Scene();
  const camera = new THREE.OrthographicCamera(-1.2, 1.2, 1.2, -1.2, 0.1, 10);
  camera.position.z = 5;
  const globe = new THREE.Mesh(new THREE.SphereGeometry(1, 128, 96), new THREE.MeshPhongMaterial({ map, shininess: 8, specular: 0x223344 }));
  globe.rotation.set(0.42, -THREE.MathUtils.degToRad(105 + 90), 0); // 正对东经 105 度
  const sun = new THREE.DirectionalLight(0xffffff, 3.4);
  sun.position.set(-2.2, 1.6, 2.4);
  scene.add(globe, sun, new THREE.AmbientLight(0x4a6a90, 0.9));
  renderer.render(scene, camera);

  const draw = (size, inset, plate) => {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = size;
    const c = canvas.getContext('2d');
    c.imageSmoothingQuality = 'high';
    const box = size - inset * 2;
    if (plate) { // macOS 风格的圆角底板
      const fill = c.createLinearGradient(0, inset, 0, size - inset);
      fill.addColorStop(0, '#16233a');
      fill.addColorStop(1, '#05070d');
      c.fillStyle = fill;
      c.beginPath();
      c.roundRect(inset, inset, box, box, box * 0.225);
      c.fill();
      c.clip();
    }
    const globeSize = plate ? box * 0.94 : size * 1.18;
    const glow = c.createRadialGradient(size / 2, size / 2, globeSize * 0.405, size / 2, size / 2, globeSize * 0.45);
    glow.addColorStop(0, 'rgba(120, 200, 255, 0.55)');
    glow.addColorStop(1, 'rgba(120, 200, 255, 0)');
    if (plate) { c.fillStyle = glow; c.fillRect(0, 0, size, size); }
    c.drawImage(renderer.domElement, (size - globeSize) / 2, (size - globeSize) / 2, globeSize, globeSize);
    return canvas.toDataURL('image/png');
  };
  return [draw(1024, 100, true), draw(64, 0, false)];
}, `data:image/jpeg;base64,${read('textures/earth_day.jpg').toString('base64')}`);
await browser.close();

mkdirSync(new URL('build/', root), { recursive: true });
const save = (path, dataUrl) => writeFileSync(new URL(path, root), Buffer.from(dataUrl.split(',')[1], 'base64'));
save('build/icon.png', icon);
save('favicon.png', favicon);
