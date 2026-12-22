// 显卡吃力时, 动的时候先画粗一点, 一停下来马上画清楚。纯逻辑, 由 test/pace.test.js 覆盖

const WINDOW = 9; // 看最近这么多帧的中位数: 偶尔卡一下不算慢

/**
 * step(毫秒): 连续画着的时候每帧报一次离上一帧多久, 返回这一帧该用几成分辨率 (floor – 1); rest(): 画面停下来了。
 * 有的设备省电时固定只给 30 帧, 画粗了也快不起来: 试一次没用, 就回到原来的分辨率, 不再降了
 */
export function createPace({ floor = 0.5, slow = 26, smooth = 19 } = {}) {
  let level = 1, least = floor, skip = 2, recent = [], tried = null;
  const middle = () => [...recent].sort((a, b) => a - b)[recent.length >> 1];
  const again = (value) => { level = value; recent = []; skip = 1; };
  return {
    get level() { return level; },
    step(ms) {
      if (skip > 0) { skip--; return level; } // 刚动起来的头两帧常常在编译着色器、上传贴图, 不作数
      if (ms > 1000) return level;
      recent.push(ms);
      if (recent.length > WINDOW) recent.shift();
      if (recent.length < (Math.min(...recent) > 70 ? 4 : WINDOW)) return level; // 帧帧都慢得离谱, 就不用等那么久了
      const now = middle();
      if (tried) {
        if (now > tried.ms * 0.88) { // 没变快: 慢不在画得多细, 退回去, 以后不再降到这里
          least = tried.level;
          again(tried.level);
          tried = null;
          return level;
        }
        tried = null;
      }
      if (now > slow && level > least) {
        tried = { ms: now, level };
        again(Math.max(least, level * Math.max(0.5, Math.min(0.85, Math.sqrt(16 / now)))));
      }
      return level;
    },
    rest() {
      if (recent.length === WINDOW && middle() < smooth) level = Math.min(1, level * 1.15); // 这一段很顺, 下次试着画细一点
      recent = [];
      skip = 2;
      if (tried) { level = tried.level; tried = null; }
    },
  };
}
