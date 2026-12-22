// 建 DOM 的小工具。文字一律走 textContent: 城市名、价格来自外部接口, 不能当 HTML 拼

export function h(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (value == null || value === false) continue;
    if (key === 'class') node.className = value;
    else if (key === 'style') for (const [name, v] of Object.entries(value)) node.style.setProperty(name, v);
    else if (key.startsWith('on')) node.addEventListener(key.slice(2), value);
    else node.setAttribute(key, value === true ? '' : value);
  }
  node.append(...children.flat().filter((child) => child != null && child !== false));
  return node;
}

export const $ = (selector) => document.querySelector(selector);

export const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
