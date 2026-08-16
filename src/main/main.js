/**
 * 主进程入口
 * 负责创建窗口、加载页面、注册 IPC
 */

const { app, BrowserWindow, shell } = require('electron');
const path = require('path');
const fs = require('fs');
const { registerIpcHandlers } = require('./ipc');
const { loadConfig, saveConfig } = require('./store');
const { getActiveProcess } = require('./ffmpeg');

let mainWindow = null;
let isQuitting = false;

/**
 * 创建主窗口
 */
function createWindow() {
  const config = loadConfig();
  const { width, height } = config.ui.windowSize;

  mainWindow = new BrowserWindow({
    width: width || 900,
    height: height || 700,
    minWidth: 700,
    minHeight: 550,
    title: '媒体工具箱',
    icon: getIconPath(),
    webPreferences: {
      preload: path.join(__dirname, '..', 'preload', 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false
    }
  });

  // 加载页面
  mainWindow.loadFile(path.join(__dirname, '..', 'renderer', 'index.html'));

  // 开发模式打开 DevTools
  if (process.argv.includes('--dev')) {
    mainWindow.webContents.openDevTools({ mode: 'detach' });
  }

  // 窗口大小变化时保存配置
  let resizeTimer = null;
  mainWindow.on('resize', () => {
    if (resizeTimer) clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => {
      if (!mainWindow) return;
      const [w, h] = mainWindow.getSize();
      const cfg = loadConfig();
      cfg.ui.windowSize = { width: w, height: h };
      saveConfig(cfg);
    }, 500);
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  // 拦截外部链接，用系统浏览器打开
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url);
    return { action: 'deny' };
  });
}

/**
 * 获取应用图标路径
 * 仅在图标文件实际存在时返回路径，否则返回 undefined（Electron 使用默认图标）
 */
function getIconPath() {
  const ext = process.platform === 'win32' ? '.ico' : '.icns';
  const iconPath = path.join(__dirname, '..', '..', 'build', 'icon' + ext);
  try {
    if (fs.existsSync(iconPath)) {
      return iconPath;
    }
  } catch (e) {
    // 忽略
  }
  return undefined;
}

// App 生命周期
app.whenReady().then(() => {
  registerIpcHandlers();
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

// 所有窗口关闭时退出（macOS 除外）
app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

// 应用即将退出时：标记正在退出
app.on('before-quit', () => {
  isQuitting = true;
});

// 确保所有进程被终止（防止 Portable 版残留进程）
// 如果 ffmpeg 正在运行，等待它完成（最多等 30 秒），避免产生损坏文件
app.on('will-quit', (event) => {
  const proc = getActiveProcess();
  if (proc && !proc.killed) {
    // ffmpeg 仍在运行，阻止立即退出
    event.preventDefault();
    const timeout = setTimeout(() => {
      // 超时后强制退出
      app.exit(0);
    }, 30000);
    proc.on('close', () => {
      clearTimeout(timeout);
      app.exit(0);
    });
    return;
  }
  // 无活跃子进程，立即强制退出
  app.exit(0);
});
