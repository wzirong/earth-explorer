// 大贴图的下载与释放。解码放在别的线程做, 画面不会顿一下; 离得远了就把显存还回去

const { THREE } = window;

/**
 * 下载一张贴图 → Promise<THREE.Texture>。
 * options.data: 图里存的是数值 (坡度、云量……), 不是颜色: 不做色彩转换; 除非另外说明 colour, 显存里也只留一个通道
 * options.wrap: 经度方向首尾相接; options.row: 只取其中一行 (一维的剖面图)
 * 图的第一行在纹理的 v = 0 处 (与 WebGL 的习惯相反), 着色器里取样时用 1 − v
 */
export async function loadMap(path, { data = false, colour = !data, wrap = true, row = null } = {}) {
  const response = await fetch(path);
  if (!response.ok) throw new Error(`${path} ${response.status}`);
  const blob = await response.blob();
  const how = { premultiplyAlpha: 'none', colorSpaceConversion: 'none' };
  let picture = await createImageBitmap(blob, how);
  if (row !== null) { const whole = picture; picture = await createImageBitmap(whole, 0, row, whole.width, 1, how); whole.close(); }
  const map = new THREE.Texture(picture);
  map.flipY = false;
  map.colorSpace = data ? THREE.NoColorSpace : THREE.SRGBColorSpace;
  if (!colour) map.format = THREE.RedFormat;
  map.wrapS = wrap ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  map.anisotropy = row === null ? 8 : 1;
  map.needsUpdate = true;
  map.onUpdate = () => { picture.close(); map.onUpdate = null; }; // 已经在显存里了, 内存里那份可以扔掉
  return map;
}

export const dropMap = (map) => map?.dispose();
