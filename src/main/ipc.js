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
const { scanDuplicates, deleteFile, deleteBatch, collectFiles } = require('./duplicate-finder');
const { getDiskIdentifier } = require('./disk-identifier');
const {
  saveIndexFile,
  loadIndexFile,
  listIndexFiles,
  deleteIndexFile,
  updateIndexFile,
  updateIndexTag,
  createIndexData,
  generateIndexFileName,
  compareFiles,
  extractExternalFiles,
  getConfigDir: getIndexConfigDir
} = require('./file-index');

/**
 * 路径安全校验：检查路径是否为合法的本地文件/网络路径
 * 防止渲染进程传入恶意路径（如 http://、ftp:// 等）
 * @param {string} filePath - 待校验的文件路径
 * @returns {{ valid: boolean, error?: string }}
 */

// 合并任务互斥锁：防止并发合并导致临时文件冲突
let mergeLock = false;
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

    // 并发互斥：同一时间只允许一个合并任务
    if (mergeLock) {
      return { success: false, error: '已有合并任务正在进行，请等待完成' };
    }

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
      mergeLock = true;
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
    } finally {
      mergeLock = false;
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
    const { dir, strategy, params, deleteEmptyFolders, renameStrategy, deleteRemaining, previewList } = payload;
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
      }, previewList);
      return result;
    } catch (err) {
      return { success: false, error: err.message };
    }
  });

  // ── 重复文件查找：扫描（支持合并外部索引） ──
  ipcMain.handle('duplicate:scan', async (event, payload) => {
    const { dirs, ignoreDirs, keepStrategy, indexFiles, mergeWithIndex } = payload;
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
      // 检查扫描目录是否实际存在（防止硬盘拔掉后仍用缓存/索引数据返回假结果）
      const existingDirs = dirs.filter((d) => fs.existsSync(d));
      if (existingDirs.length === 0) {
        return { success: false, error: '扫描目录不存在（移动硬盘可能已拔掉或路径无效）' };
      }
      // 加载外部索引文件并提取文件列表
      let externalFiles = [];
      if (mergeWithIndex && indexFiles && indexFiles.length > 0) {
        // 获取当前盘的 diskId，用于跳过本盘的索引（本盘文件已在扫描中，不需要作为外部文件合并）
        let currentDiskId = null;
        try {
          const diskInfo = await getDiskIdentifier(dirs[0]);
          if (diskInfo) {
            currentDiskId = diskInfo.diskId;
          }
        } catch (e) {
          // 获取 diskId 失败时不影响扫描，只是无法过滤本盘索引
        }

        const loadedIndices = [];
        for (const idxPath of indexFiles) {
          const result = loadIndexFile(idxPath);
          if (result.success) {
            const indexData = result.data;
            // 跳过与当前盘 diskId 相同的索引——这是本盘的索引，文件已在扫描中
            if (currentDiskId && indexData.diskId === currentDiskId) {
              continue;
            }
            loadedIndices.push(indexData);
          }
        }
        externalFiles = extractExternalFiles(loadedIndices);
      }

      const result = scanDuplicates(dirs, ignoreDirs || ['bin'], keepStrategy || 'pathFirst', externalFiles);
      return { success: true, ...result };
    } catch (err) {
      return { success: false, error: err.message };
    }
  });

  // ── 文件系统：检查路径是否存在 ──
  ipcMain.handle('fs:exists', async (event, targetPath) => {
    if (!targetPath) return false;
    const check = validatePath(targetPath);
    if (!check.valid) return false;
    try {
      return fs.existsSync(targetPath);
    } catch (e) {
      return false;
    }
  });

  // ── 文件索引：获取磁盘唯一标识 ──
  ipcMain.handle('index:getDiskId', async (event, payload) => {
    const { scanDir } = payload;
    if (!scanDir) {
      return { success: false, error: '扫描目录为空' };
    }
    const dirCheck = validatePath(scanDir);
    if (!dirCheck.valid) {
      return { success: false, error: `路径校验失败: ${dirCheck.error}` };
    }
    try {
      const diskInfo = await getDiskIdentifier(scanDir);
      if (!diskInfo) {
        return { success: false, error: '无法获取磁盘标识' };
      }
      return { success: true, ...diskInfo };
    } catch (err) {
      return { success: false, error: err.message };
    }
  });

  // ── 文件索引：扫描当前盘并保存索引 ──
  ipcMain.handle('index:save', async (event, payload) => {
    const { scanDirs, ignoreDirs, tag, diskId, filePath } = payload;
    if (!scanDirs || scanDirs.length === 0) {
      return { success: false, error: '请至少选择一个扫描目录' };
    }
    const dirsCheck = validatePaths(scanDirs);
    if (!dirsCheck.valid) {
      return { success: false, error: `扫描目录校验失败: ${dirsCheck.error}` };
    }

    try {
      // 收集当前盘的文件
      const allFiles = [];
      for (const dir of scanDirs) {
        if (!fs.existsSync(dir)) continue;
        const files = collectFiles(dir, ignoreDirs || ['bin']);
        allFiles.push(...files);
      }

      // 创建索引数据
      const indexData = createIndexData({
        diskId: diskId || 'unknown',
        tag: tag || '',
        scanDirs,
        ignoreDirs: ignoreDirs || ['bin'],
        files: allFiles
      });

      // 保存
      const result = saveIndexFile(indexData, filePath);
      if (result.success) {
        return { success: true, filePath: result.filePath, fileCount: allFiles.length, indexData };
      }
      return result;
    } catch (err) {
      return { success: false, error: err.message };
    }
  });

  // ── 文件索引：更新已有索引文件 ──
  ipcMain.handle('index:update', async (event, payload) => {
    const { filePath, scanDirs, ignoreDirs } = payload;
    if (!filePath) {
      return { success: false, error: '索引文件路径为空' };
    }
    const pathCheck = validatePath(filePath);
    if (!pathCheck.valid) {
      return { success: false, error: `路径校验失败: ${pathCheck.error}` };
    }

    try {
      // 收集当前盘的文件
      const allFiles = [];
      for (const dir of (scanDirs || [])) {
        if (!fs.existsSync(dir)) continue;
        const files = collectFiles(dir, ignoreDirs || ['bin']);
        allFiles.push(...files);
      }

      const result = updateIndexFile(filePath, allFiles, scanDirs, ignoreDirs);
      return result;
    } catch (err) {
      return { success: false, error: err.message };
    }
  });

  // ── 文件索引：加载索引文件 ──
  ipcMain.handle('index:load', async (event, payload) => {
    const { filePath } = payload;
    if (!filePath) {
      return { success: false, error: '索引文件路径为空' };
    }
    const pathCheck = validatePath(filePath);
    if (!pathCheck.valid) {
      return { success: false, error: `路径校验失败: ${pathCheck.error}` };
    }
    const result = loadIndexFile(filePath);
    return result;
  });

  // ── 文件索引：修改索引标签 ──
  ipcMain.handle('index:updateTag', async (event, payload) => {
    const { filePath, newTag } = payload;
    if (!filePath) {
      return { success: false, error: '索引文件路径为空' };
    }
    const pathCheck = validatePath(filePath);
    if (!pathCheck.valid) {
      return { success: false, error: `路径校验失败: ${pathCheck.error}` };
    }
    return updateIndexTag(filePath, newTag);
  });

  // ── 文件索引：列出 config 目录下的索引文件 ──
  ipcMain.handle('index:list', async (event, payload) => {
    const { dir } = payload || {};
    const targetDir = dir || getIndexConfigDir();
    try {
      const files = listIndexFiles(targetDir);
      return { success: true, files, configDir: targetDir };
    } catch (err) {
      return { success: false, error: err.message };
    }
  });

  // ── 文件索引：删除索引文件 ──
  ipcMain.handle('index:delete', async (event, payload) => {
    const { filePath } = payload;
    if (!filePath) {
      return { success: false, error: '索引文件路径为空' };
    }
    const pathCheck = validatePath(filePath);
    if (!pathCheck.valid) {
      return { success: false, error: `路径校验失败: ${pathCheck.error}` };
    }
    return deleteIndexFile(filePath);
  });

  // ── 文件索引：选择索引文件（文件选择对话框） ──
  ipcMain.handle('index:selectFiles', async (event, options) => {
    const win = BrowserWindow.fromWebContents(event.sender);
    const defaultOpts = {
      title: '选择索引文件',
      properties: ['openFile', 'multiSelections'],
      filters: [
        { name: '文件索引', extensions: ['fidx'] },
        { name: '所有文件', extensions: ['*'] }
      ]
    };
    const result = await dialog.showOpenDialog(win, { ...defaultOpts, ...options });
    return result.canceled ? [] : result.filePaths;
  });

  // ── 文件索引：选择保存路径 ──
  ipcMain.handle('index:selectSavePath', async (event, options) => {
    const win = BrowserWindow.fromWebContents(event.sender);
    const defaultOpts = {
      title: '选择索引文件保存位置',
      properties: ['openDirectory', 'createDirectory']
    };
    const result = await dialog.showOpenDialog(win, { ...defaultOpts, ...options });
    return result.canceled ? null : result.filePaths[0];
  });

  // ── 文件索引：比对当前扫描与索引文件 ──
  ipcMain.handle('index:compare', async (event, payload) => {
    const { scanDirs, ignoreDirs, indexFilePath } = payload;
    if (!scanDirs || scanDirs.length === 0) {
      return { success: false, error: '请至少选择一个扫描目录' };
    }
    if (!indexFilePath) {
      return { success: false, error: '索引文件路径为空' };
    }

    const dirsCheck = validatePaths(scanDirs);
    if (!dirsCheck.valid) {
      return { success: false, error: `扫描目录校验失败: ${dirsCheck.error}` };
    }
    const idxCheck = validatePath(indexFilePath);
    if (!idxCheck.valid) {
      return { success: false, error: `索引文件路径校验失败: ${idxCheck.error}` };
    }

    try {
      // 收集当前盘的文件
      const allFiles = [];
      for (const dir of scanDirs) {
        if (!fs.existsSync(dir)) continue;
        const files = collectFiles(dir, ignoreDirs || ['bin']);
        allFiles.push(...files);
      }

      // 加载索引文件
      const indexResult = loadIndexFile(indexFilePath);
      if (!indexResult.success) {
        return indexResult;
      }

      // 比对
      const diff = compareFiles(allFiles, indexResult.data);

      return {
        success: true,
        diff,
        indexData: indexResult.data,
        currentFileCount: allFiles.length
      };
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

    // 校验所有路径（支持 {path, size} 对象和纯路径字符串两种格式）
    const allItems = (fileGroups || []).flat().map((item) => {
      if (typeof item === 'string') return { path: item, size: null };
      return { path: item.path, size: item.size || null };
    });
    for (const item of allItems) {
      const check = validatePath(item.path);
      if (!check.valid) {
        return { deleted: 0, errors: [{ path: item.path, error: check.error }], total: allItems.length };
      }
    }

    try {
      const result = deleteBatch(allItems.map((item) => ({ path: item.path, size: item.size })), (info) => {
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
