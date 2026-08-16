/**
 * 拖拽导入模块
 * 处理文件拖拽到界面 + 点击选择文件
 */

(function () {
  'use strict';

  /**
   * 初始化拖拽导入功能
   * @param {object} callbacks - 回调函数集合
   * @param {function(string[]):void} callbacks.onFilesAdded - 文件添加回调，传入文件路径数组
   * @param {function():void} callbacks.onSelectFiles - 点击选择文件回调
   */
  function initDragDrop(callbacks) {
    const dropZone = document.getElementById('drop-zone');
    const btnSelectFiles = document.getElementById('btn-select-files');

    if (!dropZone) return;

    // ── 拖拽事件 ──
    let dragCounter = 0;

    dropZone.addEventListener('dragenter', (e) => {
      e.preventDefault();
      e.stopPropagation();
      dragCounter++;
      dropZone.classList.add('dragover');
    });

    dropZone.addEventListener('dragover', (e) => {
      e.preventDefault();
      e.stopPropagation();
      e.dataTransfer.dropEffect = 'copy';
    });

    dropZone.addEventListener('dragleave', (e) => {
      e.preventDefault();
      e.stopPropagation();
      dragCounter--;
      if (dragCounter <= 0) {
        dragCounter = 0;
        dropZone.classList.remove('dragover');
      }
    });

    dropZone.addEventListener('drop', (e) => {
      e.preventDefault();
      e.stopPropagation();
      dragCounter = 0;
      dropZone.classList.remove('dragover');

      const files = e.dataTransfer.files;
      if (files && files.length > 0) {
        const filePaths = extractFilePaths(files);
        if (filePaths.length > 0 && callbacks.onFilesAdded) {
          callbacks.onFilesAdded(filePaths);
        }
      }
    });

    // ── 点击选择文件 ──
    if (btnSelectFiles) {
      btnSelectFiles.addEventListener('click', (e) => {
        e.stopPropagation();
        if (callbacks.onSelectFiles) callbacks.onSelectFiles();
      });
    }

    dropZone.addEventListener('click', (e) => {
      if (e.target.id === 'btn-select-files') return;
      if (callbacks.onSelectFiles) callbacks.onSelectFiles();
    });

    // ── 阻止全局拖拽默认行为（防止打开文件） ──
    document.addEventListener('dragover', (e) => {
      e.preventDefault();
    });
    document.addEventListener('drop', (e) => {
      e.preventDefault();
    });
  }

  /**
   * 从 FileList 提取文件路径
   * 使用 Electron 的 webUtils.getPathForFile 或 file.path
   * @param {FileList} fileList
   * @returns {string[]} 文件路径数组
   */
  function extractFilePaths(fileList) {
    const paths = [];
    for (let i = 0; i < fileList.length; i++) {
      const file = fileList[i];
      let filePath = '';

      // 优先使用 webUtils.getPathForFile（Electron 31+）
      if (window.electronAPI && window.electronAPI.getPathForFile) {
        filePath = window.electronAPI.getPathForFile(file);
      }

      // 兜底：使用 file.path（旧版 Electron）
      if (!filePath && file.path) {
        filePath = file.path;
      }

      if (filePath) {
        paths.push(filePath);
      }
    }
    return paths;
  }

  // 暴露到全局
  if (typeof window !== 'undefined') {
window.VideoUtil = window.VideoUtil || {};
window.VideoUtil.initDragDrop = initDragDrop;
  }
})();
