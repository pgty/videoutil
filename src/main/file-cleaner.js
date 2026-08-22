/**
 * 文件名清洗 + 文件提取模块
 *
 * 功能1：文件名清洗
 *   - 内置正则规则表，移除下载网站的广告前缀/后缀
 *   - 支持用户自定义规则（输入字面文本，自动匹配并移除）
 *   - 递归扫描目录，只命中第一个匹配规则
 *
 * 功能2：文件提取
 *   - 递归扫描子文件夹，提取最大N个文件或大于指定大小的文件
 *   - 移动到根目录，可选删除空文件夹
 */

const fs = require('fs');
const path = require('path');

/* ═══════════════════════════════════════
   媒体文件扩展名（文件提取时只处理这些类型）
   ═══════════════════════════════════════ */
const MEDIA_EXTENSIONS = new Set([
  // 视频
  '.mp4', '.mkv', '.avi', '.mov', '.wmv', '.flv', '.ts', '.m4v',
  '.mpg', '.mpeg', '.rmvb', '.rm', '.webm', '.vob', '.3gp', '.m2ts',
  '.mts', '.f4v', '.ogv',
  // 音频
  '.mp3', '.flac', '.wav', '.aac', '.ogg', '.m4a', '.wma', '.ape',
  '.opus', '.mka',
]);

/**
 * 判断文件是否为媒体文件（视频/音频）
 * 文件提取只处理媒体文件，忽略 .txt/.jpg/.url/.srt 等附属文件
 * @param {string} fileName - 文件名
 * @returns {boolean}
 */
function isMediaFile(fileName) {
  const ext = path.extname(fileName).toLowerCase();
  return MEDIA_EXTENSIONS.has(ext);
}

/* ═══════════════════════════════════════
   内置正则规则表（从 RenameFile.py 迁移）
   ═══════════════════════════════════════ */

const BUILTIN_RULES = [
  { pattern: '^.*?@\\s*', replacement: '' },
  { pattern: '^.*?Xyz\\s*', replacement: '' },
  { pattern: '^\\s+', replacement: '' },
  { pattern: '-Uncensored-Nyap2p\\.Com', replacement: '' },
  { pattern: '\\s*-Nyap2p\\.Com\\s*', replacement: '' },
  { pattern: '^\\s*【66X.LA】嫩模網黃線上播放--', replacement: '' },
  { pattern: '^\\s*【66X.LA】國產網黃線上播放--', replacement: '' },
  { pattern: '^\\s*【U6A6.COM】-最强磁力-', replacement: '' },
  { pattern: '^\\s*【U6A6.COM】-', replacement: '' },
  { pattern: '^\\s*\\[U5A5.COM\\]-最快網黃資源更新-', replacement: '' },
  { pattern: '^\\s*【U5A5.COM】-最快FC2資源更新免費速賞-', replacement: '' },
  { pattern: '^\\s*【1234Vv.Com】-最强资源站-', replacement: '' },
  { pattern: '^\\s*【1234VV.COM】-最新發布-', replacement: '' },
  { pattern: '\\s*javbt\\.net_\\s*', replacement: '' },
  { pattern: '\\s*rh20s8\\.com\\s*', replacement: '' },
  { pattern: '\\s*Ml2074\\.Com\\s*', replacement: '' },
  { pattern: '\\s*ml2074\\.com\\s*', replacement: '' },
  { pattern: '\\s*-nyap2p\\.com\\s*', replacement: '' },
  { pattern: '\\s*Ty999\\.Me\\s*', replacement: '' },
  { pattern: '\\s*_FHD_CH\\s*', replacement: '' },
  { pattern: '\\s*-FHD\\s*', replacement: '' },
  { pattern: '\\s*6K-C\\s*', replacement: '' },
  { pattern: '\\s*-Fhd\\s*', replacement: '' },
  { pattern: '\\s*_1K-C\\s*', replacement: '' },
  { pattern: '\\s*_2K-C\\s*', replacement: '' },
  { pattern: '\\s*_4K-C\\s*', replacement: '' },
  { pattern: '\\s*-C\\s*', replacement: '' },
  { pattern: '\\s*-HD\\s*', replacement: '' },
  { pattern: '\\s*_sp\\s*', replacement: '' },
  { pattern: '\\s*_60FPS\\s*', replacement: '' },
  { pattern: '\\s*-60fps\\s*', replacement: '' },
  { pattern: '\\s*Milan@ml2074\\.com_\\s*', replacement: '' },
  { pattern: '\\s*Milan@ty999\\.me_\\s*', replacement: '' },
  { pattern: '\\s*ml2074\\.com\\s*', replacement: '' },
  { pattern: '\\s*ty999\\.me_\\s*', replacement: '' },
  { pattern: '\\s*_sp_4K\\s*', replacement: '' },
  { pattern: '^\\s*kcf9\\.com\\s*', replacement: '' },
  { pattern: '^\\s*【U5A5.COM】S級全網免費片源最快更新-', replacement: '' },
  { pattern: '^\\s*【U5A5.COM】-國產資源必看點-', replacement: '' },
  { pattern: '^\\s*【U5A5.COM】-國產亞洲資源最速更新-', replacement: '' },
  { pattern: '^\\s*【U5A5.COM】-國產亞洲網黃資源-', replacement: '' },
  { pattern: '^\\s*【U5A5.COM】-國產亞洲網紅資源-', replacement: '' },
  { pattern: '^\\s*【U5A5.COM】-全球最新資源免費快更-', replacement: '' },
  { pattern: '^\\s*【U5A5.COM】-最速亞洲新資源日更-', replacement: '' },
  { pattern: '\\s*big2048\\.com\\s*', replacement: '' },
  { pattern: '\\s*vvv7\\.cc-\\s*', replacement: '' },
];

/* ═══════════════════════════════════════
   文件名清洗逻辑
   ═══════════════════════════════════════ */

/**
 * 转义正则特殊字符（用于自定义规则的字面文本匹配）
 * @param {string} str
 * @returns {string}
 */
function escapeRegex(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * 预编译内置规则的正则表达式（避免每次调用都重新编译）
 */
const COMPILED_BUILTIN_RULES = BUILTIN_RULES.map((rule) => ({
  ...rule,
  regex: new RegExp(rule.pattern)
}));

/**
 * 对单个文件名应用清洗规则
 * 先尝试内置正则规则（只命中第一个匹配），再应用自定义规则
 * @param {string} fileName - 原始文件名
 * @param {string[]} customRules - 自定义规则文本数组
 * @returns {string} 清洗后的文件名
 */
function cleanFileName(fileName, customRules) {
  let result = fileName;

  // 1. 内置规则：只命中第一个匹配就停止（使用预编译正则）
  for (const rule of COMPILED_BUILTIN_RULES) {
    if (rule.regex.test(result)) {
      result = result.replace(rule.regex, rule.replacement);
      break;
    }
  }

  // 2. 自定义规则：逐个匹配并移除（字面文本匹配）
  if (customRules && customRules.length > 0) {
    for (const text of customRules) {
      if (!text) continue;
      const escaped = escapeRegex(text);
      const regex = new RegExp(escaped, 'g');
      result = result.replace(regex, '');
    }
  }

  // 3. 清理可能残留的首尾空格
  result = result.trim();

  return result;
}

/**
 * 递归收集目录下所有文件
 * @param {string} dir
 * @returns {Array<{name, path, dir}>}
 */
function collectAllFiles(dir) {
  const results = [];
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isFile()) {
      results.push({ name: entry.name, path: fullPath, dir });
    } else if (entry.isDirectory()) {
      results.push(...collectAllFiles(fullPath));
    }
  }
  return results;
}

/**
 * 预览文件名清洗结果
 * @param {string} dir - 目标目录
 * @param {string[]} customRules - 自定义规则
 * @returns {Array<{ name, newName, path, changed }>}
 */
function previewClean(dir, customRules) {
  if (!fs.existsSync(dir)) {
    throw new Error('目录不存在');
  }

  const files = collectAllFiles(dir);
  const preview = [];

  for (const file of files) {
    const newName = cleanFileName(file.name, customRules);
    preview.push({
      name: file.name,
      newName,
      path: file.path,
      changed: newName !== file.name
    });
  }

  return preview;
}

/**
 * 执行文件名清洗
 * @param {string} dir - 目标目录
 * @param {string[]} customRules - 自定义规则
 * @param {function} [onProgress] - 进度回调
 * @returns {object} { renamed, skipped, errors }
 */
function executeClean(dir, customRules, onProgress) {
  if (!fs.existsSync(dir)) {
    return { success: false, error: '目录不存在' };
  }

  const files = collectAllFiles(dir);
  const total = files.length;
  let renamed = 0;
  let skipped = 0;
  const errors = [];
  let processed = 0;

  for (const file of files) {
    processed++;
    const newName = cleanFileName(file.name, customRules);

    if (newName === file.name) {
      skipped++;
      if (onProgress) {
        onProgress({ name: file.name, newName, action: 'skip', processed, total });
      }
      continue;
    }

    if (!newName || newName === '.') {
      skipped++;
      if (onProgress) {
        onProgress({ name: file.name, newName: '(空名，跳过)', action: 'skip', processed, total });
      }
      continue;
    }

    const newPath = path.join(path.dirname(file.path), newName);

    try {
      // 处理重名冲突
      let finalPath = newPath;
      if (fs.existsSync(finalPath) && finalPath !== file.path) {
        const ext = path.extname(newName);
        const base = path.basename(newName, ext);
        let counter = 1;
        while (fs.existsSync(finalPath)) {
          finalPath = path.join(path.dirname(file.path), `${base} (${counter})${ext}`);
          counter++;
        }
      }

      fs.renameSync(file.path, finalPath);
      renamed++;
      if (onProgress) {
        onProgress({
          name: file.name,
          newName: path.basename(finalPath),
          action: 'rename',
          processed,
          total
        });
      }
    } catch (err) {
      errors.push({ name: file.name, error: err.message });
      if (onProgress) {
        onProgress({ name: file.name, newName, action: 'error', error: err.message, processed, total });
      }
    }
  }

  return { success: errors.length === 0, renamed, skipped, errors, total };
}

/* ═══════════════════════════════════════
   文件提取逻辑
   ═══════════════════════════════════════ */

/**
 * 收集目标目录下每个一级子文件夹及其所有层级文件（递归）
 * 每个一级子文件夹独立处理，内部递归收集所有嵌套文件
 * @param {string} rootDir - 根目录
 * @returns {Array<{ dir, files: Array<{name, path, size}> }>}
 */
function collectSubfolders(rootDir) {
  const results = [];
  let entries;
  try {
    entries = fs.readdirSync(rootDir, { withFileTypes: true });
  } catch (e) {
    return results;
  }

  // 递归收集某个子文件夹内所有层级的文件（仅媒体文件）
  function collectFilesDeep(dir) {
    const files = [];
    let subEntries;
    try {
      subEntries = fs.readdirSync(dir, { withFileTypes: true });
    } catch (e) {
      return files;
    }
    for (const entry of subEntries) {
      const fullPath = path.join(dir, entry.name);
      if (entry.isFile()) {
        // 只收集媒体文件，忽略 .txt/.jpg/.url/.srt 等附属文件
        if (!isMediaFile(entry.name)) continue;
        try {
          const stat = fs.statSync(fullPath);
          files.push({ name: entry.name, path: fullPath, size: stat.size });
        } catch (e) {
          // 跳过无法访问的文件
        }
      } else if (entry.isDirectory()) {
        // 递归收集子目录
        files.push(...collectFilesDeep(fullPath));
      }
    }
    return files;
  }

  // 遍历一级子文件夹
  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    const subDir = path.join(rootDir, entry.name);
    const files = collectFilesDeep(subDir);
    if (files.length > 0) {
      results.push({ dir: subDir, files });
    }
  }

  return results;
}

/**
 * 获取唯一的目标路径（处理重名）
 * @param {string} targetDir
 * @param {string} fileName
 * @param {string} renameStrategy - 'parenthesis' (默认括号) | 'suffix' (后缀_序号)
 * @returns {string}
 */
function getUniquePath(targetDir, fileName, renameStrategy) {
  let targetPath = path.join(targetDir, fileName);
  if (!fs.existsSync(targetPath)) return targetPath;

  const ext = path.extname(fileName);
  // 仅当有扩展名时才拆分，无扩展名的文件/文件夹整体作为 base
  const base = ext ? path.basename(fileName, ext) : fileName;
  let counter = 1;
  while (fs.existsSync(targetPath)) {
    const suffix = renameStrategy === 'suffix' ? `${base}_${counter}${ext}` : `${base} (${counter})${ext}`;
    targetPath = path.join(targetDir, suffix);
    counter++;
  }
  return targetPath;
}

/**
 * 预览文件提取时，根据已占用名称集合计算唯一目标名
 * 跨文件夹同名冲突时，给第二个文件加序号
 * @param {string} rootDir - 根目录
 * @param {string} fileName - 原始文件名
 * @param {string} renameStrategy - 重命名策略
 * @param {Set<string>} usedNames - 已占用的目标文件名集合（会被更新）
 * @returns {{ targetName: string, conflict: boolean }}
 */
function resolveTargetName(rootDir, fileName, renameStrategy, usedNames) {
  // 先检查根目录是否已存在同名文件
  const existsOnDisk = fs.existsSync(path.join(rootDir, fileName));
  // 再检查本次提取是否已有同名目标
  const alreadyUsed = usedNames.has(fileName);

  if (!existsOnDisk && !alreadyUsed) {
    usedNames.add(fileName);
    return { targetName: fileName, conflict: false };
  }

  // 有冲突，生成带序号的唯一名
  const ext = path.extname(fileName);
  const base = ext ? path.basename(fileName, ext) : fileName;
  let counter = 1;
  let candidate;
  while (true) {
    candidate = renameStrategy === 'suffix'
      ? `${base}_${counter}${ext}`
      : `${base} (${counter})${ext}`;
    if (!fs.existsSync(path.join(rootDir, candidate)) && !usedNames.has(candidate)) {
      usedNames.add(candidate);
      return { targetName: candidate, conflict: true };
    }
    counter++;
  }
}

/**
 * 预览文件提取
 * @param {string} rootDir - 根目录
 * @param {string} strategy - 'topN' | 'sizeThreshold'
 * @param {object} params - { topN } 或 { sizeThresholdMB }
 * @param {object} [options] - { renameStrategy, deleteRemaining }
 * @returns {Array<{ folder, fileName, filePath, size, reason, targetName, conflict }>}
 */
function previewExtract(rootDir, strategy, params, options) {
  if (!fs.existsSync(rootDir)) {
    throw new Error('目录不存在');
  }

  const renameStrategy = options?.renameStrategy || 'parenthesis';
  const subfolders = collectSubfolders(rootDir);
  const extractList = [];
  const usedTargetNames = new Set(); // 已占用的目标文件名，跨文件夹去重

  for (const { dir, files } of subfolders) {
    // 跳过根目录的直接文件：它们已在根目录，无需提取
    if (dir === rootDir) continue;

    let toExtract = [];
    let remaining = [];

    if (strategy === 'topN') {
      const n = params.topN || 1;
      // 稳定排序：先按文件名排序作为二级键，再按大小降序，保证同大小文件结果确定
      const sorted = [...files].sort((a, b) => {
        if (b.size !== a.size) return b.size - a.size;
        return a.name.localeCompare(b.name);
      });
      toExtract = sorted.slice(0, n);
      remaining = sorted.slice(n);
    } else if (strategy === 'sizeThreshold') {
      const threshold = (params.sizeThresholdMB || 100) * 1024 * 1024;
      toExtract = files.filter((f) => f.size >= threshold);
      remaining = files.filter((f) => f.size < threshold);
      // 如果该子文件夹没有任何文件满足阈值：
      // - 未开启 deleteRemaining：跳过此文件夹（无需提取也无需删除）
      // - 开启了 deleteRemaining：仍然需要处理 remaining（用户明确要求删除非提取文件）
      if (toExtract.length === 0 && !options?.deleteRemaining) continue;
    }

    for (const file of toExtract) {
      // 用 usedTargetNames 集合做跨文件夹去重/冲突检测
      const { targetName, conflict } = resolveTargetName(rootDir, file.name, renameStrategy, usedTargetNames);

      extractList.push({
        folder: path.relative(rootDir, dir),
        folderPath: dir,
        fileName: file.name,
        filePath: file.path,
        size: file.size,
        reason: strategy === 'topN' ? `Top${params.topN || 1}` : `>= ${params.sizeThresholdMB || 100}MB`,
        targetName,
        conflict
      });
    }

    // 如果 deleteRemaining，标记待删除文件
    if (options?.deleteRemaining) {
      for (const file of remaining) {
        extractList.push({
          folder: path.relative(rootDir, dir),
          folderPath: dir,
          fileName: file.name,
          filePath: file.path,
          size: file.size,
          reason: strategy === 'topN' ? `非 Top${params.topN || 1} 待删除` : `< ${params.sizeThresholdMB || 100}MB 待删除`,
          targetName: '(删除)',
          conflict: false,
          willDelete: true
        });
      }
    }
  }

  return extractList;
}

/**
 * 执行文件提取
 * @param {string} rootDir - 根目录
 * @param {string} strategy - 'topN' | 'sizeThreshold'
 * @param {object} params - { topN } 或 { sizeThresholdMB }
 * @param {boolean} deleteEmptyFolders - 是否删除空文件夹
 * @param {object} [options] - { renameStrategy, deleteRemaining }
 * @param {function} [onProgress] - 进度回调
 * @returns {object} { moved, deletedFiles, deletedFolders, errors }
 */
function executeExtract(rootDir, strategy, params, deleteEmptyFolders, options, onProgress, extractList) {
  if (!fs.existsSync(rootDir)) {
    return { success: false, error: '目录不存在' };
  }

  // 使用渲染进程传来的预览快照（extractList），不再重新扫描目录
  // 这样保证执行结果与用户看到的预览完全一致
  if (!extractList || !Array.isArray(extractList) || extractList.length === 0) {
    return { success: false, error: '没有可提取的文件列表（请先预览）' };
  }

  const renameStrategy = options?.renameStrategy || 'parenthesis';

  const total = extractList.length;
  let moved = 0;
  let deletedFiles = 0;
  const errors = [];
  let processed = 0;

  // 执行移动/删除
  for (const item of extractList) {
    processed++;
    try {
      if (item.willDelete) {
        // 删除非提取文件
        fs.unlinkSync(item.filePath);
        deletedFiles++;
        if (onProgress) {
          onProgress({ fileName: item.fileName, folder: item.folder, action: 'delete', processed, total });
        }
      } else {
        // 移动提取文件：动态计算唯一目标路径，避免覆盖已有文件
        const targetPath = getUniquePath(rootDir, item.targetName, renameStrategy);
        const actualTargetName = path.basename(targetPath);
        fs.renameSync(item.filePath, targetPath);
        moved++;
        if (onProgress) {
          onProgress({ fileName: item.fileName, folder: item.folder, action: 'move', targetName: actualTargetName, processed, total });
        }
      }
    } catch (err) {
      // 跨盘移动
      if (err.code === 'EXDEV' && !item.willDelete) {
        try {
          const targetPath = getUniquePath(rootDir, item.targetName, renameStrategy);
          moveCrossDisk(item.filePath, targetPath);
          moved++;
          if (onProgress) {
            onProgress({ fileName: item.fileName, folder: item.folder, action: 'move', processed, total });
          }
        } catch (err2) {
          errors.push({ name: item.fileName, error: err2.message });
          if (onProgress) {
            onProgress({ fileName: item.fileName, folder: item.folder, action: 'error', error: err2.message, processed, total });
          }
        }
      } else {
        errors.push({ name: item.fileName, error: err.message });
        if (onProgress) {
          onProgress({ fileName: item.fileName, folder: item.folder, action: 'error', error: err.message, processed, total });
        }
      }
    }
  }

  // 删除空文件夹
  let deletedFolders = 0;
  if (deleteEmptyFolders) {
    // 先删除被提取文件夹中残留的非媒体附属文件（.jpg/.txt/.torrent 等）
    // 媒体文件已被提取走，剩下的附属文件没有保留价值
    const foldersToClean = new Set();
    for (const item of extractList) {
      if (item.folderPath) foldersToClean.add(item.folderPath);
    }
    let deletedAccessoryFiles = 0;
    for (const folderPath of foldersToClean) {
      deletedAccessoryFiles += deleteNonMediaFiles(folderPath);
    }
    if (deletedAccessoryFiles > 0) {
      deletedFiles += deletedAccessoryFiles;
      if (onProgress) {
        onProgress({ action: 'deleteAccessory', count: deletedAccessoryFiles, processed: total, total });
      }
    }

    // 再递归删除空文件夹
    const deleted = deleteEmptyDirs(rootDir);
    deletedFolders = deleted.length;
    if (onProgress && deleted.length > 0) {
      onProgress({ action: 'deleteFolders', folders: deleted, processed: total, total });
    }
  }

  return { success: errors.length === 0, moved, deletedFiles, deletedFolders, errors, total };
}

/**
 * 递归删除目录中的非媒体附属文件（.jpg/.txt/.torrent/.gif 等）
 * 媒体文件被提取后，这些附属文件没有保留价值
 * @param {string} dir - 要清理的目录
 * @returns {number} 删除的文件数
 */
function deleteNonMediaFiles(dir) {
  let count = 0;
  let entries;
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch (e) {
    return 0;
  }

  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isFile()) {
      if (!isMediaFile(entry.name)) {
        try {
          fs.unlinkSync(fullPath);
          count++;
        } catch (e) {
          // 忽略删除失败
        }
      }
    } else if (entry.isDirectory()) {
      count += deleteNonMediaFiles(fullPath);
    }
  }
  return count;
}

/**
 * 递归删除空文件夹
 * @param {string} rootDir
 * @returns {string[]} 被删除的文件夹路径列表
 */
function deleteEmptyDirs(rootDir) {
  const deleted = [];

  function scan(dir) {
    let entries;
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch (e) {
      return;
    }

    const subdirs = entries.filter((e) => e.isDirectory());
    for (const sub of subdirs) {
      const subPath = path.join(dir, sub.name);
      scan(subPath); // 先递归处理子目录
    }

    // 重新检查当前目录是否为空
    try {
      const remaining = fs.readdirSync(dir);
      if (remaining.length === 0 && dir !== rootDir) {
        fs.rmdirSync(dir);
        deleted.push(dir);
      }
    } catch (e) {
      // 忽略
    }
  }

  scan(rootDir);
  return deleted;
}

/**
 * 跨盘移动（文件提取用）
 * 注意：如果源文件删除失败，目标副本会残留，错误信息中提示用户。
 */
function moveCrossDisk(src, dest) {
  const stat = fs.statSync(src);
  if (stat.isFile()) {
    fs.copyFileSync(src, dest);
    try {
      fs.unlinkSync(src);
    } catch (e) {
      throw new Error(`文件已复制但源文件删除失败: ${e.message}（请手动清理源文件: ${src}）`);
    }
    return;
  }
  // 目录递归
  if (!fs.existsSync(dest)) fs.mkdirSync(dest, { recursive: true });
  const entries = fs.readdirSync(src, { withFileTypes: true });
  const copiedChildren = [];
  try {
    for (const entry of entries) {
      const destChild = path.join(dest, entry.name);
      moveCrossDisk(path.join(src, entry.name), destChild);
      copiedChildren.push(destChild);
    }
  } catch (e) {
    // 子文件处理失败：清理已复制的目标副本
    for (const copied of copiedChildren) {
      try {
        if (fs.statSync(copied).isDirectory()) {
          fs.rmSync(copied, { recursive: true, force: true });
        } else {
          fs.unlinkSync(copied);
        }
      } catch (_) {
        // 忽略清理失败
      }
    }
    throw new Error(`目录跨盘移动失败: ${e.message}（已回滚已复制的文件）`);
  }
  fs.rmdirSync(src);
}

module.exports = {
  BUILTIN_RULES,
  cleanFileName,
  previewClean,
  executeClean,
  previewExtract,
  executeExtract,
  isMediaFile,
  MEDIA_EXTENSIONS
};
