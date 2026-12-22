// 银河系盘面在天上的朝向。银河系和本星系群两个视图共用, 从一个穿到另一个时, 盘面的样子对得上
import { fromGalactic, toGalactic } from './astro.js';

const COARSE = globalThis.matchMedia?.('(pointer: coarse)').matches; // 手机用小一号的
export const PICTURE = COARSE ? 'textures/galaxies/milkyway-small.webp' : 'textures/galaxies/milkyway.webp';
// 薄盘的标高约 1,000 光年, 中间的核球和棒鼓起来四五千光年, 都以贴图半径计
export const SHAPE = { thick: 0.0085, bulge: [0.034, 0.13], dust: 26 };
export const PICTURE_RADIUS = 69.8; // 千光年, 贴图的半宽: 按图上太阳到银心 26.7 千光年定出来的

/** 赤道坐标 → 盘面坐标: y 朝北银极, z 从银心朝太阳 (贴图的下方), x 朝银经 270° (贴图的右方) */
export function toDisc(direction) {
  const { x, y, z } = toGalactic(direction);
  return { x: -y, y: z, z: -x };
}
export const fromDisc = ({ x, y, z }) => fromGalactic({ x: -z, y: -x, z: y });

// 银河系视图锁定的观察角度: 盘面先绕自己的轴转 TURN, 再朝我们倾斜 TILT; 相机在 yaw、pitch 方向上
export const TILT = 0.42;
export const TURN = 0.8;
export const LOOK = { yaw: 0.8, pitch: 0.42 };
const [cosTilt, sinTilt, cosTurn, sinTurn] = [Math.cos(TILT), Math.sin(TILT), Math.cos(TURN), Math.sin(TURN)];

/** 赤道坐标里的方向 → 银河系视图里的方向 */
export function toGalaxyView(direction) {
  const { x, y, z } = toDisc(direction);
  const depth = z * cosTurn - x * sinTurn;
  return { x: x * cosTurn + z * sinTurn, y: y * cosTilt - depth * sinTilt, z: y * sinTilt + depth * cosTilt };
}
export function fromGalaxyView({ x, y, z }) {
  const depth = z * cosTilt - y * sinTilt;
  return fromDisc({ x: x * cosTurn - depth * sinTurn, y: y * cosTilt + z * sinTilt, z: x * sinTurn + depth * cosTurn });
}
