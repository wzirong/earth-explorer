'use strict';
// 菜单栏。纯函数, 由 test/desktop.test.js 覆盖。带 role 的项目功能由系统提供, 名字不写就是英文

const NAME = 'Earth Explorer';
const line = { type: 'separator' };

/** scales: js/scales.js 的 SCALES; goTo(id): 切换到某个尺度 */
function menuTemplate({ platform, scales, goTo }) {
  const mac = platform === 'darwin';
  return [
    ...(mac ? [{
      label: NAME,
      submenu: [
        { role: 'about', label: `关于 ${NAME}` }, line,
        { role: 'services', label: '服务' }, line,
        { role: 'hide', label: `隐藏 ${NAME}` },
        { role: 'hideOthers', label: '隐藏其他' },
        { role: 'unhide', label: '全部显示' }, line,
        { role: 'quit', label: `退出 ${NAME}` },
      ],
    }] : []),
    {
      label: '编辑',
      submenu: [
        { role: 'undo', label: '撤销' }, { role: 'redo', label: '重做' }, line,
        { role: 'cut', label: '剪切' }, { role: 'copy', label: '拷贝' },
        { role: 'paste', label: '粘贴' }, { role: 'selectAll', label: '全选' },
      ],
    },
    {
      label: '尺度',
      submenu: scales.map((scale, i) => ({
        label: scale.name, accelerator: `CmdOrCtrl+${i + 1}`, click: () => goTo(scale.id),
      })),
    },
    {
      label: '显示',
      submenu: [
        { role: 'reload', label: '重新载入' },
        { role: 'togglefullscreen', label: '全屏' }, line,
        { role: 'toggleDevTools', label: '开发者工具' },
      ],
    },
    {
      role: 'window',
      label: '窗口',
      submenu: [
        { role: 'minimize', label: '最小化' },
        ...(mac ? [{ role: 'zoom', label: '缩放' }] : []),
        { role: 'close', label: '关闭' },
        ...(mac ? [line, { role: 'front', label: '前置全部窗口' }] : []),
      ],
    },
  ];
}

module.exports = { menuTemplate };
