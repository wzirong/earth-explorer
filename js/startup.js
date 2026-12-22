// 在其他脚本之前执行 (普通脚本, 不是模块)

window.CESIUM_BASE_URL = 'cesium/'; // Cesium 的贴图和 Worker 在哪

// 有脚本没下载下来, 或者浏览器太旧看不懂: 说清楚, 不要一直停在“正在加载”
addEventListener('error', ({ target }) => {
  if (window.earthExplorer || (target !== window && target.tagName !== 'SCRIPT')) return;
  const text = document.createElement('p');
  text.textContent = '页面没有加载完整，请检查网络后重试。如果总是这样，请换用新版 Chrome、Edge、Safari 或 Firefox。';
  const retry = Object.assign(document.createElement('button'), { type: 'button', className: 'primary', textContent: '重试', onclick: () => location.reload() });
  document.getElementById('loading').replaceChildren(text, retry);
}, true);
