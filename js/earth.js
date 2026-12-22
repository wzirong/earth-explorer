// 地球视图: Cesium 地球 + NASA 影像 + 城市、边界、晨昏线、时区
import { equatorialToCartesian, subsolarPoint, terminator, wrapDegrees } from './astro.js';
import { LabelLayer } from './labels.js';
import { coarsen } from './outline.js';
import { EARTH_HEIGHT, apparentSize, homeDistance } from './globe-handover.js';
import { dayBefore, dayText, layerById, resolveDay, tileUrl } from './gibs.js';
import { cityWeight } from './search.js';
import { loadStars, starColour, starLook } from './stars.js';
import { SpanGesture } from './span-gesture.js';

const { Cesium } = window;
const HOME = { lat: 25, lon: 105 };
const { min: MIN_HEIGHT, max: MAX_HEIGHT } = EARTH_HEIGHT;
const EARTH_RADIUS = 6.371e6;
const SILENT_MS = 15000; // 这么久一张卫星瓦片都没等到, 就当作连不上

const colour = (css, alpha = 1) => Cesium.Color.fromCssColorString(css).withAlpha(alpha);

export const REGIONS = [
  { id: 'all', name: '全部' },
  { id: 'asia', name: '亚洲', lon: 95, lat: 35, height: 8.5e6 },
  { id: 'europe', name: '欧洲', lon: 12, lat: 50, height: 5e6 },
  { id: 'namerica', name: '北美洲', lon: -98, lat: 40, height: 8e6 },
  { id: 'samerica', name: '南美洲', lon: -60, lat: -18, height: 8e6 },
  { id: 'africa', name: '非洲', lon: 18, lat: 2, height: 9e6 },
  { id: 'oceania', name: '大洋洲', lon: 145, lat: -25, height: 7e6 },
  { id: 'china', name: '中国', lon: 104, lat: 35, height: 5e6 },
];
const inRegion = (city, region) => region.id === 'all' || city.continent === region.name || (region.id === 'china' && city.country.startsWith('中国'));

/**
 * on: { pick(city), hover(city|null, x, y), move({ lat, lon, height, fov }), layer(状态), exit(方向), broken() }
 */
export function createEarth(container, on) {
  const widget = new Cesium.CesiumWidget(container, {
    baseLayer: false,
    skyBox: false, // 换成下面按星表画的真实星空
    skyAtmosphere: new Cesium.SkyAtmosphere(),
    creditContainer: document.createElement('div'), // 影像来源写在状态栏里
    requestRenderMode: true, // 画面不动就不渲染, 省电
    maximumRenderTimeChange: Infinity,
    useBrowserRecommendedResolution: false,
    showRenderLoopErrors: false,
    scene3DOnly: true,
  });
  widget.resolutionScale = Math.min(1, 2 / window.devicePixelRatio); // 最高按 2 倍屏渲染
  const { scene } = widget;
  const { globe, camera } = scene;
  scene.sun = new Cesium.Sun();
  globe.baseColor = colour('#16324a');
  globe.showGroundAtmosphere = true;

  const controls = scene.screenSpaceCameraController;
  controls.minimumZoomDistance = MIN_HEIGHT;
  controls.maximumZoomDistance = MAX_HEIGHT;
  // 与宇宙各视图一致: 左键拖动, 右键旋转视角, 滚轮缩放
  const { CameraEventType, KeyboardEventModifier } = Cesium;
  controls.zoomEventTypes = [CameraEventType.WHEEL, CameraEventType.PINCH];
  controls.tiltEventTypes = [
    CameraEventType.RIGHT_DRAG, CameraEventType.MIDDLE_DRAG, CameraEventType.PINCH,
    { eventType: CameraEventType.LEFT_DRAG, modifier: KeyboardEventModifier.CTRL },
  ];

  // ── 影像 ────────────────────────────────────────────────
  const { imageryLayers } = scene;
  const base = imageryLayers.addImageryProvider(new Cesium.SingleTileImageryProvider({
    url: 'textures/earth_day.jpg', tileWidth: 4096, tileHeight: 2048, rectangle: Cesium.Rectangle.MAX_VALUE,
  })); // 随应用打包的底图: 一打开就有地球, 断网也有

  const options = { lighting: true, terminator: false, borders: true, timezones: false };
  let layer = layerById('blueMarble');
  let satellite = []; // 当前图层在底图之上叠的瓦片层
  let nightLights = null;
  let request = 0;

  const isLit = () => options.lighting && !layer.overlay && layer.id !== 'blackMarble';

  /** onOutcome: 'ready' 画面出来了, 'missing' 服务器说没有这些瓦片, 'silent' 一直不回话 (以后要是来了, 还会再报 'ready') */
  function addTiles(def, day, look, onOutcome = () => {}) {
    const provider = new Cesium.UrlTemplateImageryProvider({ url: tileUrl(def, day), maximumLevel: def.level });
    let loaded = 0, failed = 0, outcome = null, waiting = 0;
    const settle = (result) => { outcome = result; onOutcome(result); };
    const wait = () => {
      waiting = setTimeout(() => {
        if (loaded || outcome) return;
        if (document.hidden || !widget.useDefaultRenderLoop) wait(); // 画面停着的时候本来就不下载
        else settle('silent');
      }, SILENT_MS);
    };
    const load = provider.requestImage.bind(provider);
    provider.requestImage = (...args) => {
      const promise = load(...args);
      if (promise && !waiting) wait();
      promise?.then(() => { if (++loaded === 6 && (!outcome || outcome === 'silent')) settle('ready'); }, () => {});
      return promise;
    };
    provider.errorEvent.addEventListener(() => {
      if (++failed >= 4 && failed >= loaded / 4 && (!outcome || outcome === 'ready')) settle('missing');
    });
    const tiles = imageryLayers.addImageryProvider(provider);
    Object.assign(tiles, look);
    satellite.push(tiles);
    return tiles;
  }

  function showLayer(def, day, token, retries) {
    for (const old of satellite) imageryLayers.remove(old);
    satellite = [];
    nightLights = null;
    globe.enableLighting = isLit();
    base.show = def.id !== 'none';
    // 数据图层下面的底图压暗去色, 色标才读得准
    base.brightness = def.overlay ? 0.42 : 1;
    base.saturation = def.overlay ? 0.25 : 1;
    if (def.layer) {
      addTiles(def, day, {}, (outcome) => {
        if (token !== request) return;
        if (outcome === 'missing' && !def.day && retries) showLayer(def, dayBefore(day), token, retries - 1);
        else on.layer({ def, lit: isLit(), state: outcome === 'ready' ? 'ready' : 'failed', day: dayText(def, day) });
      });
      // 夜晚那一半换成城市灯火
      if (isLit()) {
        const night = layerById('blackMarble');
        nightLights = addTiles(night, night.day, { dayAlpha: 0, nightAlpha: 1, brightness: 2.6, contrast: 1.15 });
      }
      on.layer({ def, lit: isLit(), state: 'loading', day: dayText(def, day) });
    }
    refreshLineStyle();
    scene.requestRender();
  }

  async function setLayer(id) {
    layer = layerById(id) || layer;
    const def = layer;
    const token = ++request;
    on.layer({ def, lit: isLit(), state: def.layer ? 'loading' : 'ready', day: '' });
    const day = def.layer ? await resolveDay(def) : null;
    if (token === request) showLayer(def, day, token, 2); // 否则: 等日期时又换了图层
  }

  // 远看是真实的昼夜; 拉近到看一座城市时, 渐渐变成处处明亮的地图, 否则夜里什么也看不清
  const NEAR = 1.2e6, FAR = 4e6;
  globe.lightingFadeOutDistance = EARTH_RADIUS + NEAR;
  globe.lightingFadeInDistance = EARTH_RADIUS + FAR;
  function fadeNight() {
    if (!nightLights) return;
    const t = (camera.positionCartographic.height - NEAR) / (FAR - NEAR);
    nightLights.nightAlpha = Math.max(0, Math.min(1, t));
  }

  // ── 边界、晨昏线、时区 ──────────────────────────────────
  // 每组边界线备三份, 镜头低于 below 米时用哪一份。tolerance、islet 见 outline.js
  const DETAIL = [{ below: 1.5e6 }, { below: 7e6, tolerance: 0.03, islet: 0.06 }, { below: Infinity, tolerance: 0.12, islet: 0.3 }];
  const lines = {}; // 名字 → { on: 要不要画, drawn: 正在画的是哪一份, batches: 三份 }

  function lineBatch(paths, css, alpha, width) {
    const color = Cesium.ColorGeometryInstanceAttribute.fromColor(colour(css, alpha));
    return scene.primitives.add(new Cesium.Primitive({
      geometryInstances: paths.map((path) => new Cesium.GeometryInstance({
        geometry: new Cesium.PolylineGeometry({
          positions: Cesium.Cartesian3.fromDegreesArray(path), width, arcType: Cesium.ArcType.NONE,
          vertexFormat: Cesium.PolylineColorAppearance.VERTEX_FORMAT,
        }),
        attributes: { color },
      })),
      appearance: new Cesium.PolylineColorAppearance({ translucent: true }),
    }));
  }

  function lineSet(paths, css, alpha, width) {
    const batches = DETAIL.map(({ tolerance, islet }) => {
      const { lines: outline, islets } = tolerance ? coarsen(paths, tolerance, islet) : { lines: paths, islets: [] };
      const specks = scene.primitives.add(new Cesium.PointPrimitiveCollection());
      for (const [lon, lat] of islets) specks.add({ position: Cesium.Cartesian3.fromDegrees(lon, lat, 1000), pixelSize: 1.5, color: colour(css, alpha) });
      return { outline: lineBatch(outline, css, alpha, width), specks };
    });
    return { on: false, drawn: -1, batches };
  }

  async function loadBorders() {
    const response = await fetch('data/borders.json');
    if (!response.ok) throw new Error(`borders ${response.status}`);
    const { land, coast, china } = await response.json();
    lines.land = lineSet(land, '#ffffff', 0.34, 1);
    lines.china = lineSet(china, '#ffffff', 0.5, 1.2);
    lines.coast = lineSet(coast, '#9fd8f0', 0.5, 1);
    refreshLineStyle();
  }

  // 影像本身就看得出海岸线, 只有数据图层和纯色地球才需要描出来
  function refreshLineStyle() {
    if (!lines.land) return;
    lines.land.on = options.borders;
    lines.china.on = options.borders;
    lines.coast.on = options.borders && (Boolean(layer.overlay) || layer.id === 'none');
    scene.requestRender();
  }

  /** 每画一帧前: 按镜头高低换用粗细合适的一份。新的那份还没准备好时, 旧的先顶着, 线不会闪一下 */
  function pickDetail() {
    const { height } = camera.positionCartographic;
    const level = DETAIL.findIndex(({ below }) => height < below);
    for (const set of Object.values(lines)) {
      if (set.batches[level].outline.ready) set.drawn = level;
      set.batches.forEach(({ outline, specks }, i) => { outline.show = set.on && (i === level || i === set.drawn); specks.show = set.on && i === level; });
      if (set.on && set.drawn !== level) scene.requestRender();
    }
  }

  const moving = scene.primitives.add(new Cesium.PolylineCollection());
  const dayNightLine = moving.add({
    width: 1.6, show: false, material: Cesium.Material.fromType('Color', { color: colour('#ffd98a', 0.85) }),
  });
  const zoneLines = [];

  function setOption(name, value) {
    options[name] = value;
    if (name === 'borders') refreshLineStyle();
    if (name === 'lighting') setLayer(layer.id);
    if (name === 'terminator') { dayNightLine.show = value; followSun(); }
    if (name === 'timezones') {
      // 理论时区: 每 15° 一个, 中央经线是 15° 的倍数, 交界在两条中央经线正中间
      if (value && !zoneLines.length) {
        for (let lon = -172.5; lon < 180; lon += 15) {
          const path = [];
          for (let lat = -88; lat <= 88; lat += 4) path.push(lon, lat);
          zoneLines.push(moving.add({
            positions: Cesium.Cartesian3.fromDegreesArray(path), width: 1,
            material: Cesium.Material.fromType('Color', { color: colour('#ffb74d', 0.45) }),
          }));
        }
      }
      for (const line of zoneLines) line.show = value;
    }
    scene.requestRender();
  }

  function followSun() {
    const now = new Date();
    widget.clock.currentTime = Cesium.JulianDate.fromDate(now);
    if (options.terminator) dayNightLine.positions = terminator(now).map(([lon, lat]) => Cesium.Cartesian3.fromDegrees(lon, lat, 8000));
    scene.requestRender();
  }

  // ── 星空 ────────────────────────────────────────────────
  // 星星是“无穷远”的: 每帧把整片星空挪到相机所在处, 再按地球自转角转过来
  const SKY_RADIUS = 3e8;
  async function loadSky() {
    const sky = scene.primitives.add(new Cesium.PointPrimitiveCollection({ blendOption: Cesium.BlendOption.TRANSLUCENT }));
    for (const [ra, dec, magnitude, bv] of await loadStars()) {
      const { x, y, z } = equatorialToCartesian(ra, dec, SKY_RADIUS);
      const [pixelSize, alpha] = starLook(magnitude);
      sky.add({ position: new Cesium.Cartesian3(x, y, z), pixelSize, color: new Cesium.Color(...starColour(bv), alpha) });
    }
    scene.preRender.addEventListener(() => {
      const turn = Cesium.Transforms.computeTemeToPseudoFixedMatrix(widget.clock.currentTime);
      sky.modelMatrix = Cesium.Matrix4.fromRotationTranslation(turn, camera.positionWC, sky.modelMatrix);
    });
    scene.requestRender();
  }

  // ── 城市 ────────────────────────────────────────────────
  const points = scene.primitives.add(new Cesium.PointPrimitiveCollection());
  const labels = new LabelLayer(container);
  const cityById = new Map();
  let cities = [];
  let region = REGIONS[0];

  const visibleFrom = (pop) => (pop > 2e6 ? 1e9 : pop > 8e5 ? 1.7e7 : pop > 3e5 ? 1.1e7 : 7e6);

  function setCities(list) {
    cities = list.map((city, i) => ({
      ...city, id: `city-${i}`, position: Cesium.Cartesian3.fromDegrees(city.lon, city.lat, 2000), size: 2.5 + 6 * cityWeight(city.pop) ** 5,
    }));
    for (const city of cities) {
      cityById.set(city.id, city);
      city.label = { id: city.id, text: city.zh, kind: 'city', priority: 10 * cityWeight(city.pop) };
      city.point = points.add({
        id: city, position: city.position, pixelSize: city.size,
        scaleByDistance: new Cesium.NearFarScalar(2e6, 1.6, 2.2e7, 0.7),
        // 小城市拉近了才出现, 远看只留大城市
        distanceDisplayCondition: new Cesium.DistanceDisplayCondition(0, visibleFrom(city.pop)),
      });
    }
    paintCities();
  }

  /** 有生活成本数据的城市更亮 */
  function paintCities() {
    for (const { point, hasCost } of cities) {
      point.color = colour('#ffe27a', hasCost ? 1 : 0.72);
      point.outlineColor = colour('#1a1200', 0.4);
      point.outlineWidth = 0.8;
    }
    scene.requestRender();
  }

  function markCosts(hasCost) {
    for (const city of cities) city.hasCost = hasCost(city);
    paintCities();
  }

  function setRegion(id) {
    region = REGIONS.find((item) => item.id === id) || REGIONS[0];
    let count = 0;
    for (const city of cities) {
      city.point.show = inRegion(city, region);
      count += city.point.show;
    }
    scene.requestRender();
    return count;
  }

  const zoneLabels = Array.from({ length: 24 }, (_, i) => {
    const hours = i - 11;
    return { hours, item: { id: `utc${hours}`, text: `UTC${hours < 0 ? '−' : '+'}${Math.abs(hours)}`, kind: 'zone', priority: 30 } };
  });
  const sunLabel = { id: 'subsolar', text: '☀ 太阳直射点', kind: 'sun', priority: 20 };

  const scratch = new Cesium.Cartesian2();
  function layoutLabels() {
    const occluder = new Cesium.EllipsoidalOccluder(Cesium.Ellipsoid.WGS84, camera.positionWC);
    const place = camera.positionCartographic;
    const height = place.height;
    const out = [];
    const push = (item, position, gap) => {
      if (!occluder.isPointVisible(position)) return;
      const at = Cesium.SceneTransforms.worldToWindowCoordinates(scene, position, scratch);
      if (at) out.push({ item, x: at.x, y: at.y, gap });
    };
    // 越近显示越多: 远看只有大城市, 拉近后小城市也有名字
    const threshold = 10 * Math.min(0.97, 0.62 + 0.115 * Math.log10(Math.max(height, 1e5) / 1e5));
    for (const city of cities) if (city.point.show && city.label.priority > threshold && height < visibleFrom(city.pop)) push(city.label, city.position, city.size / 2 + 4);
    if (options.timezones) {
      const lat = Math.max(-60, Math.min(60, Cesium.Math.toDegrees(place.latitude)));
      for (const { hours, item } of zoneLabels) push(item, Cesium.Cartesian3.fromDegrees(hours * 15, lat, 0), 0);
    }
    if (options.terminator) {
      const sun = subsolarPoint(new Date());
      push(sunLabel, Cesium.Cartesian3.fromDegrees(sun.lon, sun.lat, 0), 6);
    }
    const free = insets();
    labels.layout(out, free, free.blocked);
  }

  let insets = () => ({ left: 0, top: 0, right: container.clientWidth, bottom: container.clientHeight });

  // ── 相机 ────────────────────────────────────────────────
  const halfWidth = () => Math.atan(Math.tan(camera.frustum.fovy / 2) * camera.frustum.aspectRatio);

  /** 整个地球刚好放得下的高度, 竖屏手机上要退得更远 */
  function homeHeight() {
    return Math.min(MAX_HEIGHT * 0.8, EARTH_RADIUS * (homeDistance(container.clientWidth / container.clientHeight) - 1));
  }

  function flyTo({ lat, lon, height }, seconds = 1.8) {
    camera.cancelFlight();
    toGo = 0;
    const destination = Cesium.Cartesian3.fromDegrees(lon, lat, height);
    if (seconds <= 0) camera.setView({ destination });
    else camera.flyTo({ destination, duration: seconds });
    scene.requestRender();
  }

  const home = () => ({ ...HOME, height: homeHeight() });

  function report() {
    const { latitude, longitude, height } = camera.positionCartographic;
    on.move({
      lat: Cesium.Math.toDegrees(latitude), lon: Cesium.Math.toDegrees(longitude), height,
      fov: 2 * height * Math.tan(halfWidth()),
    });
  }

  // 键盘缩放。连按几下、按住不放, 没走完的都累加起来, 每一帧走掉一部分
  let toGo = 0; // 还差多少, 取对数
  let glideFrame = 0;
  let glidedAt = 0;

  /** factor > 1 拉远, < 1 拉近。held: 按住不放时的连发, 到头就停; 重新按一下才去太阳系 */
  function zoom(factor, held = false) {
    if (factor > 1 && camera.positionCartographic.height >= MAX_HEIGHT * 0.97) { if (!held) on.exit(1); return; }
    camera.cancelFlight();
    const span = Math.log(factor);
    toGo = Math.sign(toGo) === Math.sign(span) ? toGo + span : span; // 反着按就马上掉头
    if (glideFrame) return;
    glidedAt = performance.now();
    glideFrame = requestAnimationFrame(glide);
  }

  function glide(time) {
    const seconds = Math.min(0.1, Math.max(0, (time - glidedAt) / 1000));
    glidedAt = time;
    const step = Math.abs(toGo) < 0.003 ? toGo : toGo * (1 - Math.exp(-12 * seconds));
    toGo -= step;
    approach(Math.exp(step));
    scene.requestRender();
    glideFrame = toGo ? requestAnimationFrame(glide) : 0;
  }

  /** 离画面正中看着的地方是原来的 scale 倍远, 镜头朝向不变 */
  function approach(scale) {
    const centre = new Cesium.Cartesian2(container.clientWidth / 2, container.clientHeight / 2);
    const aim = camera.pickEllipsoid(centre);
    const from = camera.positionWC, { height } = camera.positionCartographic;
    const { WGS84 } = Cesium.Ellipsoid, { Cartesian3 } = Cesium;
    // 正中是天空时, 就地升降
    const ahead = aim ? camera.directionWC : Cartesian3.negate(WGS84.geodeticSurfaceNormal(from), new Cartesian3());
    let distance = (aim ? Cartesian3.distance(from, aim) : height) * (1 - scale);
    const next = Cartesian3.add(from, Cartesian3.multiplyByScalar(ahead, distance, new Cartesian3()), new Cartesian3());
    const arrived = WGS84.cartesianToCartographic(next).height;
    const limit = scale < 1 ? MIN_HEIGHT : MAX_HEIGHT;
    if (scale < 1 ? arrived < limit : arrived > limit) { distance *= Math.max(0, (height - limit) / (height - arrived)); toGo = 0; }
    camera.move(ahead, distance);
  }

  // 已经退到最远还在往外滚 → 去太阳系
  new SpanGesture(container, {
    atLimit: (direction) => direction > 0 && camera.positionCartographic.height >= MAX_HEIGHT * 0.97, onExit: on.exit,
  });

  scene.preRender.addEventListener(() => { fadeNight(); pickDetail(); layoutLabels(); });
  scene.postRender.addEventListener(() => {
    report();
    if (pointedFrom && !camera.positionWC.equalsEpsilon(pointedFrom, 0, 1)) unpoint();
  });
  setInterval(followSun, 60000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) followSun(); });

  // ── 点击与悬停 ──────────────────────────────────────────
  const handler = new Cesium.ScreenSpaceEventHandler(scene.canvas);
  const cityAt = (position, reach) => {
    const labelled = cityById.get(labels.hit(position.x, position.y));
    if (labelled) return labelled;
    const id = scene.pick(position, reach, reach)?.id;
    return id?.zh ? id : null;
  };
  const coarse = matchMedia('(pointer: coarse)').matches;
  handler.setInputAction(({ position }) => {
    const city = cityAt(position, coarse ? 32 : 14);
    if (city) on.pick(city);
  }, Cesium.ScreenSpaceEventType.LEFT_CLICK);
  let hoverFrame = 0;
  let pointedFrom = null; // 指着一座城市时, 镜头在哪。镜头一动, 鼠标底下就不是它了
  function unpoint() {
    cancelAnimationFrame(hoverFrame);
    hoverFrame = 0;
    pointedFrom = null;
    scene.canvas.style.cursor = '';
    labels.mark('hot', null);
    on.hover(null);
  }
  scene.canvas.addEventListener('pointerleave', unpoint);
  handler.setInputAction(({ endPosition }) => {
    if (coarse || hoverFrame) return;
    const at = endPosition.clone();
    hoverFrame = requestAnimationFrame(() => {
      hoverFrame = 0;
      const city = cityAt(at, 9);
      pointedFrom = city ? camera.positionWC.clone() : null;
      scene.canvas.style.cursor = city ? 'pointer' : '';
      labels.mark('hot', city?.id);
      on.hover(city, at.x, at.y);
    });
  }, Cesium.ScreenSpaceEventType.MOUSE_MOVE);

  // 手机切到后台时系统常会收回显存; 渲染出错也一样: Cesium 自己恢复不了, 只能重新载入
  let broken = false;
  function breakDown(error) {
    if (broken) return;
    broken = true;
    console.error(error);
    on.broken();
  }
  scene.renderError.addEventListener((_scene, error) => breakDown(error));
  scene.canvas.addEventListener('webglcontextlost', () => breakDown(new Error('WebGL context lost')));

  followSun();
  loadBorders().catch((error) => console.warn('边界加载失败', error));
  loadSky().catch((error) => console.warn('星空加载失败', error));

  return {
    widget, home, flyTo, zoom, setLayer, setOption, setCities, markCosts, setRegion,
    options, labels,
    get layer() { return layer; },
    get cities() { return cities; },
    get broken() { return broken; },
    set insets(fn) { insets = fn; },
    /** shift: 让城市落在画面中心往上多少 (占半个画面高), 给手机上的资料卡让位 */
    flyToCity(city, shift = 0) {
      const height = 5e5;
      const degrees = (height * Math.tan(camera.frustum.fovy / 2) * shift) / 111320;
      flyTo({ lat: Math.max(-89, city.lat - degrees), lon: city.lon, height }, 2);
    },
    /** 此刻朝着我们的是哪一面、看上去多大, 交给太阳系视图接着画 */
    globe() {
      const { latitude, longitude, height } = camera.positionCartographic;
      return {
        lat: Cesium.Math.toDegrees(latitude), lon: Cesium.Math.toDegrees(longitude),
        size: apparentSize(1 + height / EARTH_RADIUS, camera.frustum.fovy / 2),
      };
    },
    redraw() { scene.requestRender(); },
    pause() { widget.useDefaultRenderLoop = false; toGo = 0; },
    resume() { widget.useDefaultRenderLoop = true; widget.resize(); followSun(); },
  };
}

/** 此刻这里的太阳高度 (度), 负数是夜里 */
export function sunAltitude({ lat, lon }, date = new Date()) {
  const sun = subsolarPoint(date);
  const rad = Math.PI / 180;
  return Math.asin(Math.sin(lat * rad) * Math.sin(sun.lat * rad)
    + Math.cos(lat * rad) * Math.cos(sun.lat * rad) * Math.cos(wrapDegrees(lon - sun.lon) * rad)) / rad;
}
