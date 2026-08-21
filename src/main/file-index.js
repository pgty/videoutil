/**
 * 文件索引模块
 *
 * 功能：
 *   1. 创建索引文件（.fidx 格式，JSON 结构）
 *   2. 加载索引文件（从 config 目录或自定义目录）
 *   3. 比对当前扫描结果与已加载索引，检测差异（最终一致性策略）
 *   4. 更新/删除索引文件
 *
 * 索引文件格式（.fidx）：
 * {
 *   "version": 1,             // 格式版本号
 *   "diskId": "ABC123...",    // 硬盘唯一标识（来自 disk-identifier.js）
 *   "tag": "我的移动硬盘",     // 用户自定义标签
 *   "createdAt": "2025-01-01T00:00:00.000Z",  // 创建时间
 *   "updatedAt": "2025-01-01T00:00:00.000Z",  // 最后更新时间
 *   "scanInfo": {
 *     "scanDirs": ["E:\\fav"],  // 扫描目录
 *     "ignoreDirs": ["bin"],    // 忽略目录
 *     "fileCount": 1234         // 文件数量
 *   },
 *   "files": [
 *     {
 *       "name": "movie.mp4",
 *       "path": "E:\\fav\\folder\\movie.mp4",
 *       "size": 12345678,
 *       "dir": "E:\\fav\\folder"
 *     }
 *   ]
 * }
 */

const fs = require('fs');
const path = require('path');
const { getConfigPath } = require('./store');

const INDEX_EXTENSION = '.fidx';
const INDEX_VERSION = 1;

/**
 * 获取 config 目录路径
 * @returns {string}
 */
function getConfigDir() {
  return path.dirname(getConfigPath());
}

/**
 * 生成默认索引文件名
 * 如果没有提供 tag，使用 diskId 的前 8 位 + 时间戳
 * @param {string} diskId - 磁盘 ID
 * @param {string} [tag] - 用户自定义标签
 * @returns {string} 文件名（不含路径，含 .fidx 扩展名）
 */
function generateIndexFileName(diskId, tag) {
  if (tag && tag.trim()) {
    // 清理 tag 中的非法文件名字符
    const safeTag = tag.trim()
      .replace(/[<>:"/\\|?*\x00-\x1f]/g, '_')
      .replace(/\s+/g, '_')
      .substring(0, 50);
    return safeTag + INDEX_EXTENSION;
  }
  // 默认名：disk_前8位_日期
  const dateStr = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const shortId = (diskId || 'unknown').substring(0, 8);
  return `disk_${shortId}_${dateStr}${INDEX_EXTENSION}`;
}

/**
 * 创建索引数据对象
 * @param {object} params
 * @param {string} params.diskId - 硬盘唯一标识
 * @param {string} [params.tag] - 用户标签
 * @param {string[]} params.scanDirs - 扫描目录
 * @param {string[]} params.ignoreDirs - 忽略目录
 * @param {Array<{name,path,size,dir}>} params.files - 文件列表
 * @returns {object} 索引数据对象
 */
function createIndexData(params) {
  const { diskId, tag, scanDirs, ignoreDirs, files } = params;
  const now = new Date().toISOString();

  return {
    version: INDEX_VERSION,
    diskId: diskId || 'unknown',
    tag: (tag || '').trim(),
    createdAt: now,
    updatedAt: now,
    scanInfo: {
      scanDirs: scanDirs || [],
      ignoreDirs: ignoreDirs || [],
      fileCount: (files || []).length
    },
    files: (files || []).map((f) => ({
      name: f.name,
      path: f.path,
      size: f.size,
      dir: f.dir
    }))
  };
}

/**
 * 保存索引文件
 * @param {object} indexData - 索引数据
 * @param {string} [filePath] - 完整文件路径；不传则保存到 config 目录
 * @param {string} [fileName] - 文件名（与 filePath 二选一）
 * @returns {{ success: boolean, filePath?: string, error?: string }}
 */
function saveIndexFile(indexData, filePath, fileName) {
  let targetPath;

  if (filePath) {
    targetPath = filePath;
  } else {
    const dir = getConfigDir();
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    const name = fileName || generateIndexFileName(indexData.diskId, indexData.tag);
    targetPath = path.join(dir, name);
  }

  // 确保扩展名正确
  if (!targetPath.toLowerCase().endsWith(INDEX_EXTENSION)) {
    targetPath += INDEX_EXTENSION;
  }

  // 更新 updatedAt
  indexData.updatedAt = new Date().toISOString();

  try {
    fs.writeFileSync(targetPath, JSON.stringify(indexData, null, 2), 'utf-8');
    return { success: true, filePath: targetPath };
  } catch (err) {
    return { success: false, error: err.message };
  }
}

/**
 * 加载单个索引文件
 * @param {string} filePath - 索引文件路径
 * @returns {{ success: boolean, data?: object, error?: string }}
 */
function loadIndexFile(filePath) {
  try {
    if (!fs.existsSync(filePath)) {
      return { success: false, error: '索引文件不存在' };
    }
    const raw = fs.readFileSync(filePath, 'utf-8');
    // 安全解析：使用 reviver 过滤 __proto__ 等危险键，防止原型污染
    const data = JSON.parse(raw, (key, value) => {
      if (key === '__proto__' || key === 'constructor' || key === 'prototype') {
        return undefined;
      }
      return value;
    });

    // 基本校验
    if (!data.version || !data.diskId || !Array.isArray(data.files)) {
      return { success: false, error: '索引文件格式不正确' };
    }

    // 附加文件路径信息
    data._filePath = filePath;
    data._fileName = path.basename(filePath);

    return { success: true, data };
  } catch (err) {
    return { success: false, error: err.message };
  }
}

/**
 * 列出 config 目录下的所有 .fidx 索引文件
 * @param {string} [dir] - 自定义目录，不传则用 config 目录
 * @returns {Array<{ fileName: string, filePath: string }>}
 */
function listIndexFiles(dir) {
  const targetDir = dir || getConfigDir();
  if (!fs.existsSync(targetDir)) {
    return [];
  }

  try {
    const entries = fs.readdirSync(targetDir, { withFileTypes: true });
    return entries
      .filter((e) => e.isFile() && e.name.toLowerCase().endsWith(INDEX_EXTENSION))
      .map((e) => ({
        fileName: e.name,
        filePath: path.join(targetDir, e.name)
      }));
  } catch (err) {
    return [];
  }
}

/**
 * 删除索引文件
 * @param {string} filePath - 索引文件路径
 * @returns {{ success: boolean, error?: string }}
 */
function deleteIndexFile(filePath) {
  try {
    if (fs.existsSync(filePath)) {
      fs.unlinkSync(filePath);
    }
    return { success: true };
  } catch (err) {
    return { success: false, error: err.message };
  }
}

/**
 * 更新索引文件（保留 tag，更新文件列表和扫描信息）
 * @param {string} filePath - 索引文件路径
 * @param {Array<{name,path,size,dir}>} files - 新的文件列表
 * @param {string[]} scanDirs - 扫描目录
 * @param {string[]} ignoreDirs - 忽略目录
 * @returns {{ success: boolean, error?: string }}
 */
function updateIndexFile(filePath, files, scanDirs, ignoreDirs) {
  const result = loadIndexFile(filePath);
  if (!result.success) {
    return result;
  }

  const data = result.data;
  data.files = (files || []).map((f) => ({
    name: f.name,
    path: f.path,
    size: f.size,
    dir: f.dir
  }));
  data.scanInfo = {
    scanDirs: scanDirs || [],
    ignoreDirs: ignoreDirs || [],
    fileCount: (files || []).length
  };
  data.updatedAt = new Date().toISOString();

  return saveIndexFile(data, filePath);
}

/**
 * 更新索引文件的标签（仅修改 tag 字段）
 * @param {string} filePath - 索引文件路径
 * @param {string} newTag - 新标签
 * @returns {{ success: boolean, error?: string }}
 */
function updateIndexTag(filePath, newTag) {
  const result = loadIndexFile(filePath);
  if (!result.success) {
    return result;
  }

  const data = result.data;
  data.tag = (newTag || '').trim();
  data.updatedAt = new Date().toISOString();

  return saveIndexFile(data, filePath);
}

/**
 * 规范化文件路径用于比对（统一分隔符、去掉盘符大小写差异）
 * @param {string} p - 文件路径
 * @returns {string}
 */
function normalizePath(p) {
  if (!p) return '';
  return p.replace(/\\/g, '/').replace(/^\/+/, '').toLowerCase();
}

/**
 * 比对当前扫描结果与索引文件，计算差异
 *
 * 比对维度：
 *   - 新增文件：在当前扫描中但不在索引中
 *   - 缺失文件：在索引中但不在当前扫描中
 *   - 大小变化：同名同路径但大小不同
 *
 * @param {Array<{name,path,size,dir}>} currentFiles - 当前扫描的文件列表
 * @param {object} indexData - 索引数据
 * @returns {{
 *   added: Array<object>,     // 新增的文件
 *   removed: Array<object>,   // 缺失的文件
 *   changed: Array<object>,   // 大小变化的文件
 *   isConsistent: boolean     // 是否一致（无差异）
 * }}
 */
function compareFiles(currentFiles, indexData) {
  const indexFiles = (indexData && indexData.files) || [];

  // 构建索引文件的 Map: normalizedPath → file
  const indexMap = new Map();
  for (const f of indexFiles) {
    const key = normalizePath(f.path);
    indexMap.set(key, f);
  }

  // 构建当前文件的 Map
  const currentMap = new Map();
  for (const f of currentFiles) {
    const key = normalizePath(f.path);
    currentMap.set(key, f);
  }

  const added = [];       // 在当前扫描中但不在索引中
  const removed = [];     // 在索引中但不在当前扫描中
  const changed = [];     // 同路径但大小不同

  // 检查新增和变化
  for (const f of currentFiles) {
    const key = normalizePath(f.path);
    const indexFile = indexMap.get(key);
    if (!indexFile) {
      added.push(f);
    } else if (indexFile.size !== f.size) {
      changed.push({
        current: f,
        indexed: indexFile
      });
    }
  }

  // 检查缺失
  for (const f of indexFiles) {
    const key = normalizePath(f.path);
    if (!currentMap.has(key)) {
      removed.push(f);
    }
  }

  return {
    added,
    removed,
    changed,
    isConsistent: added.length === 0 && removed.length === 0 && changed.length === 0
  };
}

/**
 * 从已加载的索引文件中提取外部文件列表
 * 用于在扫描去重时合并外部磁盘的文件
 *
 * @param {Array<object>} indexDataList - 已加载的索引数据数组
 * @returns {Array<{name,path,size,dir,source,diskId,tag}>}
 *   每个文件附加 source='index', diskId, tag 信息
 */
function extractExternalFiles(indexDataList) {
  if (!indexDataList || !Array.isArray(indexDataList)) return [];

  const externalFiles = [];
  for (const indexData of indexDataList) {
    if (!indexData || !indexData.files) continue;
    for (const f of indexData.files) {
      externalFiles.push({
        name: f.name,
        path: f.path,
        size: f.size,
        dir: f.dir || '',
        source: 'index',
        diskId: indexData.diskId,
        tag: indexData.tag || ''
      });
    }
  }
  return externalFiles;
}

module.exports = {
  INDEX_EXTENSION,
  INDEX_VERSION,
  getConfigDir,
  generateIndexFileName,
  createIndexData,
  saveIndexFile,
  loadIndexFile,
  listIndexFiles,
  deleteIndexFile,
  updateIndexFile,
  updateIndexTag,
  compareFiles,
  extractExternalFiles,
  normalizePath
};
