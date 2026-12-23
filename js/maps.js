// 大贴图的下载与释放。解码放在别的线程做, 画面不会顿一下; 离得远了就把显存还回去

const { THREE } = window;

/**
 * 下载一张贴图 → Promise<THREE.Texture>。
 * options.data: 图里存的是数值 (坡度、云量……), 不是颜色: 不做色彩转换; 除非另外说明 colour, 显存里也只留一个通道
 * options.wrap: 经度方向首尾相接; options.row: 只取其中一行 (一维的剖面图); options.most: 先缩到这么宽再放进显存
 * 图的第一行在纹理的 v = 0 处 (与 WebGL 的习惯相反), 着色器里取样时用 1 − v
 */
export async function loadMap(path, { data = false, colour = !data, wrap = true, row = null, most = 0 } = {}) {
  const response = await fetch(path);
  if (!response.ok) throw new Error(`${path} ${response.status}`);
  const blob = await response.blob();
  const how = { premultiplyAlpha: 'none', colorSpaceConversion: 'none', ...(most ? { resizeWidth: most, resizeQuality: 'high' } : {}) };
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

/**
 * 给一个网格换贴图: 先穿小图, 走近了换大图, 走远了脱掉, 把显存还回去。
 * put(贴图或 null, 宽): 真正换上去。wear 返回图有多宽; 没拿到是 null, 过一会儿可以再试
 */
export function dresser(put) {
  let on = null, wanted = '', loading = null;
  return {
    worn: () => Boolean(on),
    wear(path, most = 0) {
      const key = `${path}|${most}`;
      if (key === wanted) return loading;
      wanted = key;
      loading = loadMap(path, { data: true, colour: true, wrap: false, most }).then((map) => { // 着色器直接输出屏幕颜色, 不做色彩转换
        if (wanted !== key) { dropMap(map); return null; } // 等它的时候又改主意了
        const { width } = map.image;
        put(map, width);
        dropMap(on);
        on = map;
        return width;
      }).catch((error) => {
        console.warn(error);
        if (wanted === key) setTimeout(() => { if (wanted === key && !on) wanted = ''; }, 8000);
        return null;
      });
      return loading;
    },
    bare() {
      wanted = '';
      if (on) { put(null, 0); dropMap(on); on = null; }
    },
  };
}
