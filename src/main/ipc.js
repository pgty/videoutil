/**
 * IPC 通道注册模块
 * 使用 ipcMain.handle / contextBridge 实现安全的双向通信
 */

const { ipcMain, dialog, BrowserWindow, shell, app } = require('electron');
const fs = require('fs');
const path = require('path');
const { loadConfig, saveConfig, getDefaultConfig, updateConfigSection } = require('./store');
const { mergeVideos } = require('./ffmpeg');
const { moveCompletedFiles, scanSourceDirectory } = require('./thunder-mover');
const { BUILTIN_RULES, previewClean, executeClean, previewExtract, executeExtract } = require('./file-cleaner');
const { scanDuplicates, deleteFile, deleteBatch } = require('./duplicate-finder');

/**
 * 路径安全校验：检查路径是否为合法的本地文件/网络路径
 * 防止渲染进程传入恶意路径（如 http://、ftp:// 等）
 * @param {string} filePath - 待校验的文件路径
 * @returns {{ valid: boolean, error?: string }}
 */
function validatePath(filePath) {
  if (!filePath || typeof filePath !== 'string') {
    return { valid: false, error: '路径为空' };
  }
  // 拒绝网络协议前缀（但允许 UNC 路径 \\server\share）
  if (/^(file:|https?:|ftp:)/i.test(filePath)) {
    return { valid: false, error: '不允许的路径协议' };
  }
  // 必须是绝对路径（Windows 盘符 X:\ 或 UNC \\server）
  if (!path.isAbsolute(filePath)) {
    return { valid: false, error: '必须是绝对路径' };
  }
  // 防止路径遍历：对原始路径按分隔符分段，检查是否有 === '..' 的段
  // 不用 resolve/normalize，因为它们会折叠 .. 导致检测失效
  const rawSegments = filePath.split(/[\\/]/);
  for (const seg of rawSegments) {
    if (seg === '..') {
      return { valid: false, error: '路径包含非法的目录遍历' };
    }
  }
  return { valid: true };
}

/**
 * 批量校验路径数组，返回第一个不合法的结果
 * @param {string[]} paths
 * @returns {{ valid: boolean, error?: string, path?: string }}
 */
function validatePaths(paths) {
  if (!Array.isArray(paths)) {
    return { valid: false, error: '路径参数不是数组' };
  }
  for (const p of paths) {
    const check = validatePath(p);
    if (!check.valid) {
      return { ...check, path: p };
    }
  }
  return { valid: true };
}

/**
 * 注册所有 IPC 通道
 */
function registerIpcHandlers() {

  // ── 获取版本信息 ──
  ipcMain.handle('app:getVersion', () => {
    try {
      const versionPath = path.join(app.getAppPath(), 'version.json');
      const data = fs.readFileSync(versionPath, 'utf-8');
      return JSON.parse(data);
    } catch (err) {
      return { version: app.getVersion(), releaseDate: '' };
    }
  });

  // ── 文件选择对话框 ──
  ipcMain.handle('dialog:openFile', async (event, options) => {
    const win = BrowserWindow.fromWebContents(event.sender);
    const defaultOpts = {
      title: '选择视频文件',
      properties: ['openFile', 'multiSelections'],
      filters: [
        { name: '视频文件', extensions: ['mp4', 'avi', 'mov', 'mkv', 'flv', 'wmv', 'ts', 'webm'] },
        { name: '所有文件', extensions: ['*'] }
      ]
    };
    const result = await dialog.showOpenDialog(win, { ...defaultOpts, ...options });
    return result.canceled ? [] : result.filePaths;
  });

  // ── 目录选择对话框 ──
  ipcMain.handle('dialog:openDirectory', async (event, options) => {
    const win = BrowserWindow.fromWebContents(event.sender);
    const defaultOpts = {
      title: '选择输出目录',
      properties: ['openDirectory', 'createDirectory']
    };
    const result = await dialog.showOpenDialog(win, { ...defaultOpts, ...options });
    return result.canceled ? null : result.filePaths[0];
  });

  // ── 启动合并任务 ──
  ipcMain.handle('merge:start', async (event, payload) => {
    const { files, outputPath, rememberLastPath } = payload;
    const win = BrowserWindow.fromWebContents(event.sender);

    // 校验
    if (!files || files.length === 0) {
      return { success: false, error: '文件列表为空' };
    }
    if (!outputPath) {
      return { success: false, error: '输出路径为空' };
    }
    const filesCheck = validatePaths(files);
    if (!filesCheck.valid) {
      return { success: false, error: `文件路径校验失败: ${filesCheck.error}` };
    }
    const outputCheck = validatePath(outputPath);
    if (!outputCheck.valid) {
      return { success: false, error: `输出路径校验失败: ${outputCheck.error}` };
    }

    // 确保输出目录存在
    const outputDir = path.dirname(outputPath);
    if (!fs.existsSync(outputDir)) {
      try {
        fs.mkdirSync(outputDir, { recursive: true });
      } catch (err) {
        return { success: false, error: `无法创建输出目录: ${err.message}` };
      }
    }

    // 如果 rememberLastPath，保存输出路径到配置
    if (rememberLastPath) {
      const config = loadConfig();
      updateConfigSection(config, 'output', { lastPath: outputDir });
    }

    try {
      await mergeVideos({
        files,
        outputPath,
        onProgress: (percent, currentFile, currentIndex, totalCount) => {
          if (win && !win.isDestroyed()) {
            win.webContents.send('merge:progress', {
              percent,
              currentFile,
              currentIndex,
              totalCount
            });
          }
        }
      });
      return { success: true, outputPath };
    } catch (err) {
      return { success: false, error: err.message };
    }
  });

  // ── 文件夹批量创建 ──
  ipcMain.handle('folder:batchCreate', async (event, payload) => {
    const { baseDir, start, end, step, copyBat } = payload;
    const win = BrowserWindow.fromWebContents(event.sender);

    // 校验
    if (!baseDir) {
      return { success: false, error: '基础目录为空' };
    }
    const dirCheck = validatePath(baseDir);
    if (!dirCheck.valid) {
      return { success: false, error: `基础目录校验失败: ${dirCheck.error}` };
    }
    if (!fs.existsSync(baseDir)) {
      return { success: false, error: '基础目录不存在' };
    }
    if (isNaN(start) || isNaN(end) || isNaN(step) || step <= 0) {
      return { success: false, error: '序号参数无效' };
    }
    if (start > end) {
      return { success: false, error: '起始序号大于结束序号' };
    }

    // 生成文件夹名称列表
    const folderNames = [];
    for (let i = start; i <= end; i += step) {
      folderNames.push(String(i));
      if (folderNames.length > 10000) {
        return { success: false, error: '创建数量超过上限 10000' };
      }
    }

    // 检查基础目录下是否有 bat 脚本
    const batFiles = [];
    if (copyBat) {
      const candidates = ['run_dir.bat', 'run_rename_dir.bat'];
      for (const name of candidates) {
        const batPath = path.join(baseDir, name);
        if (fs.existsSync(batPath)) {
          batFiles.push({ name, path: batPath });
        }
      }
    }

    // 保存基础目录到配置
    const config = loadConfig();
    updateConfigSection(config, 'folderCreator', { lastBaseDir: baseDir });

    // 逐个创建文件夹
    const errors = [];
    for (let idx = 0; idx < folderNames.length; idx++) {
      const folderName = folderNames[idx];
      const folderPath = path.join(baseDir, folderName);

      try {
        if (!fs.existsSync(folderPath)) {
          fs.mkdirSync(folderPath, { recursive: true });
        }

        // 复制 bat 脚本
        for (const bat of batFiles) {
          const destPath = path.join(folderPath, bat.name);
          if (!fs.existsSync(destPath)) {
            fs.copyFileSync(bat.path, destPath);
          }
        }
      } catch (err) {
        errors.push({ folder: folderName, error: err.message });
      }

      // 发送进度
      if (win && !win.isDestroyed()) {
        win.webContents.send('folder:createProgress', {
          percent: Math.round(((idx + 1) / folderNames.length) * 100),
          currentFolder: folderName,
          currentIndex: idx + 1,
          totalCount: folderNames.length,
          errors: errors.length
        });
      }
    }

    return {
      success: errors.length === 0,
      created: folderNames.length - errors.length,
      failed: errors.length,
      errors,
      batCopied: batFiles.length
    };
  });

  // ── 读取配置 ──
  ipcMain.handle('store:get', () => {
    return loadConfig();
  });

  // ── 写入配置 ──
  ipcMain.handle('store:set', (event, section, patch) => {
    const config = loadConfig();
    return updateConfigSection(config, section, patch);
  });

  // ── 恢复默认配置 ──
  ipcMain.handle('store:reset', () => {
    const defaultConfig = getDefaultConfig();
    saveConfig(defaultConfig);
    return defaultConfig;
  });

  // ── 删除原始文件 ──
  ipcMain.handle('file:deleteOriginal', async (event, filePaths) => {
    const results = [];
    for (const fp of filePaths) {
      const check = validatePath(fp);
      if (!check.valid) {
        results.push({ path: fp, success: false, error: check.error });
        continue;
      }
      try {
        fs.unlinkSync(fp);
        results.push({ path: fp, success: true });
      } catch (err) {
        results.push({ path: fp, success: false, error: err.message });
      }
    }
    return results;
  });

  // ── 在文件管理器中打开目录 ──
  ipcMain.handle('shell:openPath', async (event, targetPath) => {
    const check = validatePath(targetPath);
    if (!check.valid) {
      return { success: false, error: check.error };
    }
    try {
      await shell.openPath(targetPath);
      return { success: true };
    } catch (err) {
      return { success: false, error: err.message };
    }
  });

  // ── 获取文件信息（大小） ──
  ipcMain.handle('file:getInfo', async (event, filePaths) => {
    const results = [];
    for (const fp of filePaths) {
      const check = validatePath(fp);
      if (!check.valid) {
        results.push({ path: fp, size: 0, name: path.basename(fp), ext: '', mtime: 0, error: check.error });
        continue;
      }
      try {
        const stat = fs.statSync(fp);
        results.push({
          path: fp,
          size: stat.size,
          name: path.basename(fp),
          ext: path.extname(fp).toLowerCase(),
          mtime: stat.mtimeMs
        });
      } catch (err) {
        results.push({
          path: fp,
          size: 0,
          name: path.basename(fp),
          ext: path.extname(fp).toLowerCase(),
          mtime: 0,
          error: err.message
        });
      }
    }
    return results;
  });

  // ── 显示确认对话框 ──
  ipcMain.handle('dialog:showMessageBox', async (event, options) => {
    const win = BrowserWindow.fromWebContents(event.sender);
    const result = await dialog.showMessageBox(win, {
      type: 'question',
      buttons: ['确定', '取消'],
      defaultId: 0,
      cancelId: 1,
      ...options
    });
    return result.response === 0;
  });

  // ── 迅雷下载文件移动：预览扫描 ──
  ipcMain.handle('thunder:scan', async (event, payload) => {
    const { sourceDir } = payload;

    if (!sourceDir) {
      return { success: false, error: '源目录为空' };
    }
    const srcCheck = validatePath(sourceDir);
    if (!srcCheck.valid) {
      return { success: false, error: `源目录校验失败: ${srcCheck.error}` };
    }
    if (!fs.existsSync(sourceDir)) {
      return { success: false, error: '源目录不存在' };
    }

    try {
      const { movable, skipped } = scanSourceDirectory(sourceDir);
      return {
        success: true,
        movable: movable.map((m) => ({ name: m.name, type: m.type, path: m.path })),
        skipped: skipped.map((s) => ({ name: s.name, type: s.type, path: s.path, reason: s.reason }))
      };
    } catch (err) {
      return { success: false, error: err.message };
    }
  });

  // ── 迅雷下载文件移动：执行移动 ──
  ipcMain.handle('thunder:move', async (event, payload) => {
    const { sourceDir, targetDir } = payload;
    const win = BrowserWindow.fromWebContents(event.sender);

    if (!sourceDir) {
      return { success: false, error: '源目录为空' };
    }
    if (!targetDir) {
      return { success: false, error: '目标目录为空' };
    }
    const srcCheck = validatePath(sourceDir);
    if (!srcCheck.valid) {
      return { success: false, error: `源目录校验失败: ${srcCheck.error}` };
    }
    const tgtCheck = validatePath(targetDir);
    if (!tgtCheck.valid) {
      return { success: false, error: `目标目录校验失败: ${tgtCheck.error}` };
    }

    // 保存路径到配置
    const config = loadConfig();
    updateConfigSection(config, 'thunderMover', {
      lastSourceDir: sourceDir,
      lastTargetDir: targetDir
    });

    try {
      const result = await moveCompletedFiles({
        sourceDir,
        targetDir,
        onProgress: (info) => {
          if (win && !win.isDestroyed()) {
            win.webContents.send('thunder:progress', info);
          }
        }
      });
      return result;
    } catch (err) {
      return { success: false, error: err.message };
    }
  });

  // ── 文件名清洗：获取内置规则 ──
  ipcMain.handle('clean:getRules', () => {
    return BUILTIN_RULES.map((r) => ({ pattern: r.pattern, replacement: r.replacement }));
  });

  // ── 文件名清洗：预览 ──
  ipcMain.handle('clean:preview', async (event, payload) => {
    const { dir, customRules } = payload;
    if (!dir) return { success: false, error: '目录为空' };
    const dirCheck = validatePath(dir);
    if (!dirCheck.valid) return { success: false, error: `目录校验失败: ${dirCheck.error}` };
    try {
      const preview = previewClean(dir, customRules || []);
      return { success: true, preview };
    } catch (err) {
      return { success: false, error: err.message };
    }
  });

  // ── 文件名清洗：执行 ──
  ipcMain.handle('clean:execute', async (event, payload) => {
    const { dir, customRules } = payload;
    const win = BrowserWindow.fromWebContents(event.sender);
    if (!dir) return { success: false, error: '目录为空' };
    const dirCheck = validatePath(dir);
    if (!dirCheck.valid) return { success: false, error: `目录校验失败: ${dirCheck.error}` };

    // 保存路径和自定义规则到配置
    const config = loadConfig();
    updateConfigSection(config, 'fileCleaner', { lastCleanDir: dir, customRules: customRules || [] });

    try {
      const result = executeClean(dir, customRules || [], (info) => {
        if (win && !win.isDestroyed()) {
          win.webContents.send('clean:progress', info);
        }
      });
      return result;
    } catch (err) {
      return { success: false, error: err.message };
    }
  });

  // ── 文件提取：预览 ──
  ipcMain.handle('extract:preview', async (event, payload) => {
    const { dir, strategy, params, renameStrategy, deleteRemaining } = payload;
    if (!dir) return { success: false, error: '目录为空' };
    const dirCheck = validatePath(dir);
    if (!dirCheck.valid) return { success: false, error: `目录校验失败: ${dirCheck.error}` };
    try {
      const preview = previewExtract(dir, strategy, params, { renameStrategy, deleteRemaining });
      return { success: true, preview };
    } catch (err) {
      return { success: false, error: err.message };
    }
  });

  // ── 文件提取：执行 ──
  ipcMain.handle('extract:execute', async (event, payload) => {
    const { dir, strategy, params, deleteEmptyFolders, renameStrategy, deleteRemaining } = payload;
    const win = BrowserWindow.fromWebContents(event.sender);
    if (!dir) return { success: false, error: '目录为空' };
    const dirCheck = validatePath(dir);
    if (!dirCheck.valid) return { success: false, error: `目录校验失败: ${dirCheck.error}` };

    // 保存参数到配置
    const config = loadConfig();
    updateConfigSection(config, 'fileCleaner', {
      lastExtractDir: dir,
      extractStrategy: strategy,
      extractTopN: params.topN,
      extractSizeThreshold: params.sizeThresholdMB,
      deleteEmptyFolders,
      deleteRemaining,
      renameStrategy
    });

    try {
      const result = executeExtract(dir, strategy, params, deleteEmptyFolders, { renameStrategy, deleteRemaining }, (info) => {
        if (win && !win.isDestroyed()) {
          win.webContents.send('extract:progress', info);
        }
      });
      return result;
    } catch (err) {
      return { success: false, error: err.message };
    }
  });

  // ── 重复文件查找：扫描 ──
  ipcMain.handle('duplicate:scan', async (event, payload) => {
    const { dirs, ignoreDirs, keepStrategy } = payload;
    if (!dirs || dirs.length === 0) {
      return { success: false, error: '请至少选择一个目录' };
    }
    const dirsCheck = validatePaths(dirs);
    if (!dirsCheck.valid) {
      return { success: false, error: `扫描目录校验失败: ${dirsCheck.error}` };
    }

    // 保存扫描目录、忽略列表、保留策略到配置
    const config = loadConfig();
    updateConfigSection(config, 'duplicateFinder', {
      lastScanDirs: dirs,
      ignoreDirs: ignoreDirs || ['bin'],
      keepStrategy: keepStrategy || 'pathFirst'
    });

    try {
      const result = scanDuplicates(dirs, ignoreDirs || ['bin'], keepStrategy || 'pathFirst');
      return { success: true, ...result };
    } catch (err) {
      return { success: false, error: err.message };
    }
  });

  // ── 重复文件查找：删除单个文件 ──
  ipcMain.handle('duplicate:delete', async (event, payload) => {
    const { filePath } = payload;
    if (!filePath) return { success: false, error: '文件路径为空' };
    const check = validatePath(filePath);
    if (!check.valid) return { success: false, error: check.error };
    return deleteFile(filePath);
  });

  // ── 重复文件查找：批量删除（自动处理） ──
  ipcMain.handle('duplicate:deleteBatch', async (event, payload) => {
    const { fileGroups } = payload;
    const win = BrowserWindow.fromWebContents(event.sender);

    // 校验所有路径
    const allPaths = (fileGroups || []).flat();
    for (const fp of allPaths) {
      const check = validatePath(fp);
      if (!check.valid) {
        return { deleted: 0, errors: [{ path: fp, error: check.error }], total: allPaths.length };
      }
    }

    try {
      const result = deleteBatch(fileGroups, (info) => {
        if (win && !win.isDestroyed()) {
          win.webContents.send('duplicate:progress', info);
        }
      });
      return result;
    } catch (err) {
      return { success: false, error: err.message };
    }
  });
}

module.exports = { registerIpcHandlers };
