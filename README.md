# 🧰 VideoUtil — 媒体工具箱

一个跨平台（Windows + macOS）的媒体处理桌面应用。内置视频合并、批量建目录、迅雷下载移动等多种工具，打包后无需安装任何依赖。

## 🚦 克隆后必做（首次拉取后，打包 / 运行前必须完成）

> 仓库**不包含**任何二进制：`node_modules/`、`dist/`、`dist-build/`、`.exe`、`resources/` 均已忽略（保持仓库轻量）。克隆下来后需先补齐以下两项，否则无法运行或打包：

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
   > **不下载会怎样**：开发模式 `npm start` 会退化为使用系统 PATH 里的 ffmpeg（没有就合并失败）；打包（`build-installer.bat` / `build-portable.bat`）会因 `extraResources` 复制 ffmpeg 失败而直接报错。

3. **应用图标**：`build/icon.ico` 已随仓库提供，无需额外操作。

完成以上三步后即可 `npm start` 开发，或运行打包脚本。

## ✨ 功能特性

- **拖拽导入** — 将视频文件直接拖到界面上，支持多文件同时拖入
- **智能命名** — 自动从文件名提取公共前缀，推导出合并后的文件名（可手动修改）
- **拖拽排序** — 列表项可任意拖动调整合并顺序
- **路径记忆** — 记住上次的输出路径，下次打开自动填入
- **进度显示** — 实时显示合并进度和当前处理的文件
- **合并后操作** — 可选自动打开输出目录、自动删除原始文件（含确认弹窗）
- **迅雷下载移动** — 自动识别迅雷下载目录中已完成的文件/文件夹，移动到指定目录，跳过未完成（.bt.xltd）的任务
- **配置持久化** — 所有设置保存到配置文件，支持一键恢复默认
- **自包含** — FFmpeg 随应用打包，用户下载即用，无需安装 Node.js / Python / ffmpeg

## 🛠 技术栈

| 模块 | 技术 |
|------|------|
| 框架 | Electron 31 |
| UI | 原生 HTML / CSS / JS（零前端框架） |
| 拖拽排序 | 原生 HTML5 Drag & Drop API |
| 视频合并 | FFmpeg（concat copy 模式） |
| 配置持久化 | 原生 fs + JSON |
| 打包 | electron-builder |

## 📦 项目结构

```
videoUtil/
├── package.json                  # 项目配置 + npm 脚本
├── electron-builder.yml          # electron-builder 打包配置
├── src/
│   ├── main/                     # 主进程（Node.js 环境）
│   │   ├── main.js               #   入口：创建窗口、加载页面
│   │   ├── ffmpeg.js             #   FFmpeg：路径解析、合并执行、进度解析
│   │   ├── store.js              #   配置读写持久化
│   │   ├── thunder-mover.js      #   迅雷下载文件移动逻辑
│   │   └── ipc.js                #   IPC 通道注册
│   ├── preload/
│   │   └── preload.js            # contextBridge 安全桥接 API
│   └── renderer/                 # 渲染进程（浏览器环境）
│       ├── index.html            #   页面结构（侧边栏 + 功能页）
│       ├── styles.css            #   浅色简洁风格样式
│       ├── renderer.js           #   主逻辑（串联所有功能）
│       ├── drag-drop.js          #   拖拽导入
│       ├── sortable-list.js      #   拖拽排序
│       └── naming.js             #   智能命名算法
├── resources/
│   ├── ffmpeg-win/               # Windows 版 FFmpeg
│   │   ├── ffmpeg.exe
│   │   └── ffprobe.exe
│   └── ffmpeg-mac/               # macOS 版 FFmpeg（需自行放入）
└── build/                        # 应用图标（icon.ico / icon.icns）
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

启动后会出现应用窗口，左侧侧边栏可切换功能页：**视频合并**、**批量建目录**、**迅雷移动**、**设置**、**关于**。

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

// 查看当前文件列表（在 renderer.js 的作用域外无法直接访问 state，
// 但可以在 renderer.js 中加 console.log(state) 来调试）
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
| 智能命名结果不对 | 在 Console 中 `VideoUtil.deriveMergedName(['文件1.mp4', '文件2.mp4'])` 测试 |
| 批量建目录失败 | 检查基础目录是否存在、序号参数是否合法 |

### 代码结构说明

#### 进程职责

| 进程 | 文件 | 职责 |
|------|------|------|
| **主进程** | `main/main.js` | 创建窗口、生命周期管理、窗口大小记忆 |
| **主进程** | `main/ipc.js` | 注册所有 IPC 通道（对话框、合并、配置、文件操作） |
| **主进程** | `main/ffmpeg.js` | FFmpeg 路径解析、concat 合并执行、进度解析、时长探测 |
| **主进程** | `main/thunder-mover.js` | 迅雷下载文件扫描、递归检测 .bt.xltd、文件/文件夹移动 |
| **主进程** | `main/store.js` | 配置文件读写、默认值合并、恢复默认 |
| **Preload** | `preload/preload.js` | 通过 contextBridge 安全暴露白名单 API |
| **渲染进程** | `renderer/renderer.js` | 主逻辑：串联拖拽、命名、合并、设置 |
| **渲染进程** | `renderer/naming.js` | 智能命名算法（纯函数） |
| **渲染进程** | `renderer/drag-drop.js` | 拖拽导入逻辑 |
| **渲染进程** | `renderer/sortable-list.js` | 拖拽排序逻辑 |

#### IPC 通信架构

渲染进程通过 `window.electronAPI.xxx()` 调用主进程功能，底层走 `ipcRenderer.invoke` → `ipcMain.handle`：

```
Renderer                     Preload                        Main
  |                            |                              |
  | window.electronAPI         | contextBridge                | ipcMain.handle
  |   .openFileDialog()        |   .invoke('dialog:openFile') |   → dialog.showOpenDialog
  |   .startMerge(payload)     |   .invoke('merge:start')     |   → ffmpeg mergeVideos
  |   .onMergeProgress(cb)     |   .on('merge:progress')      |   ← webContents.send
  |   .getConfig()             |   .invoke('store:get')       |   → loadConfig
  |   .setConfig(section,data) |   .invoke('store:set')       |   → updateConfigSection
  |   ...                      |   ...                        |   ...
```

### 智能命名算法

`naming.js` 中的 `deriveMergedName(fileNames)` 是纯函数，可直接在 Console 测试：

```
输入: ["Fc2ppv4846750-1.mp4", "Fc2ppv4846750-2.mp4", "Fc2ppv4846750-3.mp4"]
  → 公共前缀: "Fc2ppv4846750-"
  → 去尾部分隔符: "Fc2ppv4846750"

输入: ["clip01.mp4", "clip02.mp4", "clip03.mp4"]
  → 公共前缀: "clip0"
  → 去尾部数字: "clip"

输入: ["abc.mp4", "xyz.mp4"]
  → 无公共前缀 → "merged"
```

## 📤 打包

### Windows 打包（Portable 免安装版）

```bash
npm run build:win
```

产物在 `dist/` 目录下，生成 **Portable 免安装版**（`.exe`）：
- `dist/VideoUtil-Portable-2.0.0.exe` — 免安装程序（双击即用）

打包时 `resources/ffmpeg-win/` 下的 FFmpeg 会自动作为 extraResources 打入安装包。

> **Portable 版特点**：无需安装，双击即运行，配置跟随 exe 存储，删除 exe + config 文件夹即彻底清理。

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
extraResources:                      # 额外资源（FFmpeg）
  - from: resources/ffmpeg-win/
    to: ffmpeg/
    filter: ["**/*"]
win:
  target: portable                   # Windows 用 Portable 免安装格式
portable:
  artifactName: VideoUtil-Portable-${version}.exe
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
| exe 目录不可写时（兑底） | `%APPDATA%/VideoUtil/config.json` | 需手动清理 |

> 设计原则：配置跟着程序走，不污染系统目录，卸载即干净。

### Portable 版持久化机制

Portable 版是一个**自解压**程序，运行时会解压到 `%TEMP%` 临时目录。如果不做特殊处理，`app.getPath('exe')` 返回的是临时解压路径，关闭后即被清理，配置会全部丢失。

本项目通过 `PORTABLE_EXECUTABLE_DIR` 环境变量（由 electron-builder 的 portable 包装器自动设置）定位 exe 的真实所在目录，确保配置持久化保存：

```
你的目录/
├── VideoUtil-Portable-2.0.0.exe    ← 免安装程序
└── config/
    └── config.json                   ← 所有持久化配置
```

**实现代码**（`src/main/store.js`）：
```js
function getConfigDir() {
  if (app.isPackaged) {
    // Portable 版优先使用 PORTABLE_EXECUTABLE_DIR
    let baseDir;
    if (process.env.PORTABLE_EXECUTABLE_DIR) {
      baseDir = process.env.PORTABLE_EXECUTABLE_DIR;
    } else {
      baseDir = path.dirname(app.getPath('exe'));
    }
    configDir = path.join(baseDir, 'config');
    // ...可写性检测与兑底
  }
}
```

默认配置：

```json
{
  "output": {
    "lastPath": "",
    "defaultPath": "",
    "rememberLastPath": true,
    "autoOpenOutputDir": false,
    "format": "mp4"
  },
  "merge": {
    "autoDeleteOriginal": false,
    "defaultSortBy": "name",
    "supportedFormats": [".mp4", ".avi", ".mov", ".mkv"]
  },
  "folderCreator": {
    "lastBaseDir": "",
    "copyBat": true
  },
  "thunderMover": {
    "lastSourceDir": "",
    "lastTargetDir": ""
  },
  "ui": {
    "lastFeature": "merge",
    "windowSize": { "width": 900, "height": 700 }
  }
}
```

## ⚡ 迅雷下载移动

将迅雷下载目录中已下载完成的文件/文件夹自动移动到指定目录，跳过未完成的任务。

### 处理规则

迅雷下载时，未完成的文件会有 `.bt.xltd` 后缀作为标记，完成的文件则没有该后缀。

| 类型 | 判断条件 | 处理方式 |
|------|---------|---------|
| 独立文件 | 无 `.bt.xltd` 后缀 | ✅ 移动到目标目录 |
| 独立文件 | 有 `.bt.xltd` 后缀 | ⏳ 保留在源目录 |
| 文件夹 | 内部递归扫描无 `.bt.xltd` 文件 | ✅ 整个移动到目标目录 |
| 文件夹 | 内部递归扫描有 `.bt.xltd` 文件 | ⏳ 保留在源目录 |

### 使用流程

1. 设置**迅雷目录**（迅雷下载路径）和**目标目录**
2. 点击「扫描预览」查看哪些文件会移动、哪些会跳过
3. 确认无误后点击「执行移动」
4. 查看实时进度日志和结果汇总

### 特性

- **先预览再移动** — 扫描后显示待移动/跳过列表，确认后才执行
- **路径状态保存** — 迅雷目录和目标目录自动记忆，下次打开自动恢复
- **递归检测** — 文件夹内任意层级有 `.bt.xltd` 文件都会跳过
- **重名处理** — 目标目录有同名文件时自动追加 `(1)`, `(2)` 后缀
- **跨盘支持** — 跨盘移动自动切换为复制+删除模式

### 示例

```
源目录 (迅雷下载)/                目标目录/
├── movie.mp4           ──移动──→  ├── movie.mp4
├── video.mp4.bt.xltd   ──跳过──→  (保留)
├── 电影A/              ──跳过──→  (保留，内含未完成文件)
│   ├── part1.mp4
│   └── part2.mp4.bt.xltd
└── 电视剧B/            ──移动──→  └── 电视剧B/
    ├── 第1集.mp4                      ├── 第1集.mp4
    └── 第2集.mp4                      └── 第2集.mp4
```

## ⌨️ 快捷键

| 快捷键 | 功能 |
|--------|------|
| `Ctrl/Cmd + O` | 选择文件 |
| `Ctrl/Cmd + Enter` | 开始合并 |

## 📝 开发注意事项

1. **安全策略**：`contextIsolation: true` + `nodeIntegration: false`，渲染进程不能直接 `require`，所有 Node.js 能力通过 preload 的 contextBridge 暴露
2. **CSP**：`index.html` 中设置了 Content-Security-Policy，只允许加载本地资源
3. **零依赖**：除 `electron` 和 `electron-builder`（dev）外不引入任何 npm 依赖
4. **FFmpeg 合并模式**：使用 `concat copy` 模式（`-c copy`），不重新编码，速度快但要求源视频编码格式一致
5. **临时文件**：合并时在系统临时目录生成 `filelist.txt`，合并完成后自动清理
6. **添加新 IPC 通道**：在 `ipc.js` 中 `ipcMain.handle(...)`，在 `preload.js` 中 `contextBridge` 暴露，在 `renderer.js` 中调用

## 🐛 常见问题

### Q: 启动后窗口空白 / 白屏？

确认 `src/renderer/index.html` 路径正确，检查终端是否有报错。开发模式 (`npm run dev`) 下打开 DevTools 查看 Console 错误。

### Q: 合并时报 "无法启动 FFmpeg"？

检查 `resources/ffmpeg-win/ffmpeg.exe` 是否存在。在 Console 中确认路径：

```js
// 在主进程代码中添加临时日志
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
