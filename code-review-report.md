# 代码审查报告 — media-toolbox (videoUtil)

> 范围：`src/main/*`、`src/preload/*`、`src/renderer/*`（Electron 桌面应用）
> 结论：无初始化崩溃、无明显内存泄漏；存在 1 处高危数据丢失风险、若干真实逻辑缺陷与安全隐患。
> 状态统计：**已修复 9** / **不修复 9**（含误报 1） / 共 18 条。
> 修复均落在工作区未提交改动中（git diff 可见），涉及 main.js / ffmpeg.js / ipc.js / thunder-mover.js / file-cleaner.js / renderer.js。

## 处理状态总览

| # | 级别 | 问题 | 状态 |
|---|------|------|------|
| 1 | 高 | dfAutoDelete 误删同名异大小文件 | ✅ 已修复 |
| 2 | 高 | 重复判定无内容哈希校验 | ➖ 不修复（有意为之） |
| 3 | 中 | will-quit 无条件 app.exit | ✅ 已修复 |
| 4 | 中 | 跨盘移动源删除失败遗留孤儿副本 | ✅ 已修复 |
| 5 | 中 | 迅雷未完成后缀覆盖不全 | ✅ 已修复 |
| 6 | 中 | mergeVideos 临时名冲突+并发无锁 | ✅ 已修复 |
| 7 | 中 | duration=0 时进度显示名推断错误 | ➖ 不修复（影响极小） |
| 8 | 中 | 改输出名后增删不再自动重算 | ✅ 已修复 |
| 9 | 中 | getOutputPath 分隔符混用 | ✅ 已修复 |
| 10 | 中 | escapeHtml 拼 data-path 引号破坏属性 | ⚠️ 误报（已撤销） |
| 11 | 低 | isQuitting 死代码 | ✅ 已修复 |
| 12 | 低 | secondsToTimeStr/probeTotalDuration 无调用 | ➖ 不修复 |
| 13 | 低 | file-cleaner.js:378 死代码 | ➖ 不修复（防御性） |
| 14 | 低 | sandbox:false | ➖ 不修复（需配合 API） |
| 15 | 低 | cleanFileName 每次 new RegExp | ✅ 已修复 |
| 16 | 低 | store.js 同步 fs 阻塞主进程 | ➖ 不修复 |
| 17 | 低 | validatePath 允许 UNC | ➖ 不修复（NAS 需求） |
| 18 | 低 | 渲染进程改 state.config 内存副本 | ➖ 不修复 |

## 🔴 高 (High)

### 1. 重复查找「全部删除」会删除同名异大小（内容不同）文件 — ✅ 已修复
- 位置：`renderer.js` `dfAutoDelete`
- 问题：原逻辑遍历所有 `files.length > 1` 的组删除非保留项，包含 `duplicate:false` 的同名异大小组，可能误删内容/大小不同的文件。
- 现状：`if (group.duplicate && group.files.length > 1)` 只处理 `duplicate===true` 的组；同名异大小组不进入批量自动删除，必须手动确认。
- 核验：renderer.js:2009 `if (group.duplicate && group.files.length > 1)` ✓

### 2. 重复判定无内容哈希校验（仅 同名+同大小） — ➖ 不修复
- 位置：`duplicate-finder.js:152-176`
- 判断：个人视频管理场景下同名+同大小已足够可靠，哈希需全文件读取代价大；现有「同名异大小」分类兜底，风险可控。未来可对 allSameSize 组做前 1MB 抽检。

## 🟠 中 (Medium)

### 3. `will-quit` 无条件 `app.exit(0)` — ✅ 已修复
- 位置：`main.js:112-128`
- 现状：仅当存在活跃子进程（ffmpeg）时才 `preventDefault()` 并等待（最多 30s），否则让 Electron 自然退出，`before-quit` 保留为预留钩子。
- 核验：main.js:113-128 条件分支 ✓

### 4. 跨盘移动源删除失败遗留孤儿副本 — ✅ 已修复
- 位置：`thunder-mover.js:347-356` + `file-cleaner.js:567-574`
- 现状：两处 `moveCrossDisk` 均加 try-catch，源删除失败时抛出含「目标副本路径 + 源路径」的明确错误，提示用户手动清理。
- 核验：thunder-mover.js:353-356 / file-cleaner.js:572-574 ✓

### 5. 迅雷未完成文件识别后缀覆盖不全 — ✅ 已修复
- 位置：`thunder-mover.js`
- 现状：`INCOMPLETE_SUFFIXES = ['.bt.xltd', '.xltd', '.aria2', '.!ut']`，覆盖迅雷/aria2/uTorrent/BitComet。
- 核验：thunder-mover.js `INCOMPLETE_SUFFIXES` 定义 ✓

### 6. `mergeVideos` 并发无锁、临时文件名冲突 — ✅ 已修复
- 位置：`ffmpeg.js:200-202` + `ipc.js` `merge:start`
- 现状：临时 filelist 命名为 `videomerger_filelist_${Date.now()}_${Math.random()...}.txt`；IPC 层加 `mergeLock` 互斥锁，进行中返回「已有合并任务」。
- 核验：ffmpeg.js:202 随机后缀 / ipc.js `let mergeLock` + 锁判断 ✓

### 7. 探测失败 (duration=0) 时进度「当前文件」推断错误 — ➖ 不修复
- 判断：仅影响「正在合并：文件名」显示名不准确，进度百分比仍正确；修复需退化区间边界处理，改动大收益低。

### 8. 改过输出名后增删文件不再自动重算 — ✅ 已修复
- 位置：`renderer.js` `removeFile`
- 现状：列表变化后加 `if (!state.userEditedName) { updateMergedName(); }` 保护，逻辑更显式。
- 核验：renderer.js `removeFile` 内 `if (!state.userEditedName)` ✓

### 9. `getOutputPath` Windows 路径分隔符混用 — ✅ 已修复
- 位置：`renderer.js:445-453`
- 现状：去掉手工 `${dir}/${...}` 拼接，改为按盘符检测分隔符 + 清除目录尾部冗余分隔符后拼接单一分隔符。
- 核验：renderer.js:451-453 ✓

### 10. `escapeHtml` 用于 `data-path` 属性值引号破坏属性 — ⚠️ 误报（已撤销）
- 位置：`renderer.js` `escapeHtml` / `data-path`
- 核实结论：经查验 `escapeHtml` 已实现 `& < > " '` 全转义（`"→&quot;`、`&→&amp;` 等），`dataset.path` 取回时浏览器自动反转义可正确还原原路径。原报告「路径含引号会破坏属性」判断过粗，属误报，撤销。
- 注：Windows/Linux 路径本不允许 `"`，实际风险极低。

## 🟡 低 (Low)

11. `isQuitting` 死代码 — ✅ 已修复（`main.js` 已删除，grep 无残留）✓
12. `secondsToTimeStr`/`probeTotalDuration` 导出无调用 — ➖ 不修复（保留公共 API）
13. `file-cleaner.js:378 if (dir === rootDir) continue;` 死代码 — ➖ 不修复（防御性安全网）
14. `sandbox: false` — ➖ 不修复（preload 用 `webUtils.getPathForFile` 需 Node API，sandbox:true 会不可用）
15. `cleanFileName` 每次 new RegExp — ✅ 已修复（`file-cleaner.js` 模块加载预编译 `COMPILED_BUILTIN_RULES`）✓
16. `store.js` 同步 fs 阻塞主进程 — ➖ 不修复（配置仅数 KB，<1ms，同步更可靠避免状态竞态）
17. `validatePath` 允许 UNC — ➖ 不修复（需支持 NAS/网络存储）
18. 渲染进程改 `state.config` 内存副本 — ➖ 不修复（渲染进程为 IPC 序列化独立副本，主进程每次重读盘，无实质不一致）

## 已确认无问题项
- 121 个 `getElementById` 引用在 `index.html` 中全部存在 → 无初始化空引用崩溃。
- IPC 进度监听器均有对应解绑，无监听器泄漏。
- `validatePath` 拒绝相对路径与 `..` 段、拒绝 `file:/http:/ftp:` 协议，路径注入防护基本到位。
- 配置迁移链（`MIGRATIONS` + `mergeConfig` 兜底）设计完整，版本号机制一致。

## 修复核验记录（2026-08-16）
9 条已修复项全部在 git 工作区改动中核验通过（未提交）：
- 改动文件：package.json, version.json, src/main/{main,ffmpeg,ipc,thunder-mover,file-cleaner}.js, src/renderer/renderer.js
- 逐条核验：#1(2009) #3(112-128) #4(两处moveCrossDisk) #5(INCOMPLETE_SUFFIXES) #6(ffmpeg.js:202+ipc mergeLock) #8(removeFile) #9(451-453) #11(isQuitting已删) #15(COMPILED_BUILTIN_RULES) 均命中预期实现。
