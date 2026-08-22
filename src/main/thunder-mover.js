/**
 * 迅雷下载完成文件移动模块
 * 负责扫描迅雷下载目录，将已完成的文件/文件夹移动到目标目录
 *
 * 判断逻辑：
 *   - 未完成的文件带有不完整后缀（.bt.xltd / .xltd / .aria2 / .!ut）
 *   - 完成的文件没有这些后缀
 *
 * 处理规则：
 *   1. 独立文件：无未完成后缀 → 移动；有 → 跳过
 *   2. 文件夹：递归检测是否存在未完成后缀文件
 *      - 不存在 → 移动整个文件夹
 *      - 存在   → 跳过
 *   3. .bat 批处理文件 → 不移动（保留在源目录）
 */

const fs = require('fs');
const path = require('path');

/**
 * 未完成下载文件的已知后缀集合（不区分大小写）
 * - .bt.xltd: 迅雷 BT 下载未完成
 * - .xltd:   迅雷普通下载未完成
 * - .aria2:  aria2 下载未完成
 * - .!ut:    uTorrent/BitComet 未完成
 */
const INCOMPLETE_SUFFIXES = ['.bt.xltd', '.xltd', '.aria2', '.!ut'];
const EXCLUDED_EXTENSIONS = ['.bat'];

/**
 * 判断文件名是否为未完成下载文件
 * 匹配已知的不完成后缀（.bt.xltd / .xltd / .aria2 / .!ut）
 * @param {string} fileName - 文件名
 * @returns {boolean}
 */
function isIncompleteFile(fileName) {
  const lower = fileName.toLowerCase();
  return INCOMPLETE_SUFFIXES.some((suffix) => lower.endsWith(suffix));
}

/**
 * 判断文件是否为需要排除的文件类型（如 .bat 批处理文件）
 * @param {string} fileName - 文件名
 * @returns {boolean}
 */
function isExcludedFile(fileName) {
  const ext = path.extname(fileName).toLowerCase();
  return EXCLUDED_EXTENSIONS.includes(ext);
}

/**
 * 递归检测目录中是否存在文件名与目录名有"包含关系"的文件
 * 用于判断文件夹是否已开始下载目标文件。
 * 匹配规则（大小写不敏感，双向包含）：
 *   - 文件名（去掉扩展名后）包含目录名 → 匹配
 *   - 或目录名包含文件名（去掉扩展名后） → 匹配
 *
 * @param {string} dirPath - 目录路径
 * @param {string} dirName - 目录名（用于匹配）
 * @param {number} [maxDepth] - 最大递归深度（防循环），默认无限制
 * @returns {boolean} 是否存在匹配文件
 */
function hasMatchingFile(dirPath, dirName, maxDepth) {
  if (maxDepth !== undefined && maxDepth < 0) return false;

  const dirNameLower = dirName.toLowerCase();

  let entries;
  try {
    entries = fs.readdirSync(dirPath, { withFileTypes: true });
  } catch (err) {
    console.warn(`扫描目录失败 ${dirPath}:`, err.message);
    return false;
  }

  for (const entry of entries) {
    if (entry.isFile()) {
      const fileBaseName = path.basename(entry.name, path.extname(entry.name)).toLowerCase();
      if (fileBaseName.includes(dirNameLower) || dirNameLower.includes(fileBaseName)) {
        return true;
      }
    } else if (entry.isDirectory()) {
      if (hasMatchingFile(path.join(dirPath, entry.name), dirName, maxDepth !== undefined ? maxDepth - 1 : undefined)) {
        return true;
      }
    }
  }

  return false;
}

/**
 * 递归检测目录中是否存在 .bt.xltd 后缀的文件
 * @param {string} dirPath - 目录路径
 * @param {number} [maxDepth] - 最大递归深度（防循环），默认无限制
 * @returns {boolean} 是否存在未完成文件
 */
function hasIncompleteFiles(dirPath, maxDepth) {
  if (maxDepth !== undefined && maxDepth < 0) return false;

  let entries;
  try {
    entries = fs.readdirSync(dirPath, { withFileTypes: true });
  } catch (err) {
    // 读取失败，保守起见认为有未完成文件（不移动）
    console.warn(`扫描目录失败 ${dirPath}:`, err.message);
    return true;
  }

  for (const entry of entries) {
    const fullPath = path.join(dirPath, entry.name);

    if (entry.isFile()) {
      if (isIncompleteFile(entry.name)) {
        return true;
      }
    } else if (entry.isDirectory()) {
      if (hasIncompleteFiles(fullPath, maxDepth !== undefined ? maxDepth - 1 : undefined)) {
        return true;
      }
    }
  }

  return false;
}

/**
 * 扫描源目录，分析哪些项可以移动、哪些需要跳过
 * @param {string} sourceDir - 源目录（迅雷下载目录）
 * @returns {{ movable: Array, skipped: Array }}
 *   movable: [{ name, type: 'file'|'folder', path }]
 *   skipped: [{ name, type: 'file'|'folder', reason }]
 */
function scanSourceDirectory(sourceDir) {
  const movable = [];
  const skipped = [];

  let entries;
  try {
    entries = fs.readdirSync(sourceDir, { withFileTypes: true });
  } catch (err) {
    throw new Error(`无法读取源目录: ${err.message}`);
  }

  for (const entry of entries) {
    const fullPath = path.join(sourceDir, entry.name);

    if (entry.isFile()) {
      if (isIncompleteFile(entry.name)) {
        skipped.push({
          name: entry.name,
          type: 'file',
          path: fullPath,
          reason: '未完成下载'
        });
      } else if (isExcludedFile(entry.name)) {
        skipped.push({
          name: entry.name,
          type: 'file',
          path: fullPath,
          reason: '批处理文件不移动'
        });
      } else {
        movable.push({
          name: entry.name,
          type: 'file',
          path: fullPath
        });
      }
    } else if (entry.isDirectory()) {
      const hasIncomplete = hasIncompleteFiles(fullPath);
      if (hasIncomplete) {
        skipped.push({
          name: entry.name,
          type: 'folder',
          path: fullPath,
          reason: '文件夹内含未完成下载'
        });
      } else if (!hasMatchingFile(fullPath, entry.name)) {
        skipped.push({
          name: entry.name,
          type: 'folder',
          path: fullPath,
          reason: '未开始下载（文件夹内无匹配文件）'
        });
      } else {
        movable.push({
          name: entry.name,
          type: 'folder',
          path: fullPath
        });
      }
    }
  }

  return { movable, skipped };
}

/**
 * 确保目标目录存在
 * @param {string} dirPath
 */
function ensureDir(dirPath) {
  if (!fs.existsSync(dirPath)) {
    fs.mkdirSync(dirPath, { recursive: true });
  }
}

/**
 * 判断路径是否为文件（而非目录）
 * @param {string} fullPath
 * @returns {boolean}
 */
function isFilePath(fullPath) {
  try {
    const stat = fs.statSync(fullPath);
    return stat.isFile();
  } catch (e) {
    return false;
  }
}

/**
 * 生成唯一的目标路径（处理重名冲突）
 * 如果目标已存在，在文件名后追加 (1), (2), ...
 * @param {string} targetDir - 目标目录
 * @param {string} baseName - 文件/文件夹名
 * @param {string} [ext] - 扩展名（含点），仅文件用
 * @param {string} [sourcePath] - 源路径（用于判断是文件还是文件夹）
 * @returns {string} 唯一的目标路径
 */
function getUniqueTargetPath(targetDir, baseName, ext, sourcePath) {
  let name = baseName;
  let extension = ext || '';

  // 如果没传 ext，仅当源路径是文件时才从 baseName 解析扩展名
  // 文件夹名含点（如 "My.Movie"）不应被拆分
  if (!ext) {
    const checkPath = sourcePath || path.join(targetDir, baseName);
    if (isFilePath(checkPath)) {
      const dotIdx = baseName.lastIndexOf('.');
      if (dotIdx > 0) {
        name = baseName.substring(0, dotIdx);
        extension = baseName.substring(dotIdx);
      }
    }
    // 如果是文件夹或不存在，整体作为 name，extension 为空
  }

  let targetPath = path.join(targetDir, name + extension);
  let counter = 1;
  while (fs.existsSync(targetPath)) {
    targetPath = path.join(targetDir, `${name} (${counter})${extension}`);
    counter++;
  }
  return targetPath;
}

/**
 * 执行移动操作
 * @param {object} options
 * @param {string} options.sourceDir - 源目录
 * @param {string} options.targetDir - 目标目录
 * @param {function} [options.onProgress] - 进度回调 (info) => void
 * @returns {Promise<object>} 移动结果 { moved, skipped, errors, details }
 */
async function moveCompletedFiles({ sourceDir, targetDir, onProgress }) {
  // 校验源目录
  if (!fs.existsSync(sourceDir)) {
    return { success: false, error: '源目录不存在' };
  }

  const sourceStat = fs.statSync(sourceDir);
  if (!sourceStat.isDirectory()) {
    return { success: false, error: '源路径不是目录' };
  }

  // 确保目标目录存在
  try {
    ensureDir(targetDir);
  } catch (err) {
    return { success: false, error: `无法创建目标目录: ${err.message}` };
  }

  // 扫描
  const { movable, skipped } = scanSourceDirectory(sourceDir);

  const totalItems = movable.length + skipped.length;
  if (totalItems === 0) {
    return {
      success: true,
      moved: 0,
      skipped: 0,
      errors: [],
      details: { movable: [], skipped: [] }
    };
  }

  // 汇报扫描结果
  if (onProgress) {
    onProgress({
      phase: 'scan_complete',
      movable: movable.length,
      skipped: skipped.length,
      total: totalItems
    });
  }

  const errors = [];
  let movedCount = 0;
  let processedCount = 0;

  // 先处理被跳过的项（汇报进度）
  for (const item of skipped) {
    processedCount++;
    if (onProgress) {
      onProgress({
        phase: 'processing',
        currentName: item.name,
        currentType: item.type,
        action: 'skip',
        reason: item.reason,
        processed: processedCount,
        total: totalItems,
        percent: Math.round((processedCount / totalItems) * 100)
      });
    }
  }

  // 处理可移动项
  for (const item of movable) {
    processedCount++;
    let action = 'move';
    let errorMsg = null;

    try {
      const targetPath = getUniqueTargetPath(targetDir, item.name, undefined, item.path);

      // 使用 fs.renameSync 移动（同盘快，跨盘会自动复制+删除）
      fs.renameSync(item.path, targetPath);
      movedCount++;
    } catch (err) {
      // 跨盘移动可能失败，尝试复制+删除
      if (err.code === 'EXDEV') {
        try {
          // 重新获取目标路径（防止之前的 rename 部分创建了文件）
          const targetPath2 = getUniqueTargetPath(targetDir, item.name, undefined, item.path);
          moveCrossDisk(item.path, targetPath2);
          movedCount++;
        } catch (err2) {
          action = 'error';
          errorMsg = err2.message;
          errors.push({ name: item.name, path: item.path, error: err2.message });
        }
      } else {
        action = 'error';
        errorMsg = err.message;
        errors.push({ name: item.name, path: item.path, error: err.message });
      }
    }

    if (onProgress) {
      onProgress({
        phase: 'processing',
        currentName: item.name,
        currentType: item.type,
        action,
        error: errorMsg,
        processed: processedCount,
        total: totalItems,
        percent: Math.round((processedCount / totalItems) * 100)
      });
    }
  }

  return {
    success: errors.length === 0,
    moved: movedCount,
    skipped: skipped.length,
    errors,
    details: {
      movable: movable.map((m) => ({ name: m.name, type: m.type })),
      skipped: skipped.map((s) => ({ name: s.name, type: s.type, reason: s.reason }))
    }
  };
}

/**
 * 跨盘移动：递归复制后删除源
 * 注意：如果源文件删除失败，目标副本会残留（不回滚已有副本），
 *       调用方应在错误信息中提示用户可能存在重复副本。
 * @param {string} src - 源路径
 * @param {string} dest - 目标路径
 */
function moveCrossDisk(src, dest) {
  const stat = fs.statSync(src);

  if (stat.isFile()) {
    fs.copyFileSync(src, dest);
    try {
      fs.unlinkSync(src);
    } catch (e) {
      // 源删除失败：目标副本已存在，报错并提示用户
      throw new Error(`文件已复制到目标但源文件删除失败: ${e.message}（目标副本: ${dest}，请手动清理源文件: ${src}）`);
    }
    return;
  }

  // 目录：递归复制
  ensureDir(dest);
  const entries = fs.readdirSync(src, { withFileTypes: true });
  const copiedChildren = [];
  try {
    for (const entry of entries) {
      const srcChild = path.join(src, entry.name);
      const destChild = path.join(dest, entry.name);
      moveCrossDisk(srcChild, destChild);
      copiedChildren.push(destChild);
    }
  } catch (e) {
    // 子文件处理失败：清理已复制的目标副本，避免半拷贝状态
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
    throw new Error(`目录跨盘移动失败: ${e.message}（已回滚已复制的文件，源目录保持不变）`);
  }

  // 删除空源目录
  fs.rmdirSync(src);
}

module.exports = {
  isIncompleteFile,
  isExcludedFile,
  hasIncompleteFiles,
  scanSourceDirectory,
  moveCompletedFiles
};
