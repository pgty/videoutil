# 🧰 VideoUtil — 媒体工具箱

一个跨平台（Windows + macOS）的媒体处理桌面应用。内置视频合并、批量建目录、迅雷下载移动、文件名清洗 / 文件提取、重复文件查找（含跨盘索引去重）等多种工具，打包后无需安装任何依赖。

> 应用名 `VideoUtil`，npm 包名 `media-toolbox`（历史原因未改）。

## 🚦 克隆后必做（首次拉取后，打包 / 运行前必须完成）

> 仓库**不包含**任何二进制：`node_modules/`、`dist/`、`dist-build/`、`config/`、`*.exe`、`resources/` 均已忽略（保持仓库轻量）。克隆下来后需先补齐以下两项，否则无法运行或打包：

1. **安装依赖**
   ```bash
   npm install
   ```
   （Electron 二进制下载慢见下方「环境要求」的镜像设置）

2. **下载 FFmpeg**（打包必需）
   ```bash
   powershell -ExecutionPolicy Bypass -File scripts/download-ffmpeg.ps1
   ```
   脚本自动从 [gyan.dev](https://www.gyan.dev/ffmpeg/builds/) 下载 essentials 构建，并把 `ffmpeg.exe` / `ffprobe.exe` 放入 `resources/ffmpeg-win/`。
   > **不下载会怎样**：开发模式 `npm start` 会退化为使用系统 PATH 里的 ffmpeg（没有就合并失败）；打包（`build:win` / `build:portable` / `build:installer`）会因 `extraResources` 复制 ffmpeg 失败而直接报错。

3. **应用图标**：`build/icon.ico` 已随仓库提供，无需额外操作。

完成以上三步后即可 `npm start` 开发，或运行打包脚本。

## ✨ 功能特性

应用左侧为功能导航，共 7 个页面：

- **🎬 视频合并**
  - 拖拽导入：将视频文件直接拖到界面上，支持多文件同时拖入
  - 智能命名：自动从文件名提取公共前缀，推导出合并后的文件名（可手动修改）
  - 拖拽排序：列表项可任意拖动调整合并顺序
  - 路径记忆：记住上次的输出路径，下次打开自动填入
  - 进度显示：实时显示合并进度和当前处理的文件
  - 合并后操作：可选自动打开输出目录、自动删除原始文件（含确认弹窗）
  - 底层用 FFmpeg `concat copy` 模式，不重新编码，速度快

- **📁 批量建目录**
  - 在指定基础目录下按序号区间（start/end/step）批量创建文件夹
  - 可选将基础目录下的 `run_dir.bat` / `run_rename_dir.bat` 复制到每个新建文件夹

- **⚡ 迅雷下载移动**
  - 自动识别迅雷下载目录中已完成的文件/文件夹，移动到指定目录
  - 跳过未完成任务（识别 `.bt.xltd` / `.xltd` / `.aria2` / `.!ut` 等未完成后缀）
  - 文件夹递归检测，任意层级含未完成后缀则整组跳过
  - 重名自动追加 `(1)`/`(2)`；跨盘自动切换复制+删除并支持失败回滚

- **🧹 文件名清洗 / 文件提取**（同一页面两个工具）
  - **文件名清洗**：内置一组正则规则，移除下载站的广告前缀/后缀；支持用户自定义字面文本规则；递归扫描目录，先预览后执行
  - **文件提取**：递归扫描一级子文件夹，按策略（TopN 最大文件 / 超过大小阈值）把文件提取到根目录；可选删除剩余文件、删除空文件夹；重名冲突按策略（括号 ` (1)` / 后缀 `_1`）处理

- **🔍 重复文件查找**
  - 按文件名 + 文件大小查找重复（同名 + 同大小才判为重复，同名异大小单独列出需手动处理）
  - 多种保留策略：路径优先 / 容量最大 / 容量最小 / 容量适中
  - 支持**跨盘索引去重**：为每块移动硬盘生成 `.fidx` 索引文件，扫描当前盘时合并其他盘的索引做跨盘去重
  - 文件索引：创建 / 加载 / 更新 / 删除索引，用 `diskId`（硬件级唯一标识）区分不同磁盘，并可比对当前扫描与历史索引的差异

- **⚙️ 设置**
  - 各模块默认路径、输出选项、保留策略、文件过滤等
  - 所有设置保存到配置文件，`persistSettings` 控制是否记忆；提供「恢复默认设置」

- **ℹ️ 关于**
  - 版本（读 `version.json`）、引擎、平台、快捷键说明

- **自包含** — FFmpeg 随应用打包，用户下载即用，无需安装 Node.js / Python / ffmpeg

## 🛠 技术栈

| 模块 | 技术 |
|------|------|
| 框架 | Electron 31 |
| UI | 原生 HTML / CSS / JS（零前端框架、零运行时依赖） |
| 拖拽排序 | 原生 HTML5 Drag & Drop API |
| 视频合并 | FFmpeg（concat copy 模式） |
| 配置持久化 | 原生 fs + JSON（含版本迁移机制） |
| 打包 | electron-builder |

> 除 `electron` 和 `electron-builder`（devDep）外不引入任何 npm 依赖。

## 📦 项目结构

```
videoUtil/
├── package.json                  # 包名 media-toolbox + npm 脚本
├── version.json                  # { version, releaseDate } — 版本号唯一来源
├── electron-builder.yml          # electron-builder 打包配置
├── scripts/
│   └── download-ffmpeg.ps1       # 下载 FFmpeg essentials 到 resources/ffmpeg-win/
├── build/
│   └── icon.ico                  # 应用图标（入库）
├── src/
│   ├── main/                     # 主进程（Node.js 环境）
│   │   ├── main.js               #   入口：创建窗口、生命周期、will-quit 优雅退出
│   │   ├── ipc.js                #   注册所有 IPC 通道 + 路径安全校验（validatePath）
│   │   ├── ffmpeg.js             #   FFmpeg：路径解析、合并执行、进度解析、活跃进程
│   │   ├── store.js              #   配置读写持久化、DEFAULT_CONFIG、版本迁移
│   │   ├── thunder-mover.js      #   迅雷下载文件扫描/移动逻辑
│   │   ├── file-cleaner.js       #   文件名清洗 + 文件提取逻辑
│   │   ├── duplicate-finder.js   #   重复文件查找、保留策略、删除
│   │   ├── file-index.js         #   .fidx 索引：保存/加载/比对/更新
│   │   └── disk-identifier.js    #   获取磁盘硬件级唯一标识 diskId
│   ├── preload/
│   │   └── preload.js            # contextBridge 安全桥接 API（window.electronAPI）
│   └── renderer/                 # 渲染进程（浏览器环境）
│       ├── index.html            #   页面结构（7 个 feature 页面）+ CSP
│       ├── styles.css            #   浅色简洁风格样式
│       ├── renderer.js           #   主逻辑（串联所有功能、状态管理）
│       ├── drag-drop.js          #   拖拽导入
│       ├── sortable-list.js      #   拖拽排序
│       └── naming.js             #   智能命名算法（纯函数）
├── resources/
│   ├── ffmpeg-win/               # Windows 版 FFmpeg（脚本下载，不入库）
│   │   ├── ffmpeg.exe
│   │   └── ffprobe.exe
│   └── ffmpeg-mac/               # macOS 版 FFmpeg（需自行放入）
├── config/                       # 运行时配置（dev 模式，不入库）
├── dist/ dist-build/ node_modules/   # 产物与依赖（不入库）
└── .workbuddy/                   # 本地 AI 工作记忆（不入库）
```

## 🚀 快速开始

### 环境要求

- **Node.js** >= 18（推荐 LTS 版本）
- **npm** >= 9
- 操作系统：Windows 10/11 或 macOS

### 1. 克隆 / 下载项目

```bash
git clone <repo-url>
cd videoUtil
```

### 2. 安装依赖

```bash
npm install
```

> **国内网络加速**：如果 Electron 下载缓慢，设置镜像源：
> ```bash
> # PowerShell
> $env:ELECTRON_MIRROR = "https://npmmirror.com/mirrors/electron/"
> npm install
> ```
> ```bash
> # CMD / Bash
> set ELECTRON_MIRROR=https://npmmirror.com/mirrors/electron/
> npm install
> ```

> **Electron 二进制未下载？** 某些环境下 npm 的安全策略会阻止 Electron 的 postinstall 脚本。手动触发下载：
> ```bash
> # PowerShell
> $env:ELECTRON_MIRROR = "https://npmmirror.com/mirrors/electron/"
> node node_modules/electron/install.js
> ```

### 3. 准备 FFmpeg（开发模式）

> **⚠️ 注意：仓库不包含任何 FFmpeg / 可执行二进制文件。** `*.exe` 与 `resources/` 已被 `.gitignore` 忽略，目的是保持仓库轻量、clone 快速。运行时所需的 `ffmpeg.exe` / `ffprobe.exe` 需要按下方说明自行下载放入。

将 FFmpeg 可执行文件放入 `resources/` 目录：

```
resources/
├── ffmpeg-win/
│   ├── ffmpeg.exe       ← Windows 版
│   └── ffprobe.exe      ← Windows 版
└── ffmpeg-mac/
    ├── ffmpeg            ← macOS 版（需 chmod +x）
    └── ffprobe           ← macOS 版
```

**获取方式（精确下载地址，可直接被脚本 / AI Agent 取用）：**

- **Windows（essentials 构建，推荐，本项目即采用此版本）**
  - 发布页：[https://www.gyan.dev/ffmpeg/builds/](https://www.gyan.dev/ffmpeg/builds/)
  - 直链（最新 essentials 版 zip）：`https://www.gyan.dev/ffmpeg/builds/ffmpeg-release-essentials.zip`
  - 解压后取出 `bin/ffmpeg.exe` 与 `bin/ffprobe.exe` 放入 `resources/ffmpeg-win/`
  - 官方备用入口：[https://ffmpeg.org/download.html#build-windows](https://ffmpeg.org/download.html#build-windows)
- **macOS**：`brew install ffmpeg`，或从 [官方静态构建](https://ffmpeg.org/download.html#build-mac) 下载后拷贝 `ffmpeg` / `ffprobe` 到 `resources/ffmpeg-mac/`（记得 `chmod +x`）

> 如果 `resources/` 目录下没有 FFmpeg，应用会尝试使用系统 PATH 中的 ffmpeg 作为兜底。

### 4. 启动应用

```bash
npm start
```

启动后会出现应用窗口，左侧导航可切换功能页：**视频合并**、**批量建目录**、**迅雷移动**、**文件名清洗**、**重复查找**、**设置**、**关于**。

## 🔧 开发与调试

### 开发模式（带 DevTools）

```bash
npm run dev
```

与 `npm start` 的区别是会自动打开 Chrome DevTools，方便调试 UI 和渲染进程逻辑。

### 调试技巧

#### 渲染进程（UI）

- 开发模式下 DevTools 自动打开（`detach` 模式，独立窗口）
- 在 DevTools 的 Console 中可以直接查看 `window.electronAPI` 暴露的接口
- 也可以手动在 Console 输入调试命令：

```js
// 查看当前配置
await window.electronAPI.getConfig()

// 查看版本信息
await window.electronAPI.getVersion()
```

#### 主进程（Node.js）

- 主进程的 `console.log` 输出到启动终端
- 在 `src/main/` 下的任何文件中添加 `console.log` 即可
- 如需断点调试主进程，用 VS Code 启动：

```json
// .vscode/launch.json
{
  "type": "node",
  "request": "launch",
  "name": "Debug Main Process",
  "runtimeExecutable": "${workspaceFolder}/node_modules/.bin/electron",
  "runtimeArgs": ["--dev", "."],
  "cwd": "${workspaceFolder}"
}
```

#### 常见调试场景

| 场景 | 方法 |
|------|------|
| 拖拽文件无反应 | 检查 DevTools Console 是否有错误，确认 `webUtils.getPathForFile` 正常工作 |
| FFmpeg 合并失败 | 查看终端输出的 stderr，确认 ffmpeg 路径正确 |
| 配置没有保存 | 在 Console 中 `await window.electronAPI.getConfig()` 检查 |
| 智能命名结果不对 | 在 renderer 侧测试 `naming.js` 的 `deriveMergedName(['文件1.mp4', '文件2.mp4'])` |
| 批量建目录失败 | 检查基础目录是否存在、序号参数是否合法 |
| 重复查找误删风险 | 见「数据丢失防护」一节，混合来源组禁止自动删除 |

### 代码结构说明

#### 进程职责

| 进程 | 文件 | 职责 |
|------|------|------|
| **主进程** | `main/main.js` | 创建窗口、生命周期管理、窗口大小记忆、`will-quit` 优雅退出（等 ffmpeg 结束） |
| **主进程** | `main/ipc.js` | 注册所有 IPC 通道（对话框、合并、配置、文件操作、迅雷、清洗、提取、去重、索引）；路径安全校验 |
| **主进程** | `main/ffmpeg.js` | FFmpeg 路径解析、concat 合并执行、进度解析、活跃子进程管理 |
| **主进程** | `main/thunder-mover.js` | 迅雷下载文件扫描、未完成后缀识别、文件/文件夹移动、跨盘回滚 |
| **主进程** | `main/file-cleaner.js` | 文件名清洗规则与执行、文件提取（TopN/大小阈值）、空文件夹清理 |
| **主进程** | `main/duplicate-finder.js` | 重复扫描、保留策略、删除（含 re-stat 防护） |
| **主进程** | `main/file-index.js` | `.fidx` 索引的创建/加载/比对/更新 |
| **主进程** | `main/disk-identifier.js` | 通过 wmic/vol/PowerShell 获取磁盘硬件级唯一标识 |
| **主进程** | `main/store.js` | 配置文件读写、默认值合并、版本迁移、恢复默认 |
| **Preload** | `preload/preload.js` | 通过 contextBridge 安全暴露白名单 API |
| **渲染进程** | `renderer/renderer.js` | 主逻辑：串联拖拽、命名、合并、设置及各工具 |
| **渲染进程** | `renderer/naming.js` | 智能命名算法（纯函数） |
| **渲染进程** | `renderer/drag-drop.js` | 拖拽导入逻辑 |
| **渲染进程** | `renderer/sortable-list.js` | 拖拽排序逻辑 |

#### IPC 通信架构

渲染进程通过 `window.electronAPI.xxx()` 调用主进程功能，底层走 `ipcRenderer.invoke` → `ipcMain.handle`：

```
Renderer                     Preload                        Main
  |                            |                              |
  | window.electronAPI         | contextBridge                | ipcMain.handle
  |   .startMerge(payload)     |   .invoke('merge:start')     |   → ffmpeg mergeVideos
  |   .onMergeProgress(cb)     |   .on('merge:progress')      |   ← webContents.send
  |   .getConfig()             |   .invoke('store:get')       |   → loadConfig
  |   .setConfig(section,data) |   .invoke('store:set')       |   → updateConfigSection
  |   .duplicateScan(payload)  |   .invoke('duplicate:scan')  |   → scanDuplicates
  |   .saveIndex(payload)      |   .invoke('index:save')      |   → file-index saveIndexFile
  |   ...                      |   ...                        |   ...
```

主要通道：`app:getVersion`、`dialog:*`、`merge:start`(+`merge:progress`)、`folder:batchCreate`(+`folder:createProgress`)、`store:get/set/reset`、`file:deleteOriginal`、`file:getInfo`、`shell:openPath`、`dialog:showMessageBox`、`thunder:scan/move`(+`thunder:progress`)、`clean:getRules/preview/execute`(+`clean:progress`)、`extract:preview/execute`(+`extract:progress`)、`duplicate:scan/delete/deleteBatch`(+`duplicate:progress`)、`index:*`(全套：`getDiskId/save/load/update/updateTag/list/delete/selectFiles/selectSavePath/compare`)、`fs:exists`。

### 智能命名算法

`naming.js` 中的 `deriveMergedName(fileNames)` 是纯函数：

1. 提取所有文件名的**最长公共前缀**
2. 从公共前缀末尾往前，去掉连续的「分隔符 + 数字」（分隔符：`-` `_` `.` 空格 `()`）
3. 边界情况：无公共前缀 → 用 `"merged"`；只有一个文件 → 用原名（去编号）；去掉后为空 → `"merged"`

```
输入: ["Fc2ppv4846750-1.mp4", "Fc2ppv4846750-2.mp4", "Fc2ppv4846750-3.mp4"]
  → 公共前缀: "Fc2ppv4846750-"  → 去尾部分隔符: "Fc2ppv4846750"

输入: ["abc.mp4", "xyz.mp4"]
  → 无公共前缀 → "merged"
```

## 📤 打包

### Windows 打包

```bash
npm run build:win
```

产物在 `dist/` 目录下，同时生成：
- **Portable 免安装版**：`VideoUtil-Portable-${version}.exe`（双击即用，配置跟随 exe）
- **NSIS 安装版**：`VideoUtil-Setup-${version}.exe`（可改安装目录、创建桌面/开始菜单快捷方式）

打包时 `resources/ffmpeg-win/` 下的 FFmpeg 会自动作为 extraResources 打入安装包。

> **Portable 版特点**：无需安装，双击即运行，配置跟随 exe 存储（通过 `PORTABLE_EXECUTABLE_DIR` 环境变量定位真实目录），删除 exe + config 文件夹即彻底清理。

### macOS 打包

```bash
npm run build:mac
```

产物在 `dist/` 目录下，生成 DMG 镜像（`.dmg`）。

> **注意**：macOS 打包需要在 macOS 环境下执行，无法在 Windows 上交叉打包 macOS。打包前需确保 `resources/ffmpeg-mac/` 下有 macOS 版 FFmpeg 且有执行权限（`chmod +x`）。

### 打包配置

打包配置在 `electron-builder.yml` 中：

```yaml
appId: com.videoutil.app             # 应用唯一标识
productName: VideoUtil               # 安装包显示名称
directories:
  output: dist                       # 产物输出目录
files:                               # 打入包的源码文件
  - src/**
  - package.json
  - version.json
extraResources:                      # 额外资源（FFmpeg）
  - from: resources/ffmpeg-win/
    to: ffmpeg/
    filter: ["**/*"]
win:
  target: [portable, nsis]           # Windows 同时出便携版和安装版
portable:
  artifactName: VideoUtil-Portable-${version}.exe
nsis:
  artifactName: VideoUtil-Setup-${version}.exe
mac:
  category: public.app-category.video
  target: dmg                        # macOS 用 DMG
```

### 打包后 FFmpeg 路径

打包后 FFmpeg 位于 `process.resourcesPath/ffmpeg/` 目录（由 `extraResources` 从 `resources/ffmpeg-win/` 复制而来），`ffmpeg.js` 中的 `getFFmpegPath()` 会自动解析：

```
打包后路径: process.resourcesPath/ffmpeg/ffmpeg.exe
开发时路径: resources/ffmpeg-win/ffmpeg.exe
兜底路径: 系统 PATH 中的 ffmpeg
```

### 应用图标

将图标文件放入 `build/` 目录：

- Windows: `build/icon.ico`（建议 256x256）
- macOS: `build/icon.icns`

## ⚙️ 配置说明

### 配置文件位置

配置文件位置（运行时自动生成）：

| 模式 | 配置路径 | 卸载/删除后 |
|------|---------|------------|
| **Portable 便携版** | exe 同级目录 `config/config.json` | 删 exe + config 文件夹即清理干净 |
| 开发模式 | 项目根目录 `config/config.json` | 删项目即清理 |
| exe 目录不可写时（兜底） | `%APPDATA%/VideoUtil/config.json` | 需手动清理 |

> 设计原则：配置跟着程序走，不污染系统目录，卸载即干净。

### 配置结构（DEFAULT_CONFIG）

```json
{
  "configVersion": 2,
  "output": {
    "lastPath": "",
    "defaultPath": "",
    "rememberLastPath": true,
    "autoOpenOutputDir": false,
    "format": "mp4",
    "persistSettings": true
  },
  "merge": {
    "autoDeleteOriginal": false,
    "defaultSortBy": "name",
    "supportedFormats": [".mp4", ".avi", ".mov", ".mkv"]
  },
  "folderCreator": {
    "lastBaseDir": "", "lastStart": "", "lastEnd": "", "lastStep": "1",
    "copyBat": true, "persistSettings": true
  },
  "thunderMover": { "lastSourceDir": "", "lastTargetDir": "", "persistSettings": true },
  "fileCleaner": {
    "lastCleanDir": "", "lastExtractDir": "", "customRules": [],
    "extractStrategy": "topN", "extractTopN": 1, "extractSizeThreshold": 100,
    "deleteEmptyFolders": true, "deleteRemaining": false,
    "renameStrategy": "parenthesis", "persistSettings": true
  },
  "duplicateFinder": {
    "lastScanDirs": [], "ignoreDirs": ["bin"], "keepStrategy": "pathFirst",
    "lastIndexFiles": [], "mergeWithIndex": true, "maintainIndex": false,
    "lastTag": "", "persistSettings": true
  },
  "ui": { "lastFeature": "merge", "windowSize": { "width": 900, "height": 700 } }
}
```

### 配置版本迁移

修改 `DEFAULT_CONFIG` 结构时，**必须**把 `store.js` 中的 `CONFIG_VERSION` +1，并在 `MIGRATIONS` 注册迁移函数；启动时 `mergeConfig(DEFAULT_CONFIG, userConfig)` 会兜底合并，防止旧配置缺字段。

## 🔒 数据丢失防护（重要）

重复文件查找支持合并**其他磁盘的 `.fidx` 索引**做跨盘去重。为避免误删本地唯一副本，代码做了硬性约束（来自代码审查结论，改动前务必遵守）：

- **混合来源组**（组内同时含本地 `source==='drive'` 和外部索引 `source==='index'`）一律**排除出自动删除**，必须人工确认。
- **自动删除**只允许「组内全部为本地来源且 `allSameSize`」的组。
- 删除前 `deleteFile` 做 **re-stat 校验**（`expectedSize`），防止扫描到删除之间文件被同名替换导致误删新文件。
- 确认弹窗文案如实提示「混合组将跳过自动删除、需手动确认」，不给出虚假安全感。

## ⚡ 迅雷下载移动

将迅雷下载目录中已下载完成的文件/文件夹自动移动到指定目录，跳过未完成的任务。

### 处理规则

迅雷下载时，未完成的文件会有特定后缀作为标记，完成的文件则没有该后缀。

| 类型 | 判断条件 | 处理方式 |
|------|---------|---------|
| 独立文件 | 无未完成后缀 | ✅ 移动到目标目录 |
| 独立文件 | 有未完成后缀（`.bt.xltd` / `.xltd` / `.aria2` / `.!ut`） | ⏳ 保留在源目录 |
| 文件夹 | 内部递归扫描无未完成文件 | ✅ 整个移动到目标目录 |
| 文件夹 | 内部递归扫描有未完成文件 | ⏳ 保留在源目录 |

### 跨盘移动

跨盘移动自动切换为「复制 + 删除」。若源文件删除失败，会在错误信息中提示用户手动清理遗留的目标副本；目录跨盘移动中途失败时回滚已复制的目标副本，避免「半拷贝半删除」孤儿态。

## ⌨️ 快捷键

| 快捷键 | 功能 |
|--------|------|
| `Ctrl/Cmd + O` | 选择文件 |
| `Ctrl/Cmd + Enter` | 开始合并 |

## 📝 开发注意事项

1. **安全策略**：`contextIsolation: true` + `nodeIntegration: false`，渲染进程不能直接 `require`，所有 Node.js 能力通过 preload 的 contextBridge 暴露
2. **sandbox**：`sandbox: false` 必须保留——preload 用到 `webUtils.getPathForFile` 等 Node API，开启 sandbox 会不可用
3. **CSP**：`index.html` 中设置了 Content-Security-Policy，只允许加载本地资源
4. **路径安全**：所有来自渲染进程的路径都经 `validatePath()` 校验——拒绝 `file:/http:/ftp:` 协议、拒绝非绝对路径、拒绝 `..` 段（但**允许 UNC** `\\server\share`，因需支持 NAS/网络存储）
5. **零依赖**：除 `electron` 和 `electron-builder`（dev）外不引入任何 npm 依赖
6. **FFmpeg 合并模式**：使用 `concat copy` 模式（`-c copy`），不重新编码，速度快但要求源视频编码格式一致
7. **临时文件**：合并时在系统临时目录生成 `filelist.txt`，合并完成（`finally`）后自动清理
8. **新增 IPC 通道**：在 `ipc.js` 中 `ipcMain.handle(...)`，在 `preload.js` 中 `contextBridge` 暴露，在 `renderer.js` 中调用

## 🐛 常见问题

### Q: 启动后窗口空白 / 白屏？

确认 `src/renderer/index.html` 路径正确，检查终端是否有报错。开发模式 (`npm run dev`) 下打开 DevTools 查看 Console 错误。

### Q: 合并时报 "无法启动 FFmpeg"？

检查 `resources/ffmpeg-win/ffmpeg.exe` 是否存在。在主进程代码中确认路径：

```js
console.log('FFmpeg path:', require('./ffmpeg').getFFmpegPath());
```

### Q: 拖拽文件没有反应？

确认 `preload.js` 正确加载。在 DevTools Console 中检查 `window.electronAPI` 是否存在。Electron 31+ 使用 `webUtils.getPathForFile()` 获取文件路径。

### Q: 打包后应用体积很大？

FFmpeg 二进制约 80-100MB，这是正常现象。如需减小体积，可使用精简版 FFmpeg 构建。

### Q: npm install 后 electron 无法启动？

Electron 的二进制文件可能未自动下载。手动执行：

```bash
# PowerShell
$env:ELECTRON_MIRROR = "https://npmmirror.com/mirrors/electron/"
node node_modules/electron/install.js
```

确认 `node_modules/electron/dist/electron.exe` 存在。

## 📄 License

MIT
