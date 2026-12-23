// 主页面 ↔ 宇宙视图 (iframe) 之间的消息。只收发同源消息

export const send = (target, type, payload = {}) => target?.postMessage({ earthExplorer: true, type, ...payload }, location.origin === 'null' ? '*' : location.origin);

/** getSource() 返回此刻允许发消息的窗口, 其他来源一律忽略 */
export function receive(getSource, handlers) {
  addEventListener('message', (event) => {
    if (!event.data?.earthExplorer || event.origin !== location.origin) return;
    const from = getSource(event.source);
    if (from) handlers[event.data.type]?.(event.data, from);
  });
}

// 视图里按下的键也要能切换尺度: 键盘焦点常常在 iframe 里
export const SHELL_KEYS = new Set(['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', '1', '2', '3', '4', '5', '6', '7', '0', '/', '?', 'Escape']);
