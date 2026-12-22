// 每个天体长什么样: 形状、表面怎样反光、有哪几张贴图、有没有大气。大小在 catalog-solar.js
//
// axes  [朝本初子午线, 朝北极, 朝东] 三个方向的半径, 以 catalog 里的 radius 为 1; 不写就是正球
// has   有哪几张贴图: map 颜色, relief 地形起伏, layers 灯火·云·水面, fine 8K 颜色图
// model 有真实形状的三维模型 (models/ 里的文件名)
// surface 贴图到之前 (或根本没有贴图时) 的颜色; 不写就用 catalog 里标记点的颜色
// lunar 没有大气的粗糙岩石: 正对太阳时边缘不变暗 (满月看起来像一张平盘)
// limb  云层很厚的行星: 越往边缘越暗
// air   大气: 标高和散射都以半径计, 见 globe.js
const optical = (height, zenith) => zenith.map((tau) => tau / height); // 天顶方向的光学厚度 → 每走一个半径散射掉多少
const air = (height, scatter, dust, more) => ({ height, scatter: optical(height, scatter), dust: optical(height, dust), ...more });
const MAP = { map: true }, RELIEF = { map: true, relief: true };

export const LOOKS = {
  mercury: { has: RELIEF, lunar: 1 },
  venus: { has: MAP, limb: 0.1, air: air(0.0016, [0, 0, 0], [0.06, 0.055, 0.04]) },
  earth: { has: { map: true, relief: true, layers: true }, air: air(0.00134, [0.046, 0.098, 0.235], [0.02, 0.02, 0.02]) },
  moon: { has: { map: true, relief: true, fine: true }, lunar: 1 },
  mars: { has: { map: true, relief: true, fine: true }, lunar: 0.4, air: air(0.0033, [0.004, 0.009, 0.02], [0.05, 0.045, 0.04]) },
  // 四颗巨行星转得快, 被甩扁了 (IAU 2015 的赤道半径和两极半径)
  jupiter: { has: MAP, equator: 71492, pole: 66854, limb: 0.12 },
  saturn: { has: MAP, equator: 60268, pole: 54364, limb: 0.12 },
  uranus: { has: MAP, equator: 25559, pole: 24973, limb: 0.2 },
  neptune: { has: MAP, equator: 24764, pole: 24341, limb: 0.2 },
  pluto: { has: RELIEF, lunar: 0.6, air: air(0.035, [0.004, 0.007, 0.012], [0.006, 0.008, 0.011], { strength: 1.6 }) },

  io: { has: MAP, lunar: 0.8 }, europa: { has: MAP, lunar: 0.6 }, ganymede: { has: MAP, lunar: 0.8 }, callisto: { has: MAP, lunar: 1 },
  mimas: { has: MAP, lunar: 0.7 }, enceladus: { has: MAP, lunar: 0.4 }, tethys: { has: MAP, lunar: 0.6 }, dione: { has: MAP, lunar: 0.7 }, rhea: { has: MAP, lunar: 0.7 }, iapetus: { has: MAP, lunar: 0.9 },
  titan: { has: MAP, limb: 0.1, air: air(0.0155, [0, 0, 0.02], [0.85, 0.56, 0.2], { forward: 0.6, strength: 1.5 }) },
  miranda: { has: MAP, lunar: 0.8 }, ariel: { has: MAP, lunar: 0.8 }, umbriel: { has: MAP, lunar: 1 }, titania: { has: MAP, lunar: 0.8 }, oberon: { has: MAP, lunar: 0.8 },
  triton: { has: MAP, lunar: 0.5 }, charon: { has: RELIEF, lunar: 0.9 }, ceres: { has: RELIEF, lunar: 1 },

  phobos: { model: 'phobos' }, deimos: { model: 'deimos' }, hyperion: { model: 'hyperion' },
  vesta: { model: 'vesta' }, eros: { model: 'eros' }, bennu: { model: 'bennu' }, itokawa: { model: 'itokawa' }, arrokoth: { model: 'arrokoth' },
  haumea: { axes: [1.455, 0.643, 1.068], lunar: 0.5 }, makemake: { lunar: 0.5 }, eris: { lunar: 0.5 }, sedna: { lunar: 0.7 }, halley: { surface: '#4d4a46', axes: [1.36, 0.73, 0.73], lunar: 1 }, // 彗核比煤还黑
  atlas3i: { surface: '#6a5f55', lunar: 1 }, oumuamua: { surface: '#8a5a48', axes: [1.9, 0.33, 1.7], lunar: 1 },

  // aim: 天线 (模型的 y 轴) 对着谁; fill: 韦布的镜面永远在遮阳板的影子里, 不补点光就看不见
  voyager1: { model: 'voyager', aim: 'earth' }, voyager2: { model: 'voyager', aim: 'earth' }, pioneer10: { model: 'pioneer', aim: 'earth' }, pioneer11: { model: 'pioneer', aim: 'earth' },
  newhorizons: { model: 'newhorizons', aim: 'earth' }, webb: { model: 'webb', aim: 'dark', fill: 0.34 }, parker: { model: 'parker', aim: 'sun' },
};

// 细得几乎看不见的光环: [离中心多少公里, 不透明度]
export const RINGLETS = {
  uranus: [[41837, 0.1], [42234, 0.1], [42571, 0.1], [44718, 0.16], [45661, 0.16], [47176, 0.1], [47627, 0.14], [48300, 0.16], [51149, 0.42]],
  neptune: [[53200, 0.1], [62933, 0.16]],
  haumea: [[2287, 0.3]],
};
