/**
 * 重复文件查找模块
 *
 * 功能：
 *   1. 遍历多个目录及其子目录下的所有文件
 *   2. 按文件名分组，查找同名文件
 *   3. 同名 + 同大小 → 重复文件（可自动处理：按策略保留一个，删其余）
 *   4. 同名 + 不同大小 → 同名异大小文件（可手动处理，也按策略标记默认保留）
 *   5. 支持忽略指定目录名（如 bin）
 *   6. 支持多种保留策略：路径优先 / 容量最大 / 容量最小 / 容量适中
 */

/**
 * 保留策略类型
 * - pathFirst: 按路径排序，保留第一个（默认，兼容旧逻辑）
 * - largest:   保留容量最大的文件
 * - smallest:  保留容量最小的文件
 * - medium:    保留容量适中的文件（多个文件中大小居中的那个）
 */
const KEEP_STRATEGIES = ['pathFirst', 'largest', 'smallest', 'medium'];

/**
 * 根据保留策略，计算给定文件组中应保留的文件索引
 *
 * @param {Array<{path,size,dir,sizeFormatted}>} files - 组内文件列表
 * @param {string} strategy - 保留策略
 * @returns {number} 应保留的文件在 files 数组中的索引
 */
function computeKeepIndex(files, strategy) {
  if (!files || files.length === 0) return -1;
  if (files.length === 1) return 0;

  // 安全策略：混合来源组（同时含 drive 和 index 来源）优先保留本地文件（source==='drive'），
  // 防止保留索引项而导致本地文件被删除
  const hasDrive = files.some((f) => f.source !== 'index');
  const hasIndex = files.some((f) => f.source === 'index');
  if (hasDrive && hasIndex) {
    // 仅在本地文件中按策略选择保留项
    const localIndices = files.map((f, i) => ({ idx: i, f })).filter((x) => x.f.source !== 'index');
    if (localIndices.length > 0) {
      const localFiles = localIndices.map((x) => x.f);
      const localKeepIdx = computeKeepIndexInner(localFiles, strategy);
      return localIndices[localKeepIdx].idx;
    }
  }

  return computeKeepIndexInner(files, strategy);
}

/**
 * 实际的保留策略计算（内部函数）
 */
function computeKeepIndexInner(files, strategy) {
  if (!files || files.length === 0) return -1;
  if (files.length === 1) return 0;

  switch (strategy) {
    case 'largest':
      // 保留容量最大的；并列时取第一个遇到的
      return files.reduce(
        (bestIdx, f, i) => (f.size > files[bestIdx].size ? i : bestIdx),
        0
      );

    case 'smallest':
      // 保留容量最小的；并列时取第一个遇到的
      return files.reduce(
        (bestIdx, f, i) => (f.size < files[bestIdx].size ? i : bestIdx),
        0
      );

    case 'medium': {
      // 保留容量适中的：按大小排序，取中间那个
      // 如果文件数为偶数，取靠前一半的最后一个（即偏小一侧的中位数）
      const sortedIndices = files
        .map((f, i) => ({ idx: i, size: f.size }))
        .sort((a, b) => a.size - b.size);
      const midPos = Math.floor((sortedIndices.length - 1) / 2);
      return sortedIndices[midPos].idx;
    }

    case 'pathFirst':
    default:
      // 按路径排序，保留第一个（兼容旧逻辑）
      return files.reduce(
        (bestIdx, f, i) => (f.path.localeCompare(files[bestIdx].path, 'zh') < 0 ? i : bestIdx),
        0
      );
  }
}

const fs = require('fs');
const path = require('path');

/**
 * 递归收集目录下所有文件
 * @param {string} dir - 扫描目录
 * @param {string[]} ignoreDirs - 要忽略的目录名列表（匹配目录名，非路径）
 * @returns {Array<{ name, path, size, dir }>}
 */
function collectFiles(dir, ignoreDirs) {
  const results = [];
  const ignoreSet = new Set((ignoreDirs || []).map((d) => d.toLowerCase()));

  function scan(currentDir) {
    let entries;
    try {
      entries = fs.readdirSync(currentDir, { withFileTypes: true });
    } catch (e) {
      return;
    }

    for (const entry of entries) {
      if (entry.isDirectory()) {
        // 检查是否在忽略列表中
        if (ignoreSet.has(entry.name.toLowerCase())) {
          continue;
        }
        scan(path.join(currentDir, entry.name));
      } else if (entry.isFile()) {
        const fullPath = path.join(currentDir, entry.name);
        try {
          const stat = fs.statSync(fullPath);
          results.push({
            name: entry.name,
            path: fullPath,
            size: stat.size,
            dir: currentDir
          });
        } catch (e) {
          // 跳过无法访问的文件
        }
      }
    }
  }

  scan(dir);
  return results;
}

/**
 * 扫描多个目录，查找重复文件
 *
 * @param {string[]} dirs - 要扫描的目录列表
 * @param {string[]} ignoreDirs - 要忽略的目录名列表
 * @param {string} [keepStrategy='pathFirst'] - 保留策略：pathFirst / largest / smallest / medium
 * @returns {object} { groups, stats, keepStrategy }
 *   groups: Array<{
 *     fileName, files: Array<{path,size,dir,sizeFormatted}>,
 *     allSameSize, duplicate, canAutoProcess, keepIndex
 *   }>
 */
function scanDuplicates(dirs, ignoreDirs, keepStrategy, externalFiles) {
  const allFiles = [];
  const currentDrivePaths = new Set(); // 当前盘的文件路径集合（用于区分来源）

  for (const dir of dirs) {
    if (!dir || !fs.existsSync(dir)) continue;
    const files = collectFiles(dir, ignoreDirs);
    for (const f of files) {
      f.source = 'drive'; // 标记来源为当前扫描的硬盘
      currentDrivePaths.add(f.path.toLowerCase());
    }
    allFiles.push(...files);
  }

  // 合并外部索引文件中的文件（来自其他硬盘的索引）
  if (externalFiles && externalFiles.length > 0) {
    for (const f of externalFiles) {
      // 跳过与当前盘重复的路径（避免同一文件被同时计入）
      if (currentDrivePaths.has(f.path.toLowerCase())) continue;
      allFiles.push({
        name: f.name,
        path: f.path,
        size: f.size,
        dir: f.dir || '',
        source: f.source || 'index',
        diskId: f.diskId || '',
        tag: f.tag || ''
      });
    }
  }

  // 按文件名分组
  const nameMap = new Map();
  for (const file of allFiles) {
    if (!nameMap.has(file.name)) {
      nameMap.set(file.name, []);
    }
    nameMap.get(file.name).push(file);
  }

  // 过滤出有重复的组（>= 2个文件）
  const groups = [];
  for (const [fileName, files] of nameMap) {
    if (files.length < 2) continue;

    // 检查是否所有文件大小一致
    const firstSize = files[0].size;
    const allSameSize = files.every((f) => f.size === firstSize);

    // 按路径排序，保证输出顺序确定（不依赖策略）
    files.sort((a, b) => a.path.localeCompare(b.path, 'zh'));

    const mappedFiles = files.map((f) => ({
      path: f.path,
      size: f.size,
      dir: f.dir,
      sizeFormatted: formatSize(f.size),
      source: f.source || 'drive',
      diskId: f.diskId || '',
      tag: f.tag || ''
    }));

    // 按保留策略计算默认保留的文件索引
    const strategy = KEEP_STRATEGIES.includes(keepStrategy) ? keepStrategy : 'pathFirst';
    const keepIndex = computeKeepIndex(mappedFiles, strategy);

    groups.push({
      fileName,
      files: mappedFiles,
      allSameSize,
      duplicate: allSameSize, // 大小一致才算真正的重复文件
      canAutoProcess: allSameSize, // 大小一致才能自动处理
      keepIndex // 默认保留的文件索引（用户可在 UI 中手动调整）
    });
  }

  // 按文件名排序
  groups.sort((a, b) => a.fileName.localeCompare(b.fileName, 'zh'));

  // 统计
  const duplicateGroups = groups.filter((g) => g.duplicate);
  const diffSizeGroups = groups.filter((g) => !g.duplicate);
  const duplicateFileCount = duplicateGroups.reduce(
    (sum, g) => sum + g.files.length - 1, // 每组保留1个，其余为重复
    0
  );

  return {
    groups,
    keepStrategy: KEEP_STRATEGIES.includes(keepStrategy) ? keepStrategy : 'pathFirst',
    stats: {
      totalFiles: allFiles.length,
      totalGroups: groups.length,
      duplicateGroups: duplicateGroups.length,
      duplicateFiles: duplicateFileCount,
      diffSizeGroups: diffSizeGroups.length
    }
  };
}

/**
 * 删除单个文件
 * @param {string} filePath
 * @returns {{ success: boolean, error?: string }}
 */
function deleteFile(filePath, expectedSize) {
  try {
    if (!fs.existsSync(filePath)) {
      return { success: false, error: '文件不存在' };
    }
    // 如果传入了期望大小，做 re-stat 校验防止竞态（文件被替换）
    if (typeof expectedSize === 'number' && expectedSize > 0) {
      try {
        const currentStat = fs.statSync(filePath);
        if (currentStat.size !== expectedSize) {
          return { success: false, error: `文件大小已变化（期望 ${expectedSize}，实际 ${currentStat.size}），可能被替换，已跳过删除` };
        }
      } catch (e) {
        return { success: false, error: '无法获取文件状态: ' + e.message };
      }
    }
    fs.unlinkSync(filePath);
    return { success: true };
  } catch (err) {
    return { success: false, error: err.message };
  }
}

/**
 * 批量删除文件（按保留策略标记，删除未保留的文件）
 * 调用方需自行排除要保留的文件，只传入要删除的路径
 *
 * @param {Array<Array<string|{path,size}>>} fileGroups - 每组要删除的文件项（路径字符串或含 size 的对象）
 * @param {function} [onProgress] - 进度回调
 * @returns {{ deleted, errors }}
 */
function deleteBatch(fileGroups, onProgress) {
  // 展平并归一化：支持纯路径字符串或 {path, size} 对象
  const allItems = fileGroups.flat().map((item) => {
    if (typeof item === 'string') return { path: item, size: null };
    return { path: item.path, size: item.size || null };
  });
  const total = allItems.length;
  let deleted = 0;
  const errors = [];
  let processed = 0;

  for (const item of allItems) {
    processed++;
    const result = deleteFile(item.path, item.size);
    if (result.success) {
      deleted++;
      if (onProgress) onProgress({ filePath: item.path, action: 'delete', processed, total });
    } else {
      errors.push({ path: item.path, error: result.error });
      if (onProgress) onProgress({ filePath: item.path, action: 'error', error: result.error, processed, total });
    }
  }

  return { deleted, errors, total };
}

/**
 * 格式化文件大小
 */
function formatSize(bytes) {
  if (bytes === 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB', 'PB'];
  const i = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  return (bytes / Math.pow(1024, i)).toFixed(i === 0 ? 0 : 2) + ' ' + units[i];
}

module.exports = {
  scanDuplicates,
  collectFiles,
  deleteFile,
  deleteBatch,
  computeKeepIndex,
  KEEP_STRATEGIES
};
