'use strict';
const { contextBridge, ipcRenderer } = require('electron');

// 页面里只多出这一个入口: 菜单栏「尺度」→ 切换到对应的空间尺度
contextBridge.exposeInMainWorld('earthExplorerDesktop', {
  onGoToScale(callback) {
    ipcRenderer.on('go-to-scale', (_event, id) => callback(id));
  },
});
