/**
 * 智能命名算法
 * 根据文件名数组，自动推导合并后文件名
 *
 * 算法步骤：
 *   Step 1: 提取所有文件名的公共前缀 (Longest Common Prefix)
 *   Step 2: 去除尾部数字 + 分隔符 (分隔符: -, _, ., 空格, ())
 *   Step 3: 边界情况处理 → 兜底使用 "merged"
 */

/**
 * 从文件名数组中提取公共前缀（不含扩展名）
 * @param {string[]} names - 文件名数组（不含扩展名）
 * @returns {string} 公共前缀
 */
function longestCommonPrefix(names) {
  if (names.length === 0) return '';
  if (names.length === 1) return names[0];

  let prefix = names[0];
  for (let i = 1; i < names.length; i++) {
    while (names[i].indexOf(prefix) !== 0) {
      prefix = prefix.substring(0, prefix.length - 1);
      if (prefix === '') return '';
    }
  }
  return prefix;
}

/**
 * 从公共前缀末尾去除连续的 [分隔符 + 数字]
 * 分隔符清单: -, _, ., 空格, ()
 *
 * 示例:
 *   "Fc2ppv4846750-" → "Fc2ppv4846750"
 *   "clip0"          → "clip"
 *   "视频_"           → "视频"
 *
 * @param {string} prefix - 公共前缀
 * @returns {string} 去除尾部数字和分隔符后的名称
 */
function stripTrailingNumbers(prefix) {
  let result = prefix;
  let removedSeparator = false;

  // Phase 1: 迭代去除 [分隔符 + 数字] 对 和 尾部分隔符
  // 分隔符: -, _, ., 空格, ()
  const pairRegex = /[-_.()\s]+\d+$/;
  const sepRegex = /[-_.()\s]+$/;

  let changed = true;
  while (changed) {
    changed = false;

    // 优先去除 [分隔符 + 数字] 对 (如 "-1", "_02", ".3")
    const pairMatch = result.match(pairRegex);
    if (pairMatch) {
      result = result.slice(0, pairMatch.index);
      removedSeparator = true;
      changed = true;
      continue;
    }

    // 然后去除尾部分隔符 (如 "Fc2ppv4846750-" 中的 "-")
    const sepMatch = result.match(sepRegex);
    if (sepMatch) {
      result = result.slice(0, sepMatch.index);
      removedSeparator = true;
      changed = true;
      continue;
    }
  }

  // Phase 2: 去除尾部独立数字 — 仅当 Phase 1 未去除过分隔符时
  // 这样 "Fc2ppv4846750-" → Phase 1 去掉 "-" → "Fc2ppv4846750" (停止，因为 removedSeparator=true)
  // 而 "clip0" → Phase 1 无操作 → Phase 2 去掉 "0" → "clip"
  if (!removedSeparator) {
    const numMatch = result.match(/\d+$/);
    if (numMatch) {
      result = result.slice(0, numMatch.index);
    }
  }

  return result;
}

/**
 * 主函数：根据文件名数组推导合并后文件名
 * @param {string[]} fileNames - 文件名数组（含扩展名或不含均可）
 * @returns {string} 推导出的名称（不含扩展名）
 */
function deriveMergedName(fileNames) {
  if (!fileNames || fileNames.length === 0) {
    return 'merged';
  }

  // 去除扩展名，只保留文件名部分
  const baseNames = fileNames.map((name) => {
    // 取最后一个点之前的部分作为文件名（处理 .tar.gz 等多扩展名）
    const lastDot = name.lastIndexOf('.');
    return lastDot > 0 ? name.substring(0, lastDot) : name;
  });

  // 情况 B: 只有一个文件
  if (baseNames.length === 1) {
    const stripped = stripTrailingNumbers(baseNames[0]);
    return stripped || 'merged';
  }

  // Step 1: 提取公共前缀
  const prefix = longestCommonPrefix(baseNames);

  // 情况 A: 无公共前缀
  if (!prefix) {
    return 'merged';
  }

  // Step 2: 去除尾部数字 + 分隔符
  const name = stripTrailingNumbers(prefix);

  // 情况 C/D: 去掉后为空 → 兜底
  if (!name) {
    return 'merged';
  }

  return name;
}

// 暴露到全局
if (typeof window !== 'undefined') {
window.VideoUtil = window.VideoUtil || {};
window.VideoUtil.deriveMergedName = deriveMergedName;
}
