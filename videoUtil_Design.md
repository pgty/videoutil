# videoUtil — 设计文档 & 任务上下文

> **用途**：本文档记录媒体工具箱（VideoUtil）的完整设计方案与讨论结论。  
> 将此文档交给 AI 并说"继续任务"，即可恢复全部上下文继续开发。  
> 本文档已对齐**当前实际代码（v2.0.33，7 个功能页面 + 文件索引）**。`README.md` 与本文档为权威设计来源；早期版本仅描述 3 个 Tab，已作废。

---

## 0. 项目状态

| 项目 | 状态 |
|------|------|
| 需求讨论 | ✅ 已完成 |
| 架构设计 | ✅ 已完成 |
| UI 设计 | ✅ 已完成（7 页面） |
| 核心编码 | ✅ 已完成 |
| 代码审查 | ✅ 已完成（两轮，见 `code-review-report.md` / `code-review-report-2.md`） |
| 功能测试 | ⬜ 待开始 |
| 打包测试 | ⬜ 待开始（win/mac） |

**下一步**：进行功能测试与打包。使用 `npm start` 启动应用，`npm run build:win` 打包 Windows 版本。

---

## 1. 项目概述

### 1.1 目标

开发一个跨平台（Windows + macOS）的媒体处理桌面工具箱，包含多个独立工具：视频合并、批量建目录、迅雷下载移动、文件名清洗 / 文件提取、重复文件查找（含跨盘索引去重）。

### 1.2 背景

此前有一个 Python 版本的视频合并脚本（`VideoMerger.py`），使用 ffmpeg concat copy 模式合并视频。本次开发为**全新独立项目**，与 Python 版无任何关系，仅参考其合并逻辑。后续迭代逐步加入了文件清洗、提取、迅雷移动、重复查找、跨盘索引等模块。

### 1.3 核心需求 / 功能清单

1. **视频合并**：拖拽导入、智能命名、指定输出路径、路径记忆、默认路径、拖拽排序、自包含、跨平台、合并后可选删除原文件、所有设置持久化。
2. **批量建目录**：按序号区间批量创建文件夹，可选复制 `.bat` 脚本。
3. **迅雷下载移动**：扫描迅雷目录，跳过未完成文件，移动到目标目录，重名处理，跨盘回滚。
4. **文件名清洗**：内置正则规则 + 自定义字面规则，递归扫描，先预览后执行。
5. **文件提取**：递归扫描一级子文件夹，按 TopN 最大文件 / 大小阈值提取到根目录，可删除剩余、删空文件夹。
6. **重复文件查找**：同名 + 同大小判定重复，多种保留策略。
7. **跨盘索引去重**：为每块盘生成 `.fidx` 索引，扫描当前盘时合并其他盘索引做跨盘去重；并支持当前扫描与历史索引的差异比对。
8. **配置持久化 + 恢复默认**：所有设置保存到配置文件，下次打开恢复。

---

## 2. 技术选型

| 模块 | 选型 | 说明 |
|------|------|------|
| 框架 | Electron 31 | 跨平台桌面应用 |
| UI | 原生 HTML/CSS/JS | 零前端框架依赖，体积小 |
| 拖拽排序 | 原生 HTML5 Drag & Drop API | 无第三方库 |
| 文件拖入 | Electron `webUtils.getPathForFile` | 获取真实文件路径（`sandbox:false` 必需） |
| 配置持久化 | 原生 fs + JSON | 不引入 electron-store，含版本迁移机制 |
| FFmpeg | 随应用打包 (extraResources) | Windows 用 ffmpeg.exe，macOS 用 ffmpeg |
| 打包 | electron-builder | 支持 win(portable+nsis) / mac(dmg) 双平台 |
| 依赖数 | 仅 electron + electron-builder(dev) | 最小依赖 |

### UI 风格

- **浅色简洁**风格
- 功能区域用**左侧导航 + 单页切换**隔离（非 Tab 堆积）

### 安全约束

| 项 | 策略 |
|----|------|
| nodeIntegration | `false` |
| contextIsolation | `true` |
| sandbox | `false`（必须保留，preload 需 Node API） |
| preload 脚本 | 通过 contextBridge 暴露白名单 API |
| 远程内容 | 不加载任何远程 URL；外部链接 `setWindowOpenHandler` 拦截交系统浏览器 |
| CSP | 设置 Content-Security-Policy |
| 路径安全 | `validatePath()` 拒绝协议前缀 / 非绝对路径 / `..` 段；**允许 UNC**（NAS 需求） |

---

## 3. 智能命名算法（视频合并）

### 3.1 算法步骤

```
Step 1: 提取所有文件名的公共前缀 (Longest Common Prefix)

  Fc2ppv4846750-1.mp4  ─┐
  Fc2ppv4846750-2.mp4   ├─► 公共前缀 = "Fc2ppv4846750-"
  Fc2ppv4846750-3.mp4  ─┘

Step 2: 去除尾部 [分隔符 + 数字]
  分隔符清单: -, _, ., 空格, ()

  "Fc2ppv4846750-"  →  去掉 "-"      →  "Fc2ppv4846750"
  "clip01.mp4"      →  公共前缀"clip0" → 去 "0" → "clip"

Step 3: 边界情况
  情况 A: 无公共前缀 → "merged"
  情况 B: 只有一个文件 → 用原名（去掉编号）
  情况 C/D: 去掉后为空 → "merged"
```

### 3.2 实现位置

- 文件：`src/renderer/naming.js`
- 纯函数 `deriveMergedName(fileNames)`，接收文件名数组，返回推导出的名称。

---

## 4. 架构设计

```
┌─────────────────────────────────────────────────────┐
│                    Electron App                      │
│                                                       │
│  ┌─────────────────────┐  ┌────────────────────────┐│
│  │    Main Process      │  │   Renderer Process     ││
│  │    (Node.js 环境)    │  │    (浏览器环境 / UI)    ││
│  │                      │  │                        ││
│  │  ┌────────────────┐  │  │  ┌──────────────────┐  ││
│  │  │ FFmpeg 服务     │  │  │  │  视频合并 UI      │  ││
│  │  │ 清洗/提取       │◄─┼──┼──│  批量建目录       │  ││
│  │  │ 迅雷移动        │  │  │  │  迅雷移动 UI      │  ││
│  │  │ 重复查找/索引   │──┼──┼─►│  清洗/提取 UI     │  ││
│  │  └────────────────┘  │  │  │  重复查找/索引 UI  │  ││
│  │  ┌────────────────┐  │  │  │  设置 / 关于       │  ││
│  │  │ 配置持久化      │  │  │  └──────────────────┘  ││
│  │  │ 磁盘标识        │  │  │                        ││
│  │  └────────────────┘  │  │                        ││
│  │  ┌────────────────┐  │  │                        ││
│  │  │ 系统对话框      │  │  │                        ││
│  │  └────────────────┘  │  │                        ││
│  └─────────────────────┘  └────────────────────────┘│
│            │                                          │
│            │  Preload (安全 IPC 桥接)                 │
│            │  contextBridge: invoke / handle          │
│            │                                          │
├────────────┼──────────────────────────────────────────┤
│            ▼                                          │
│  ┌─────────────────────────────────────────────────┐ │
│  │          Bundled FFmpeg (extraResources)         │ │
│  │   Windows:  resources/ffmpeg-win/ffmpeg.exe      │ │
│  │   macOS:    resources/ffmpeg-mac/ffmpeg          │ │
│  └─────────────────────────────────────────────────┘ │
└─────────────────────────────────────────────────────┘
```

### 进程职责

| 进程 | 职责 |
|------|------|
| Main Process | 窗口管理、ffmpeg 调用、文件系统操作、配置读写、系统对话框、磁盘标识、所有危险操作经 validatePath 把关 |
| Preload | contextBridge 安全暴露 API，不暴露 nodeIntegration |
| Renderer | UI 渲染、拖拽交互、拖拽排序、智能命名、进度展示、状态管理 |

### IPC 通道设计（invoke/handle 为主，进度用 webContents.send）

| 通道名 | 方向 | 用途 |
|--------|------|------|
| `app:getVersion` | ← | 读 version.json |
| `dialog:openFile` / `dialog:openDirectory` | Renderer→Main | 文件/目录选择 |
| `merge:start` / `merge:progress` | 双向 | 启动合并 / 进度推送 |
| `folder:batchCreate` / `folder:createProgress` | 双向 | 批量建目录 / 进度 |
| `store:get` / `store:set` / `store:reset` | Renderer→Main | 配置读写/恢复默认 |
| `file:deleteOriginal` / `file:getInfo` | Renderer→Main | 删原文件 / 取文件信息 |
| `shell:openPath` | Renderer→Main | 文件管理器打开 |
| `dialog:showMessageBox` | Renderer→Main | 确认弹窗 |
| `thunder:scan` / `thunder:move` / `thunder:progress` | 双向 | 迅雷扫描/移动/进度 |
| `clean:getRules` / `clean:preview` / `clean:execute` / `clean:progress` | 双向 | 文件名清洗 |
| `extract:preview` / `extract:execute` / `extract:progress` | 双向 | 文件提取 |
| `duplicate:scan` / `duplicate:delete` / `duplicate:deleteBatch` / `duplicate:progress` | 双向 | 重复查找/删除 |
| `index:getDiskId` / `index:save` / `index:update` / `index:load` / `index:updateTag` / `index:list` / `index:delete` / `index:selectFiles` / `index:selectSavePath` / `index:compare` | Renderer→Main | 文件索引全套 |
| `fs:exists` | Renderer→Main | 路径存在性 |

---

## 5. UI 设计（当前 7 个 feature 页面）

侧边栏按钮 `data-feature`：

```
[ 🎬 视频合并 ]   data-feature="merge"
[ 📁 批量建目录 ] data-feature="folderCreator"
[ ⚡ 迅雷移动 ]   data-feature="thunderMover"
[ 🧹 文件名清洗 ] data-feature="fileCleaner"
[ 🔍 重复查找 ]   data-feature="duplicateFinder"
[ ⚙️ 设置 ]       data-feature="settings"
[ ℹ️ 关于 ]       data-feature="about"
```

每个 feature 对应 `index.html` 中一个 `feature-xxx` 区块（默认 `feature-merge` 可见，其余隐藏）。

### 5.1 视频合并页

- 拖拽区（支持拖拽导入）；点击选择文件（`Ctrl/Cmd+O`）
- 待合并文件列表：支持拖拽排序（☰）、显示大小/时长、可删除
- 输出设置：合并后文件名（智能命名自动填，可改）、保存到目录（记住上次路径）
- 开始合并（`Ctrl/Cmd+Enter`）、清空列表
- 进度条 + 当前文件状态

### 5.2 批量建目录页

- 基础目录选择、起始/结束/步长、是否复制 `.bat` 脚本
- 执行后展示创建数量 / 失败 / 已复制 bat 数；实时进度

### 5.3 迅雷移动页

- 迅雷目录 + 目标目录选择（记忆）
- 「扫描预览」展示待移动/跳过列表（含跳过原因）
- 「执行移动」+ 实时进度日志与汇总

### 5.4 文件名清洗 / 文件提取页

- **清洗**：选择目录、可选自定义规则（字面文本，逐个移除），预览改名后执行
- **提取**：选择根目录、策略（TopN / 大小阈值）、重命名策略（括号/后缀）、是否删除剩余、是否删空文件夹，预览后执行

### 5.5 重复查找页

- 扫描目录（可多选）、忽略目录（默认 `bin`）、保留策略（pathFirst/largest/smallest/medium）
- 文件索引区：选择/加载 `.fidx` 索引文件、是否合并索引去重、创建/更新当前盘索引、与索引比对差异
- 结果分组展示（重复组 / 同名异大小组），手动选择保留项，批量自动删除（受数据丢失防护约束）

### 5.6 设置页

- 输出路径（默认输出目录、记住上次、合并后自动打开）
- 合并选项（自动删原文件、默认排序、输出格式、支持格式）
- 各模块上次的目录/参数（由 `persistSettings` 控制是否记忆）
- 「恢复默认设置」

### 5.7 关于页

- 版本（读 `version.json`）、引擎 Electron + FFmpeg、平台、快捷键

---

## 6. 配置持久化设计

### 6.1 配置文件结构（DEFAULT_CONFIG）

```json
{
  "configVersion": 2,
  "output":     { "lastPath":"", "defaultPath":"", "rememberLastPath":true, "autoOpenOutputDir":false, "format":"mp4", "persistSettings":true },
  "merge":      { "autoDeleteOriginal":false, "defaultSortBy":"name", "supportedFormats":[".mp4",".avi",".mov",".mkv"] },
  "folderCreator": { "lastBaseDir":"", "lastStart":"", "lastEnd":"", "lastStep":"1", "copyBat":true, "persistSettings":true },
  "thunderMover":  { "lastSourceDir":"", "lastTargetDir":"", "persistSettings":true },
  "fileCleaner":   { "lastCleanDir":"", "lastExtractDir":"", "customRules":[], "extractStrategy":"topN", "extractTopN":1, "extractSizeThreshold":100, "deleteEmptyFolders":true, "deleteRemaining":false, "renameStrategy":"parenthesis", "persistSettings":true },
  "duplicateFinder": { "lastScanDirs":[], "ignoreDirs":["bin"], "keepStrategy":"pathFirst", "lastIndexFiles":[], "mergeWithIndex":true, "maintainIndex":false, "lastTag":"", "persistSettings":true },
  "ui":         { "lastFeature":"merge", "windowSize":{ "width":900, "height":700 } }
}
```

### 6.2 版本迁移

`store.js` 维护 `CONFIG_VERSION` 与 `MIGRATIONS` 注册表。**修改 `DEFAULT_CONFIG` 结构时，必须 `CONFIG_VERSION + 1` 并写迁移函数**；启动用 `mergeConfig(DEFAULT_CONFIG, userConfig)` 兜底合并（防旧配置缺字段）。

### 6.3 配置文件位置

- Portable：`process.env.PORTABLE_EXECUTABLE_DIR/config/config.json`
- 开发模式：项目根 `config/config.json`
- 兜底（exe 目录不可写）：`%APPDATA%/VideoUtil/config.json`

> 设计原则：配置跟着程序走，不污染系统目录，卸载即干净。

### 6.4 恢复默认

用 `DEFAULT_CONFIG` 深拷贝覆盖 `config.json`，同时更新 UI。

---

## 7. FFmpeg 合并逻辑（ffmpeg.js）

### 7.1 合并命令

```bash
ffmpeg -y -f concat -safe 0 -i filelist.txt -c copy -fflags +genpts -avoid_negative_ts make_zero output.mp4
```

### 7.2 filelist.txt 格式

```
file '/path/to/video1.mp4'
file '/path/to/video2.mp4'
```

注意：路径中的单引号需转义，Windows 路径中的反斜杠需处理。临时文件名带 `Date.now()` + 随机后缀防冲突；**必须在 `finally` 中 `cleanupTempFile()` 删除**（close / error 两路径都要）。

### 7.3 FFmpeg 路径解析优先级

1. 打包后的 extraResources：`process.resourcesPath/ffmpeg/ffmpeg(.exe)`
2. 开发模式：`resources/ffmpeg-win/ffmpeg.exe`
3. 系统 PATH 中的 ffmpeg（兜底）

### 7.4 进度解析

从 ffmpeg 的 stderr 解析 `time=HH:MM:SS` 字段，结合 `ffprobe` 总时长计算百分比。

### 7.5 合并互斥与优雅退出

- `ipc.js` 的 `mergeLock` 保证同时只有一个合并任务；进行中再调返回「已有合并任务」。
- `main.js` 的 `will-quit`：若 ffmpeg 正在运行，阻止立即退出，等待其结束（最多 30s）再 `app.exit(0)`，避免产生损坏文件；无活跃子进程则让 Electron 自然退出。

---

## 8. 文件名清洗 / 文件提取（file-cleaner.js）

### 8.1 清洗规则

- `BUILTIN_RULES`：一组正则（从早期 RenameFile.py 迁移），移除下载站广告前缀/后缀（域名类、清晰度标记类等）。
- `COMPILED_BUILTIN_RULES`：模块加载时**预编译**正则（避免每次调用 new RegExp）。
- `cleanFileName`：先对内置规则逐个 `test`，命中第一个即替换并停止；再应用用户自定义字面文本规则（转义后全局移除）；最后 `trim()`。
- 递归 `collectAllFiles` 扫描；`executeClean` 处理重名（加 `(1)`）、跳过空名。

### 8.2 文件提取

- `collectSubfolders`：收集每个一级子文件夹内所有层级文件，各自独立处理。
- 策略：
  - `topN`：按大小降序取前 N 个
  - `sizeThreshold`：取 ≥ 阈值（MB）的文件
- `resolveTargetName` / `usedTargetNames`：跨文件夹同名冲突检测，按 `renameStrategy`（`parenthesis` 括号 ` (1)` / `suffix` 后缀 `_1`）生成唯一名。
- `deleteRemaining`：标记非提取文件待删除；`deleteEmptyFolders`：递归删除空目录。
- 跨盘移动：捕获 `EXDEV`，调 `moveCrossDisk`（复制+删除）；目录中途失败回滚已复制目标副本。

---

## 9. 重复文件查找与跨盘索引（duplicate-finder.js / file-index.js / disk-identifier.js）

### 9.1 判定规则

- 按文件名分组；**同名 + 同大小** → `duplicate:true`（真正的重复）；同名异大小 → 单独列出，可手动处理。
- 无内容哈希校验（设计取舍：个人视频管理场景下同名+同大小已足够可靠，哈希全文件读取代价大；未来可对 `allSameSize` 组做前 1MB 抽样）。

### 9.2 保留策略（computeKeepIndex）

`pathFirst`（默认，按路径排序取第一）/ `largest` / `smallest` / `medium`（大小中位数）。

### 9.3 跨盘索引去重

- `file-index.js`：`.fidx` 为 JSON，结构含 `version`、`diskId`、`tag`、`scanInfo`、`files`。提供创建/加载/比对(`compareFiles`：added/removed/changed)/更新/删除。
- `disk-identifier.js`：通过 `wmic`(SerialNumber + PNPDeviceID) + `vol`(卷序列号) + PowerShell(盘符→物理盘) 组合为 `diskId = SHA256(...)` 的前 16 位，**独立于盘符变化**标识磁盘。
- 扫描去重时 `duplicate:scan` 可 `mergeWithIndex` 把外部 `.fidx`（标记 `source:'index'`）合并进扫描结果；用 `getDiskIdentifier` 取当前盘 `diskId`，**跳过与当前盘相同的索引**（本盘文件已在扫描中）。

### 9.4 ⚠️ 数据丢失防护红线（来自 code-review-report-2.md，改动前必读）

- `computeKeepIndex`：混合来源组（同时含 `drive` 和 `index`）**只在本地文件中选保留项**，绝不保留索引项而删本地文件。
- 自动删除（`dfAutoDelete`）仅处理 `duplicate && files.length>1` 的组；含 `drive`/`index` 混合来源组在 UI 显示 🔒 并过滤出自动删除，**必须人工确认**。
- `deleteFile` 做 `expectedSize` re-stat（`deleteBatch` 传 `{path,size}`），防止扫描到删除之间文件被替换导致误删新文件。
- 确认弹窗文案如实提示「含索引来源文件的混合组将跳过自动删除，需手动确认」，不制造虚假安全感。

---

## 10. 迅雷下载移动（thunder-mover.js）

### 10.1 未完成后缀识别

`INCOMPLETE_SUFFIXES = ['.bt.xltd', '.xltd', '.aria2', '.!ut']`（覆盖迅雷/aria2/uTorrent/BitComet）。

### 10.2 处理规则

- 独立文件：无未完成后缀 → 移动；有 → 跳过
- 文件夹：递归扫描任意层级含未完成后缀 → 整组跳过；否则整组移动
- 重名：目标有同名自动追加 `(1)`/`(2)`
- 跨盘：自动切复制+删除；源删除失败抛明确错误提示手动清理；目录中途失败回滚已复制目标副本

---

## 11. 项目目录结构（当前）

```
videoUtil/
├── package.json                  # 包名 media-toolbox，scripts: start/dev/build:win/build:mac/build:portable/build:installer
├── version.json                  # { version, releaseDate }
├── electron-builder.yml          # 打包配置（win: portable+nsis / mac: dmg）
├── scripts/download-ffmpeg.ps1   # 下载 FFmpeg essentials
├── build/icon.ico                # 应用图标（入库）
├── src/
│   ├── main/
│   │   ├── main.js               # 主进程入口，创建窗口、生命周期
│   │   ├── ipc.js                # IPC 通道注册 + validatePath
│   │   ├── ffmpeg.js             # ffmpeg 路径解析 + 合并 + 进度 + 活跃进程
│   │   ├── store.js              # 配置读写、DEFAULT_CONFIG、版本迁移
│   │   ├── thunder-mover.js      # 迅雷扫描/移动
│   │   ├── file-cleaner.js       # 清洗 + 提取
│   │   ├── duplicate-finder.js   # 重复查找、保留策略、删除
│   │   ├── file-index.js         # .fidx 索引
│   │   └── disk-identifier.js    # 磁盘唯一标识
│   ├── preload/preload.js        # contextBridge API
│   └── renderer/
│       ├── index.html            # 7 个 feature 页面 + CSP
│       ├── styles.css            # 浅色简洁
│       ├── renderer.js           # 渲染主逻辑
│       ├── drag-drop.js          # 拖拽导入
│       ├── sortable-list.js      # 拖拽排序
│       └── naming.js             # 智能命名
├── resources/                    # 运行时 FFmpeg（脚本下载，gitignore）
├── config/                       # 运行时配置（dev，gitignore）
├── dist/ dist-build/ node_modules/  # 产物与依赖（gitignore）
└── .workbuddy/                   # 本地 AI 工作记忆（gitignore）
```

---

## 12. 关键流程

### 12.1 视频合并流程

```
用户点击"开始合并"
  → Renderer invoke('merge:start') → Main
    → 校验：文件非空、输出路径有效、mergeLock 未占用
    → 生成 filelist.txt（随机名防冲突）
    → 若 rememberLastPath 保存输出目录
    → 调 ffmpeg concat 合并
        → 解析 stderr 进度 → 'merge:progress' → 进度条
    → 'merge:complete'（成功）→ 可选打开输出目录 / 删原文件（确认弹窗）
  → finally: mergeLock 释放 + cleanupTempFile
```

### 12.2 重复查找 + 跨盘索引流程

```
用户选扫描目录 + 加载 .fidx 索引（可选）
  → Renderer invoke('duplicate:scan', { dirs, ignoreDirs, keepStrategy, indexFiles, mergeWithIndex })
    → 校验目录存在（防止硬盘拔掉后用缓存/索引返回假结果）
    → 取当前盘 diskId，过滤与本盘相同的索引
    → extractExternalFiles 合并外部文件（source:'index'）
    → scanDuplicates：按名分组、判 allSameSize、computeKeepIndex
  → 返回 groups + stats
  → UI 展示；批量自动删除仅允许纯本地 allSameSize 组（混合组 🔒 需手动）
```

### 12.3 配置加载流程

```
App 启动 → Main 读 config.json
  → 不存在：写 DEFAULT_CONFIG
  → 存在：mergeConfig(DEFAULT_CONFIG, migratedConfig) 兜底
Renderer 启动 invoke('store:get') → 填充各页 + 恢复 lastFeature + 窗口大小
```

---

## 13. electron-builder 打包配置要点

```yaml
# electron-builder.yml
appId: com.videoutil.app
productName: VideoUtil
icon: build/icon.ico
directories:
  output: dist
files:
  - src/**
  - package.json
  - version.json
extraResources:
  - from: resources/ffmpeg-win/
    to: ffmpeg/
    filter: ["**/*"]
win:
  target: [portable, nsis]          # 同时出便携版与安装版
portable:
  artifactName: VideoUtil-Portable-${version}.exe
nsis:
  artifactName: VideoUtil-Setup-${version}.exe
  oneClick: false
  allowToChangeInstallationDirectory: true
  createDesktopShortcut: true
mac:
  category: public.app-category.video
  target: dmg
```

### 注意事项

- macOS 的 ffmpeg 需要有执行权限 (`chmod +x`)
- macOS 打包后可能需要签名才能运行
- Windows NSIS 可配置是否创建桌面/开始菜单快捷方式
- FFmpeg 二进制较大（~80MB），会显著增加包体积
- 二进制不入库：`node_modules/`、`dist/`、`dist-build/`、`*.exe`、`resources/`、`config/` 均 gitignore；`build/icon.ico` 入库

---

## 14. 实现检查清单

- [x] 初始化项目：package.json、目录结构
- [x] 主进程 main.js：创建窗口、加载页面、生命周期
- [x] Preload preload.js：contextBridge API
- [x] 配置持久化 store.js：读写 + 版本迁移
- [x] IPC 通道 ipc.js：注册所有 invoke/handle + validatePath
- [x] FFmpeg 服务 ffmpeg.js：路径解析、合并、进度、互斥、cleanup
- [x] UI 页面 index.html：7 个 feature
- [x] 样式 styles.css
- [x] 拖拽导入 drag-drop.js
- [x] 拖拽排序 sortable-list.js
- [x] 智能命名 naming.js
- [x] 渲染主逻辑 renderer.js
- [x] 批量建目录 folder:batchCreate
- [x] 迅雷移动 thunder-mover.js（含跨盘回滚）
- [x] 文件名清洗 + 文件提取 file-cleaner.js
- [x] 重复查找 duplicate-finder.js（保留策略）
- [x] 跨盘索引 file-index.js + disk-identifier.js
- [x] electron-builder 打包配置（win portable+nsis / mac dmg）
- [x] 两轮代码审查（9 项修复 + 索引功能审查）
- [ ] 功能测试
- [ ] Windows 打包测试
- [ ] macOS 打包测试

---

## 15. 讨论记录摘要

| 轮次 | 用户要求 | 结论 |
|------|----------|------|
| 早期 | 用 Electron 实现视频合并，支持拖拽/智能命名/路径记忆/拖拽排序/自包含 | 确认需求，设计初步架构（3 Tab 版本） |
| 中期 | 扩展为媒体工具箱：批量建目录、迅雷移动、文件名清洗/提取 | 新增主进程模块，UI 扩展为多页面 |
| 近期 | 重复文件查找 + 跨盘索引去重 | 新增 duplicate-finder/file-index/disk-identifier |
| 审查 | 两轮代码审查，修复高危数据丢失路径等 | 见 code-review-report.md / -2.md |
| 文档对齐 | README 与 Design 文档已漂移，需以 src/ 为准重写为 7 页面版本 | 本文档与 README 已对齐 v2.0.33 |

---

## 16. 待确认 / 后续可能讨论

- macOS ffmpeg 二进制文件获取方式（需下载静态编译版）
- 应用图标（macOS `icon.icns`）
- 是否需要多语言支持 / 暗色模式
- 重复判定是否引入内容哈希（前 1MB 抽样）二次校验
- 功能测试与 win/mac 打包测试
- `disk-identifier.js` 在 Windows 11 上 wmic 已弃用，未来或迁移到 `Get-CimInstance`
