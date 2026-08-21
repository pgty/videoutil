# AGENTS.md — VideoUtil / media-toolbox

> **用途**：给 AI Agent（CodeBuddy / WorkBuddy / 任何后续接手的人）看的「项目速查手册」。
> 把它和 `videoUtil_Design.md`、`README.md` 一起喂给 Agent，说「继续任务」即可恢复完整上下文。
> 本文以**当前实际代码为准**（v2.0.33）。注意：`README.md` 与 `videoUtil_Design.md` 描述的是早期 3-Tab 版本，部分内容已过时（见末尾「文档漂移」）。

---

## 0. 一句话定位

跨平台（Windows + macOS）桌面工具箱，Electron 31 + 原生 HTML/CSS/JS（**零前端框架**），内置多个媒体/文件处理工具，FFmpeg 随包自包含。除 `electron` 与 `electron-builder`(dev) 外**无任何运行时依赖**。

- 包名：`media-toolbox`
- 应用名：`VideoUtil`
- 版本：`version.json` 中的 `version`（`2.0.33`）；版本信息由 `app:getVersion` 读 `version.json`
- 仓库：`D:\workspace\videoUtil`

---

## 1. 技术栈与硬性约定

| 项 | 约定 |
|----|------|
| 框架 | Electron 31 |
| UI | 原生 HTML/CSS/JS，**禁止引入 React/Vue 等前端框架** |
| 依赖 | 仅 `electron` + `electron-builder`(dev)；**不要 `npm install` 任何新运行时依赖** |
| 安全边界 | `contextIsolation: true` + `nodeIntegration: false`；渲染进程不能直接 `require` |
| sandbox | `sandbox: false`（**必须保留**：preload 用到 `webUtils.getPathForFile` 这类 Node API，sandbox 开启会不可用） |
| CSP | `index.html` 设置 Content-Security-Policy，只允许本地资源 |
| 远程内容 | 不加载任何远程 URL；外部链接由 `setWindowOpenHandler` 拦截交系统浏览器 |
| 路径安全 | `validatePath()` 拒绝 `file:/http:/ftp:` 协议、拒绝非绝对路径、拒绝 `..` 段（但**允许 UNC** `\\server\share`，因需支持 NAS） |

**新增任何 IPC 通道的标准三步**（缺一不可）：
1. `src/main/ipc.js` 里 `ipcMain.handle('xxx:yyy', ...)`
2. `src/preload/preload.js` 里 `contextBridge.exposeInMainWorld('electronAPI', { ... })` 暴露对应方法
3. `src/renderer/renderer.js` 里通过 `window.electronAPI.xxx()` 调用

---

## 2. 当前功能（7 个页面 / Tab）

侧边栏 `data-feature` 决定页面，实际页面（`index.html` 中的 `feature-xxx`）：

| feature | 页面 | 主功能 | 核心 IPC 前缀 |
|---------|------|--------|---------------|
| `merge` | 视频合并 | 拖拽导入、智能命名、拖拽排序、FFmpeg concat 合并 | `merge:*`、`dialog:*` |
| `folderCreator` | 批量建目录 | 按序号区间批量建文件夹、可选复制 `.bat` | `folder:batchCreate` |
| `thunderMover` | 迅雷移动 | 扫描迅雷下载目录，跳过未完成文件，移动到目标目录 | `thunder:scan` / `thunder:move` |
| `fileCleaner` | 文件名清洗 / 文件提取 | 按规则改文件名；按策略从子目录提取大文件/TopN | `clean:*`、`extract:*` |
| `duplicateFinder` | 重复文件查找 | 按同名+同大小找重复，支持合并外部 `.fidx` 索引做跨盘去重 | `duplicate:*`、`index:*` |
| `settings` | 设置 | 各模块默认路径/选项、恢复默认 | `store:*` |
| `about` | 关于 | 版本、快捷键、引擎说明 | `app:getVersion` |

> **快捷键**：`Ctrl/Cmd + O` 选择文件，`Ctrl/Cmd + Enter` 开始合并（merge 页）。

---

## 3. 目录结构（当前真实状态）

```
videoUtil/
├── package.json            # 包名 media-toolbox，scripts: start/dev/build:win/build:mac/build:portable/build:installer
├── version.json            # { version, releaseDate } — 版本号唯一来源
├── electron-builder.yml    # 打包配置（见 §7）
├── scripts/
│   └── download-ffmpeg.ps1 # 下载 FFmpeg essentials 到 resources/ffmpeg-win/
├── build/
│   └── icon.ico            # 应用图标（入库，不忽略）
├── resources/              # 【gitignore】运行时 FFmpeg 二进制，需脚本下载
│   ├── ffmpeg-win/         #   ffmpeg.exe / ffprobe.exe
│   └── ffmpeg-mac/         #   macOS 版（自行放入）
├── config/                 # 【gitignore】运行时 config.json（dev 模式）
├── src/
│   ├── main/               # 主进程（Node.js）
│   │   ├── main.js              # 入口：创建窗口、生命周期、will-quit 优雅退出
│   │   ├── ipc.js               # 所有 IPC 通道 + validatePath/validatePaths
│   │   ├── ffmpeg.js            # FFmpeg 路径解析、mergeVideos、进度解析、getActiveProcess
│   │   ├── store.js             # 配置读写、DEFAULT_CONFIG、CONFIG_VERSION、MIGRATIONS、mergeConfig
│   │   ├── thunder-mover.js     # 迅雷扫描/移动、INCOMPLETE_SUFFIXES、moveCrossDisk 回滚
│   │   ├── file-cleaner.js      # 文件名清洗规则、清洗/提取执行、COMPILED_BUILTIN_RULES
│   │   ├── duplicate-finder.js  # scanDuplicates / deleteFile / deleteBatch / computeKeepIndex
│   │   ├── file-index.js        # .fidx 索引的保存/加载/比对/更新（extractExternalFiles 等）
│   │   └── disk-identifier.js   # 获取磁盘唯一 diskId（用于跨盘索引过滤）
│   ├── preload/
│   │   └── preload.js           # contextBridge 暴露 window.electronAPI 白名单
│   └── renderer/             # 渲染进程（浏览器）
│       ├── index.html         # 7 个 feature 页面结构 + CSP
│       ├── styles.css         # 浅色简洁风格
│       ├── renderer.js        # 主逻辑：串联所有功能、状态管理、自动删除确认弹窗
│       ├── drag-drop.js       # 拖拽导入
│       ├── sortable-list.js   # 拖拽排序
│       └── naming.js          # deriveMergedName 智能命名纯函数
├── dist/  dist-build/  node_modules/   # 【gitignore】产物与依赖
└── .workbuddy/             # 【gitignore】本地 AI 工作记忆，不入库
```

---

## 4. 进程职责与 IPC 清单

### 4.1 进程边界
- **Main**：窗口、FFmpeg 调用、文件系统操作、配置读写、系统对话框、所有危险操作用 `validatePath` 把关。
- **Preload**：仅 `contextBridge` 安全桥接，不直接含业务。
- **Renderer**：UI、拖拽交互、智能命名、进度展示；通过 `window.electronAPI.*` 调用主进程。
- 通知类通道（主→渲染）用 `webContents.send` + 渲染端 `onXxxProgress` 订阅并在卸载时 `removeListener`。

### 4.2 主要 IPC 通道（invoke/handle）
| 通道 | 作用 |
|------|------|
| `app:getVersion` | 读 version.json |
| `dialog:openFile` / `dialog:openDirectory` | 文件/目录选择 |
| `merge:start` | 启动合并（带 `mergeLock` 互斥，并发返回「已有任务」） |
| `folder:batchCreate` | 批量建目录 |
| `store:get` / `store:set` / `store:reset` | 配置读写/恢复默认 |
| `file:deleteOriginal` / `file:getInfo` | 删原文件、取文件信息 |
| `shell:openPath` | 文件管理器打开 |
| `dialog:showMessageBox` | 确认弹窗 |
| `thunder:scan` / `thunder:move` | 迅雷扫描/移动 |
| `clean:getRules` / `clean:preview` / `clean:execute` | 文件名清洗 |
| `extract:preview` / `extract:execute` | 文件提取 |
| `duplicate:scan` / `duplicate:delete` / `duplicate:deleteBatch` | 重复查找/删除 |
| `index:getDiskId` / `index:save` / `index:update` / `index:load` / `index:updateTag` / `index:list` / `index:delete` / `index:selectFiles` / `index:selectSavePath` / `index:compare` | 文件索引全套 |
| `fs:exists` | 路径存在性检查 |
| `merge:progress` / `folder:createProgress` / `thunder:progress` / `clean:progress` / `extract:progress` / `duplicate:progress` | 进度推送 |

---

## 5. 配置系统（store.js）

- **结构**：`DEFAULT_CONFIG` 含 `configVersion`、`output`、`merge`、`folderCreator`、`thunderMover`、`fileCleaner`、`duplicateFinder`、`ui`。
- **版本迁移**：修改 `DEFAULT_CONFIG` 结构时，**必须** `CONFIG_VERSION + 1` 并在 `MIGRATIONS` 注册迁移函数，再用 `mergeConfig(DEFAULT_CONFIG, userConfig)` 兜底合并（防止旧配置缺字段）。
- **持久化位置**（优先级/场景）：
  1. 打包 Portable：`process.env.PORTABLE_EXECUTABLE_DIR/config/config.json`
  2. 开发模式：项目根 `config/config.json`
  3. 兜底（exe 目录不可写）：`%APPDATA%/VideoUtil/config.json`
- **注意**：`store.js` 有意使用**同步 fs**——配置仅数 KB、<1ms，同步更可靠避免状态竞态。
- 每个模块 section 普遍带 `persistSettings: true` 等开关。

---

## 6. FFmpeg 合并逻辑（ffmpeg.js）

- **命令**：`ffmpeg -y -f concat -safe 0 -i filelist.txt -c copy -fflags +genpts -avoid_negative_ts make_zero output.mp4`（concat copy，**不重新编码**，要求源编码一致）。
- **filelist.txt**：写入 `os.tmpdir()`，文件名带 `Date.now()` + 随机后缀防冲突；**必须在 `finally` 中 `cleanupTempFile()` 删除**（两路径：close / error 都要调用）。
- **进度解析**：从 stderr 解析 `time=HH:MM:SS` 字段，结合 `ffprobe` 总时长算百分比。
- **合并互斥**：`ipc.js` 的 `mergeLock` 保证同时只有一个合并任务；`ffmpeg.getActiveProcess()` 供 `will-quit` 等待 ffmpeg 结束（最多 30s）再退出，避免损坏文件。
- **路径解析优先级**：
  1. 打包后 `process.resourcesPath/ffmpeg/ffmpeg(.exe)`
  2. 开发模式 `resources/ffmpeg-win/ffmpeg.exe`
  3. 系统 PATH 中的 ffmpeg（兜底）
- **macOS**：`resources/ffmpeg-mac/` 需自行放入并 `chmod +x`。

---

## 7. 打包（electron-builder.yml）

- `npm run build:win` → 同时产出 **portable**（`VideoUtil-Portable-${version}.exe`）与 **nsis** 安装包（`VideoUtil-Setup-${version}.exe`）。
- `npm run build:mac` → DMG（需在 macOS 上打包，无法 Windows 交叉）。
- `extraResources`：把 `resources/ffmpeg-win/` 复制为包内 `ffmpeg/`。
- `win.target: [portable, nsis]`；`nsis` 配置允许改安装目录、桌面/开始菜单快捷方式。
- **二进制不入库**：`node_modules/`、`dist/`、`dist-build/`、`*.exe`、`resources/`、`config/` 均 `.gitignore`；`build/icon.ico` 入库。

---

## 8. 重复查找 / 跨盘索引（高危区，务必谨慎）

- **判定规则**：同名 + 同大小即判 `duplicate:true`（**无内容哈希校验**，为设计取舍，个人视频管理场景下代价/收益可接受）。
- **跨盘索引**：`duplicate:scan` 可 `mergeWithIndex` 把外部 `.fidx` 索引文件（标记 `source:'index'`，可能来自其他磁盘）与本地文件合并去重。`scanDuplicates` 用 `computeKeepIndex` 决定保留项；`getDiskIdentifier` 取 `diskId` 以跳过「本盘索引」（本盘文件已在扫描中）。
- **⚠️ 数据丢失红线（来自 code-review-report-2.md）**：
  - 含 `drive`（本地）与 `index`（外部索引）**混合来源的组，一律排除出自动删除**，必须人工确认；自动删除只允许「组内全部 `source==='drive'` 且 `allSameSize`」的组。
  - 确认弹窗文案必须如实提示「本地唯一副本可能被删除」，不得给用户「索引已跳过所以安全」的虚假安全感（`dfAutoDelete` 已加 `duplicate && files.length>1` 保护，混合组显示 🔒 并过滤）。
  - 删除前 `deleteFile` 做 `expectedSize` re-stat（`deleteBatch` 用 `{path,size}` 传参），防止扫描到删除之间文件被同名替换导致误删新文件。

---

## 9. 迅雷移动（thunder-mover.js）

- **未完成标记**：`INCOMPLETE_SUFFIXES = ['.bt.xltd', '.xltd', '.aria2', '.!ut']`（覆盖迅雷/aria2/uTorrent/BitComet）。
- **递归检测**：文件夹内任意层级含未完成后缀则整组跳过。
- **跨盘移动**：自动切复制+删除；`moveCrossDisk` 失败时遍历 `copiedChildren` **回滚目标副本**并抛「已回滚」错误，避免「半拷贝半删除」孤儿态。
- **重名**：目标有同名自动追加 `(1)`/`(2)`。

---

## 10. 已知技术债 / 待办（来自两份 code-review-report）

- 重复判定无内容哈希（设计取舍，保留；未来可对 `allSameSize` 组做前 1MB 抽样）。
- `secondsToTimeStr` / `probeTotalDuration` 导出但无调用（保留公共 API）。
- `file-cleaner.js` 有防御性死代码（保留安全网）。
- 测试 / 打包测试仍为空白项（`videoUtil_Design.md` 清单 #18/#19 未完成）。

---

## 11. 给 Agent 的实操提示

- **启动开发**：`npm install`（国内设 `ELECTRON_MIRROR=https://npmmirror.com/mirrors/electron/`）→ `powershell -ExecutionPolicy Bypass -File scripts/download-ffmpeg.ps1` → `npm start`；调试 UI 用 `npm run dev`（自动开 DevTools）。
- **改配置结构**：记得 bump `CONFIG_VERSION` + 写迁移，否则旧用户配置会缺字段。
- **改 IPC**：三步法（ipc.js → preload.js → renderer.js）。
- **动到删除逻辑（重复查找 / 迅雷 / 文件清洗）**：严格遵守 §8 的数据丢失红线，改动后必须人工核查 `dfAutoDelete` / `computeKeepIndex` / `deleteBatch` 路径。
- **调试配置**：DevTools Console `await window.electronAPI.getConfig()`；智能命名 `VideoUtil.deriveMergedName([...])`（需暴露）或单测 `naming.js`。
- **提交前**：检查 `.gitignore` 不会误把 `resources/` 二进制、`config/`、`dist/` 入库；`build/icon.ico` 应保留。

---

## 12. 文档漂移警告（重要）

- `README.md` 与 `videoUtil_Design.md` 停留在**早期 3-Tab 版本（合并/设置/关于）**，与当前 7 页面代码不符：
  - 真实新增了 **folderCreator（批量建目录）、thunderMover（迅雷移动）、fileCleaner（清洗/提取）、duplicateFinder + 文件索引（跨盘去重）**。
  - 真实新增主进程模块：`file-cleaner.js`、`duplicate-finder.js`、`file-index.js`、`disk-identifier.js`。
  - 配置 section 已扩展（见 §5）。
  - 打包产物同时含 portable + nsis（README 只提 portable）。
- 若要更新文档，优先核对 `src/`，不要照抄上述两份旧文档。
