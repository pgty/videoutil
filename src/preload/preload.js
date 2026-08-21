/**
 * Preload 脚本
 * 通过 contextBridge 安全暴露白名单 API 给渲染进程
 * 不暴露 nodeIntegration，只暴露受限的方法
 */

const { contextBridge, ipcRenderer, webUtils } = require('electron');

contextBridge.exposeInMainWorld('electronAPI', {
  // ── 获取拖拽文件的路径 ──
  getPathForFile: (file) => {
    try {
      return webUtils.getPathForFile(file);
    } catch (e) {
      // 兼容旧版 Electron
      return file.path || '';
    }
  },
  // ── 文件选择对话框 ──
  openFileDialog: (options) => ipcRenderer.invoke('dialog:openFile', options),

  // ── 目录选择对话框 ──
  openDirectoryDialog: (options) => ipcRenderer.invoke('dialog:openDirectory', options),

  // ── 合并操作 ──
  startMerge: (payload) => ipcRenderer.invoke('merge:start', payload),

  // 监听合并进度
  onMergeProgress: (callback) => {
    const handler = (event, data) => callback(data);
    ipcRenderer.on('merge:progress', handler);
    return () => ipcRenderer.removeListener('merge:progress', handler);
  },

  // ── 文件夹批量创建 ──
  batchCreateFolders: (payload) => ipcRenderer.invoke('folder:batchCreate', payload),

  // 监听文件夹创建进度
  onFolderCreateProgress: (callback) => {
    const handler = (event, data) => callback(data);
    ipcRenderer.on('folder:createProgress', handler);
    return () => ipcRenderer.removeListener('folder:createProgress', handler);
  },

  // ── 配置读写 ──
  getConfig: () => ipcRenderer.invoke('store:get'),
  setConfig: (section, patch) => ipcRenderer.invoke('store:set', section, patch),
  resetConfig: () => ipcRenderer.invoke('store:reset'),

  // ── 文件操作 ──
  deleteOriginalFiles: (filePaths) => ipcRenderer.invoke('file:deleteOriginal', filePaths),
  getFileInfo: (filePaths) => ipcRenderer.invoke('file:getInfo', filePaths),

  // ── Shell 操作 ──
  openPath: (targetPath) => ipcRenderer.invoke('shell:openPath', targetPath),

  // ── 消息框 ──
  showMessageBox: (options) => ipcRenderer.invoke('dialog:showMessageBox', options),

  // ── 迅雷下载文件移动 ──
  thunderScan: (payload) => ipcRenderer.invoke('thunder:scan', payload),
  thunderMove: (payload) => ipcRenderer.invoke('thunder:move', payload),
  onThunderProgress: (callback) => {
    const handler = (event, data) => callback(data);
    ipcRenderer.on('thunder:progress', handler);
    return () => ipcRenderer.removeListener('thunder:progress', handler);
  },

  // ── 文件名清洗 ──
  getCleanRules: () => ipcRenderer.invoke('clean:getRules'),
  cleanPreview: (payload) => ipcRenderer.invoke('clean:preview', payload),
  cleanExecute: (payload) => ipcRenderer.invoke('clean:execute', payload),
  onCleanProgress: (callback) => {
    const handler = (event, data) => callback(data);
    ipcRenderer.on('clean:progress', handler);
    return () => ipcRenderer.removeListener('clean:progress', handler);
  },

  // ── 文件提取 ──
  extractPreview: (payload) => ipcRenderer.invoke('extract:preview', payload),
  extractExecute: (payload) => ipcRenderer.invoke('extract:execute', payload),
  onExtractProgress: (callback) => {
    const handler = (event, data) => callback(data);
    ipcRenderer.on('extract:progress', handler);
    return () => ipcRenderer.removeListener('extract:progress', handler);
  },

  // ── 重复文件查找 ──
  duplicateScan: (payload) => ipcRenderer.invoke('duplicate:scan', payload),
  duplicateDelete: (payload) => ipcRenderer.invoke('duplicate:delete', payload),
  duplicateDeleteBatch: (payload) => ipcRenderer.invoke('duplicate:deleteBatch', payload),
  onDuplicateProgress: (callback) => {
    const handler = (event, data) => callback(data);
    ipcRenderer.on('duplicate:progress', handler);
    return () => ipcRenderer.removeListener('duplicate:progress', handler);
  },

  // ── 文件索引 ──
  getDiskId: (payload) => ipcRenderer.invoke('index:getDiskId', payload),
  saveIndex: (payload) => ipcRenderer.invoke('index:save', payload),
  updateIndex: (payload) => ipcRenderer.invoke('index:update', payload),
  loadIndex: (payload) => ipcRenderer.invoke('index:load', payload),
  updateIndexTag: (payload) => ipcRenderer.invoke('index:updateTag', payload),
  listIndexFiles: (payload) => ipcRenderer.invoke('index:list', payload),
  deleteIndexFile: (payload) => ipcRenderer.invoke('index:delete', payload),
  selectIndexFiles: (options) => ipcRenderer.invoke('index:selectFiles', options),
  selectIndexSavePath: (options) => ipcRenderer.invoke('index:selectSavePath', options),
  compareWithIndex: (payload) => ipcRenderer.invoke('index:compare', payload),
  pathExists: (targetPath) => ipcRenderer.invoke('fs:exists', targetPath),

  // ── 平台信息 ──
  platform: process.platform,

  // ── 版本信息 ──
  getVersion: () => ipcRenderer.invoke('app:getVersion')
});
