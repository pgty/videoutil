# 代码审查报告（第二次）— media-toolbox (videoUtil)

> 范围：初始审查后的改动（9 项修复 + 新增「文件索引」功能）。
> 日期：2026-08-16
> 结论：9 项上次修复经复核查仍在位、无回归；**新增索引功能引入 1 个高危数据丢失路径**，另发现若干中/低危问题。

## ✅ 处理结果核验（2026-08-16 晚，用户逐条处理 + 我代码核验）

| # | 级别 | 问题 | 用户判定 | 代码核验 | 结论 |
|---|------|------|----------|----------|------|
| 1 | 高 | 跨盘索引混合组自动删除误删本地文件 | 属实，已修复 | `duplicate-finder.js:29-48` `computeKeepIndex` 混合组仅从本地文件选保留项；`dfDeleteGroup` 对 `source==='index'` 显示 🔒 且过滤（1852-1853） | ✅ 真实修复 |
| 2 | 高 | 无内容哈希校验 | 设计权衡，不改 | 无改动，认可取舍 | ➖ 不改，认可 |
| 3 | 中 | 确认弹窗文案误导 | 属实，已修复 | `renderer.js:2106` 文案含「⚠️ 含索引来源文件的混合组将跳过自动删除，需手动确认」 | ✅ 真实修复 |
| 4 | 中 | mergeVideos 临时 filelist 不清理 | 部分属实，已修复 | `ffmpeg.js:225` `cleanupTempFile()` 在 close(298) 与 error(313) 两路径统一调用 | ✅ 真实修复 |
| 5 | 中 | moveCrossDisk 目录跨盘删除失败无回滚 | 不属实，已修复 | `thunder-mover.js:373-385` 失败遍历 `copiedChildren` 清理目标副本并抛「已回滚」错误 | ✅ 回滚代码已存在/补全 |
| 6 | 低 | deleteBatch 删除前未 re-stat | 属实，已修复 | `duplicate-finder.js:289-294` 支持 `{path,size}`；`deleteFile:264-268` expectedSize re-stat；渲染端 `dfDeleteGroup`(1853)/`dfAutoDelete`(2085) 均传 `{path,size}` | ✅ 真实修复 |
| 7 | 低 | getOutputPath 空目录返回前导分隔符 | 不属实，已修复 | `renderer.js:469` `if (!dir) return ''` **本来就已存在**，非本次新增 | ⚠️ 误报（撤回） |
| 8 | 低 | loadIndexFile JSON.parse 无原型污染防护 | 不属实，已修复 | `file-index.js:152-158` reviver 过滤 `__proto__/constructor/prototype` **本来就已存在**，非本次新增 | ⚠️ 误报（撤回） |

> 说明：#7、#8 属本报告误报——两处防护在我写第二次报告时即已存在于代码中，并非本次新增修复。与第一次报告的 #10（escapeHtml）同理，属我读码遗漏，予以撤回。其余 6 条修复均经实际代码核验确认落地。

## 🔴 高 (High) — 数据丢失

### 1. 跨盘索引并入去重后，「自动删除」会删本地唯一副本
- 位置：`renderer.js` `dfAutoDelete`(2052) → `duplicate-finder.js` `scanDuplicates`(129-203) ← `file-index.js` `extractExternalFiles`(345)
- 链路：`scanDuplicates` 把外部 `.fidx` 索引文件（标记 `source:'index'`，路径在**其他磁盘**）与本地文件按文件名合并；同名 + 同大小即判 `duplicate:true`、`canAutoProcess:true`，进入批量自动删除。
- 问题：`dfAutoDelete` 仅跳过 `source==='index'` 不删，但 `keepIndex` 由路径/大小策略计算（`computeKeepIndex`），**可能保留索引项、删除本地项**。例如索引盘符路径排序先于本地盘（C: 索引 vs D: 本地）或策略取最小/最大/中等时，本地文件成为被删项。索引条目**未经内容校验**，且可能来自已不存在的磁盘。
- 后果：本地唯一文件被当作「重复」删除，**不可逆数据丢失**。确认弹窗写「索引来源文件将自动跳过」给用户**虚假安全感**——跳过的只是索引引用，被删的是本地真实文件。
- 修复建议：含 `drive` 与 `index` 混合来源的组，**一律排除出自动删除**，必须人工确认；或自动删除仅允许「组内全部为 `source==='drive'` 且 `allSameSize`」的组。

### 2. 重复判定仍无内容哈希校验（原 #2，因索引功能升级为高危）
- 位置：`duplicate-finder.js:176,199`
- 同名 + 同大小 ≠ 内容相同。引入跨盘索引后，误删概率与后果显著上升（见 #1）。至少对混合来源组做内容哈希（或前 1MB 抽样）二次校验后再判可删。

## 🟠 中 (Medium) — 缺陷 / 健壮性

### 3. `dfAutoDelete` 确认弹窗未提示「本地文件可能被删除」
- 位置：`renderer.js:2091-2095`
- 弹窗只说「索引来源文件自动跳过」，未说明本地文件可能因索引存在而被删。属 #1 的 UX 误导，需同步修正文案与默认安全策略。

### 4. `mergeVideos` 临时 filelist 永不清理
- 位置：`ffmpeg.js:202-204`
- 写入 `os.tmpdir()` 的 `videomerger_filelist_*.txt` 在合并结束后**无 `finally` unlink**，每次合并泄漏一个文件。建议 Promise 的 `finally` 中 `fs.unlinkSync(fileListPath)`（忽略不存在错误）。

### 5. `moveCrossDisk` 目录跨盘：子文件源删除失败会遗留半拷贝半删除态
- 位置：`thunder-mover.js:361-372`、`file-cleaner.js:578-585`
- 仅单文件 `unlinkSync` 有 try/catch；目录递归中途任意子文件源删除失败会 `throw`，此时目标目录已部分复制、源目录已部分删除，状态不一致且无回滚。建议目录场景也记录已复制列表，失败时清理目标副本。

## 🟡 低 (Low) — 代码质量 / 防御

### 6. `deleteBatch` 按扫描时路径盲删，删除前未 re-stat
- 位置：`duplicate-finder.js:254-274`
- 删除用扫描阶段缓存的路径，`deleteFile` 不复核文件大小/是否被替换。扫描到删除之间的竞态（文件被同名替换）会静默删掉新文件。建议在 `deleteFile` 内比对 `stat.size` 与传入期望大小（可选）。

### 7. `getOutputPath` 空目录时返回带前导分隔符路径
- 位置：`renderer.js:462-470`
- `dir` 为空时 `cleanDir=''`，返回 `/name.mp4` 或 `\name.mp4`。当前靠「输出目录为空则禁用合并按钮」兜底，不够健壮；建议 `dir` 为空直接返回空/报错。

### 8. `loadIndexFile` 对不可信 `.fidx` 直接 `JSON.parse`
- 位置：`file-index.js:146-152`
- 索引虽为本地生成，但 `JSON.parse` 外部文件无原型污染防护（`__proto__` 等键）。低风险，可加 `Object.create(null)` 或递归净化。

## 已确认无回归
9 项上次修复仍在位：dfAutoDelete 仅 `duplicate`、will-quit 优雅退出、moveCrossDisk 抛错、INCOMPLETE_SUFFIXES、mergeLock+随机临时名、removeFile 保护、getOutputPath 分隔符、isQuitting 删除、COMPILED_BUILTIN_RULES。
