# videoUtil — 设计文档 & 任务上下文

> **用途**：本文档记录视频合并桌面应用的完整设计方案与讨论结论。  
> 将此文档交给 AI 并说"继续任务"，即可恢复全部上下文继续开发。

---

## 0. 项目状态

| 项目 | 状态 |
|------|------|
| 需求讨论 | ✅ 已完成 |
| 架构设计 | ✅ 已完成 |
| UI 设计 | ✅ 已完成 |
| 智能命名算法 | ✅ 已完成 |
| 编码实现 | ✅ 已完成 |
| 测试 | ⬜ 待开始 |
| 打包 | ⬜ 待开始 |

**下一步**：进行功能测试与打包。使用 `npm start` 启动应用，`npm run build:win` 打包 Windows 版本。

---

## 1. 项目概述

### 1.1 目标

开发一个跨平台（Windows + macOS）的视频合并桌面应用，用户将分割的视频片段拖拽到界面，自动推导合并文件名，指定输出路径后一键合并。

### 1.2 背景

此前有一个 Python 版本的视频合并脚本（`VideoMerger.py`），使用 ffmpeg concat copy 模式合并视频。本次开发为**全新独立项目**，与 Python 版无任何关系，仅参考其合并逻辑。

### 1.3 核心需求

1. **拖拽导入**：将待合并的视频文件直接拖拽到 UI 上，支持多文件同时拖入
2. **智能命名**：根据拖入文件的文件名，自动提取公共前缀推导出合并后文件名，用户可手动修改
3. **指定输出路径**：可选择合并后文件的保存路径
4. **路径记忆**：记住上一次使用的输出路径，下次打开自动填入
5. **默认路径**：可设定一个默认输出路径
6. **拖拽排序**：拖入的文件可在列表中任意拖动调整顺序，决定合并先后
7. **自包含**：打包后无需安装 Node.js / Python / ffmpeg 等任何依赖，下载即用
8. **跨平台**：Windows 和 macOS 都能使用
9. **合并后可选删除原文件**：提供选项，删除前弹确认框
10. **所有设置持久化**：所有设置保存到配置文件，下次打开恢复；提供"恢复默认设置"按钮

---

## 2. 技术选型

| 模块 | 选型 | 说明 |
|------|------|------|
| 框架 | Electron | 跨平台桌面应用 |
| UI | 原生 HTML/CSS/JS | 零前端框架依赖，体积小 |
| 拖拽排序 | 原生 HTML5 Drag & Drop API | 无第三方库 |
| 文件拖入 | Electron webkitGetAsEntry API | 支持拖入文件夹外文件 |
| 配置持久化 | 原生 fs + JSON | 不引入 electron-store，保持零依赖 |
| FFmpeg | 随应用打包 (extraResources) | Windows 用 ffmpeg.exe，macOS 用 ffmpeg |
| 打包 | electron-builder | 支持 win/mac 双平台 |
| 依赖数 | 仅 electron + electron-builder(dev) | 最小依赖 |

### UI 风格

- **浅色简洁**风格
- 功能区域用 **Tab** 隔离，不全堆在一个页面

---

## 3. 智能命名算法

### 3.1 算法步骤

```
Step 1: 提取所有文件名的公共前缀 (Longest Common Prefix)

  Fc2ppv4846750-1.mp4  ─┐
  Fc2ppv4846750-2.mp4   ├─► 公共前缀 = "Fc2ppv4846750-"
  Fc2ppv4846750-3.mp4  ─┘

  clip01.mp4 ─┐
  clip02.mp4  ├─► 公共前缀 = "clip0"
  clip03.mp4 ─┘

  视频_A.mp4 ─┐
  视频_B.mp4  ├─► 公共前缀 = "视频_"
  视频_C.mp4 ─┘

Step 2: 去除尾部数字 + 分隔符

  规则: 从公共前缀末尾往前，去掉连续的 [分隔符 + 数字]
  分隔符清单: -, _, ., 空格, ()

  "Fc2ppv4846750-"  →  去掉 "-"      →  "Fc2ppv4846750"
  "clip0"           →  去掉 "0"      →  "clip"
  "视频_"           →  去掉 "_"      →  "视频"

Step 3: 边界情况处理

  情况 A: 文件名之间无公共前缀
    abc.mp4, xyz.mp4 → 公共前缀="" → 使用 "merged"

  情况 B: 只有一个文件
    直接用原名（去掉编号部分）

  情况 C: 公共前缀去掉尾部后为空
    1.mp4, 2.mp4 → 公共前缀="" → 使用 "merged"

  情况 D: 前缀全是分隔符
    _1.mp4, _2.mp4 → 去掉后为空 → 使用 "merged"

  兜底: 如果去掉后为空 → 使用 "merged" 作为默认名
```

### 3.2 实现位置

- 文件：`src/renderer/naming.js`
- 纯函数，接收文件名数组，返回推导出的名称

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
│  │  │ FFmpeg 服务     │  │  │  │  拖拽区域         │  ││
│  │  │ - 路径解析      │◄─┼──┼──┤  文件列表(可排序) │  ││
│  │  │ - 合并执行      │  │  │  │  输出设置         │  ││
│  │  │ - 进度回调      │──┼──┼─►│  进度显示         │  ││
│  │  └────────────────┘  │  │  └──────────────────┘  ││
│  │                      │  │                        ││
│  │  ┌────────────────┐  │  │                        ││
│  │  │ 配置持久化      │  │  │                        ││
│  │  │ - 上次输出路径  │  │  │                        ││
│  │  │ - 默认路径      │  │  │                        ││
│  │  │ - 偏好设置      │  │  │                        ││
│  │  └────────────────┘  │  │                        ││
│  │                      │  │                        ││
│  │  ┌────────────────┐  │  │                        ││
│  │  │ 系统对话框      │  │  │                        ││
│  │  │ - 选择目录      │  │  │                        ││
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
│  │                                                   │ │
│  │   Windows:  resources/ffmpeg-win/ffmpeg.exe      │ │
│  │   macOS:    resources/ffmpeg-mac/ffmpeg          │ │
│  └─────────────────────────────────────────────────┘ │
└─────────────────────────────────────────────────────┘
```

### 进程职责

| 进程 | 职责 |
|------|------|
| Main Process | 窗口管理、ffmpeg 调用、文件系统操作、配置读写、系统对话框 |
| Preload | contextBridge 安全暴露 API，不暴露 nodeIntegration |
| Renderer | UI 渲染、拖拽交互、拖拽排序、智能命名、进度展示 |

### IPC 通道设计

| 通道名 | 方向 | 用途 |
|--------|------|------|
| `dialog:openFile` | Renderer → Main | 打开文件选择对话框 |
| `dialog:openDirectory` | Renderer → Main | 打开目录选择对话框 |
| `merge:start` | Renderer → Main | 启动合并任务 |
| `merge:progress` | Main → Renderer | 进度回调 |
| `merge:complete` | Main → Renderer | 合并完成 |
| `merge:error` | Main → Renderer | 合并出错 |
| `store:get` | Renderer → Main | 读取配置 |
| `store:set` | Renderer → Main | 写入配置 |
| `store:reset` | Renderer → Main | 恢复默认配置 |
| `file:deleteOriginal` | Renderer → Main | 删除原始文件 |
| `shell:openPath` | Renderer → Main | 在文件管理器中打开目录 |

---

## 5. UI 设计 (ASCII)

### 5.1 Tab 1: 合并

```
╔══════════════════════════════════════════════════════════════════════╗
║  🎬 视频合并工具                                        ─  ☐  ✕      ║
╠══════════════════════════════════════════════════════════════════════╣
║                                                                        ║
║  ┌──────────┐ ┌──────────┐ ┌──────────┐                               ║
║  │  合并     │ │  设置     │ │  关于     │                               ║
║  └──────────┘ └──────────┘ └──────────┘                               ║
║  ▔▔▔▔▔▔▔                                                                 ║
║                                                                        ║
║  ┌──────────────────────────────────────────────────────────────────┐ ║
║  │                                                                  │ ║
║  │                    📁  拖拽视频文件到此处                          │ ║
║  │                                                                  │ ║
║  │                 或  [ 点击选择文件 ]                              │ ║
║  │                                                                  │ ║
║  │               支持: .mp4  .avi  .mov  .mkv                      │ ║
║  └──────────────────────────────────────────────────────────────────┘ ║
║                                                                        ║
║  待合并文件 (3)                              [ 全部清空 ]              ║
║  ┌────┬───┬──────────────────────────┬────────┬────────┬───┐         ║
║  │ ☰  │ # │ 文件名                    │ 大小   │ 时长   │   │         ║
║  ├────┼───┼──────────────────────────┼────────┼────────┼───┤         ║
║  │ ☰  │ 1 │ Fc2ppv4846750-1.mp4      │ 245 MB │ 12:34  │ ✕ │         ║
║  │ ☰  │ 2 │ Fc2ppv4846750-2.mp4      │ 198 MB │ 10:05  │ ✕ │         ║
║  │ ☰  │ 3 │ Fc2ppv4846750-3.mp4      │ 312 MB │ 15:22  │ ✕ │         ║
║  └────┴───┴──────────────────────────┴────────┴────────┴───┘         ║
║  ☰ 拖动调整顺序 (上→下 = 合并前→后)                                    ║
║                                                                        ║
║  ┌─ 输出设置 ──────────────────────────────────────────────────────┐ ║
║  │                                                                  │ ║
║  │  文件名:  [ Fc2ppv4846750              ]  .mp4                   │ ║
║  │            ↑ 自动提取，可手动修改                                 │ ║
║  │                                                                  │ ║
║  │  保存到:  [ D:\Videos\Merged          ] [ 浏览... ]              │ ║
║  │            ↑ 记住上次路径                                         │ ║
║  │                                                                  │ ║
║  └──────────────────────────────────────────────────────────────────┘ ║
║                                                                        ║
║  [ 清空列表 ]                              [ 🔗 开始合并 ]            ║
║                                                                        ║
║  ┌─ 进度 ──────────────────────────────────────────────────────────┐ ║
║  │  ████████████░░░░░░░░░░░░░░░░░░░  40%                          │ ║
║  │  正在合并 (2/3): Fc2ppv4846750-2.mp4                            │ ║
║  └──────────────────────────────────────────────────────────────────┘ ║
║                                                                        ║
╚══════════════════════════════════════════════════════════════════════╝
```

### 5.2 Tab 2: 设置

```
╔══════════════════════════════════════════════════════════════════════╗
║  🎬 视频合并工具                                        ─  ☐  ✕      ║
╠══════════════════════════════════════════════════════════════════════╣
║                                                                        ║
║  ┌──────────┐ ┌──────────┐ ┌──────────┐                               ║
║  │  合并     │ │  设置     │ │  关于     │                               ║
║  └──────────┘ └──────────┘ └──────────┘                               ║
║                ▔▔▔▔▔▔▔                                                 ║
║                                                                        ║
║  ┌─ 输出路径 ──────────────────────────────────────────────────────┐ ║
║  │                                                                  │ ║
║  │  默认输出目录:  [ D:\Videos\Merged      ] [ 浏览... ]            │ ║
║  │  ☑ 记住上次使用的输出路径                                        │ ║
║  │  ☐ 合并后自动打开输出目录                                        │ ║
║  │                                                                  │ ║
║  └──────────────────────────────────────────────────────────────────┘ ║
║                                                                        ║
║  ┌─ 合并选项 ─────────────────────────────────────────────────────┐ ║
║  │                                                                  │ ║
║  │  ☐ 合并后自动删除原始文件                                        │ ║
║  │     (删除前弹出确认对话框)                                       │ ║
║  │                                                                  │ ║
║  │  默认排序方式:  [ 按文件名 ▼ ]                                   │ ║
║  │     ○ 按文件名   ○ 按修改时间   ○ 按文件大小                    │ ║
║  │                                                                  │ ║
║  │  输出格式:  [ MP4 ▼ ]                                           │ ║
║  │     ○ MP4   ○ MKV   ○ 保持原格式                                │ ║
║  │                                                                  │ ║
║  └──────────────────────────────────────────────────────────────────┘ ║
║                                                                        ║
║  ┌─ 文件过滤 ─────────────────────────────────────────────────────┐ ║
║  │                                                                  │ ║
║  │  支持的格式:                                                    │ ║
║  │  ☑ .mp4   ☑ .avi   ☑ .mov   ☑ .mkv                            │ ║
║  │  ☐ .flv   ☐ .wmv   ☐ .ts    ☐ .webm                            │ ║
║  │                                                                  │ ║
║  └──────────────────────────────────────────────────────────────────┘ ║
║                                                                        ║
║                              [ 恢复默认设置 ]                         ║
║                                                                        ║
╚══════════════════════════════════════════════════════════════════════╝
```

### 5.3 Tab 3: 关于

```
╔══════════════════════════════════════════════════════════════════════╗
║  🎬 视频合并工具                                        ─  ☐  ✕      ║
╠══════════════════════════════════════════════════════════════════════╣
║                                                                        ║
║  ┌──────────┐ ┌──────────┐ ┌──────────┐                               ║
║  │  合并     │ │  设置     │ │  关于     │                               ║
║  └──────────┘ └──────────┘ └──────────┘                               ║
║                              ▔▔▔▔▔▔▔                                    ║
║                                                                        ║
║           🎬 视频合并工具                                               ║
║                                                                        ║
║           版本: 1.0.0                                                  ║
║           引擎: Electron + FFmpeg                                     ║
║           平台: Windows / macOS                                       ║
║                                                                        ║
║           ── 快捷键 ──                                                ║
║           Ctrl/Cmd + O        选择文件                                ║
║           Ctrl/Cmd + Enter    开始合并                                ║
║           Delete              删除选中文件                            ║
║                                                                        ║
╚══════════════════════════════════════════════════════════════════════╝
```

---

## 6. 配置持久化设计

### 6.1 配置文件结构

```json
{
  "output": {
    "lastPath": "D:/Videos/Merged",
    "defaultPath": "D:/Videos/Merged",
    "rememberLastPath": true,
    "autoOpenOutputDir": false,
    "format": "mp4"
  },
  "merge": {
    "autoDeleteOriginal": false,
    "defaultSortBy": "name",
    "supportedFormats": [".mp4", ".avi", ".mov", ".mkv"]
  },
  "ui": {
    "lastTab": "merge",
    "windowSize": { "width": 900, "height": 700 }
  }
}
```

### 6.2 默认配置 (DEFAULT_CONFIG)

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
  "ui": {
    "lastTab": "merge",
    "windowSize": { "width": 900, "height": 700 }
  }
}
```

### 6.3 配置文件位置

- Windows: `%APPDATA%/video-merger-app/config.json`
- macOS: `~/Library/Application Support/video-merger-app/config.json`

使用 Electron 的 `app.getPath('userData')` 获取路径。

### 6.4 "恢复默认设置"逻辑

用 `DEFAULT_CONFIG` 深拷贝后覆盖 `config.json`，同时更新 UI。

---

## 7. FFmpeg 合并逻辑

### 7.1 合并命令

```bash
ffmpeg -y -f concat -safe 0 -i filelist.txt -c copy -fflags +genpts -avoid_negative_ts make_zero output.mp4
```

### 7.2 filelist.txt 格式

```
file '/path/to/video1.mp4'
file '/path/to/video2.mp4'
file '/path/to/video3.mp4'
```

注意：路径中的单引号需要转义，Windows 路径中的反斜杠需要处理。

### 7.3 FFmpeg 路径解析优先级

1. 打包后的 extraResources 中的 ffmpeg（根据平台选择）
2. 开发模式下项目 `resources/` 目录中的 ffmpeg
3. 系统 PATH 中的 ffmpeg（兜底）

### 7.4 进度解析

从 ffmpeg 的 stderr 输出中解析 `time=00:12:34` 字段，结合总时长计算百分比。  
总时长可通过 `ffprobe` 获取所有片段时长之和，或在合并前预先探测。

### 7.5 现有 ffmpeg 位置（开发参考）

Windows 版 FFmpeg 由仓库脚本下载并放入 `resources/ffmpeg-win/`（见 `scripts/download-ffmpeg.ps1` 与 README「克隆后必做」）：

```
# 下载后位置
resources/ffmpeg-win/ffmpeg.exe
resources/ffmpeg-win/ffprobe.exe
```

> 注意：仓库原有的 `ffmpeg/ffmpeg-8.1-essentials_build/`（仅含文档 / 预设 / LICENSE）未被任何代码引用，已从仓库移除；运行时依赖的是 `resources/ffmpeg-win/` 下的可执行文件。

macOS 版 ffmpeg 需另外下载（静态编译版本）并放入 `resources/ffmpeg-mac/`。

---

## 8. 项目目录结构

```
videoUtil/
├── package.json                  # 项目配置 + electron-builder 打包配置
├── electron-builder.yml          # 打包配置（跨平台）
├── src/
│   ├── main/
│   │   ├── main.js               # 主进程入口，创建窗口
│   │   ├── ffmpeg.js             # ffmpeg 路径解析 + 合并执行 + 进度解析
│   │   ├── store.js              # 配置读写持久化
│   │   └── ipc.js                # IPC 通道注册 (invoke/handle)
│   ├── preload/
│   │   └── preload.js            # contextBridge 安全暴露 API
│   └── renderer/
│       ├── index.html            # 页面结构 (3个 Tab)
│       ├── styles.css            # 浅色简洁风格样式
│       ├── renderer.js           # 渲染进程主逻辑
│       ├── drag-drop.js          # 拖拽导入逻辑
│       ├── sortable-list.js      # 拖拽排序逻辑
│       └── naming.js             # 智能命名算法
├── resources/
│   ├── ffmpeg-win/
│   │   └── ffmpeg.exe            # Windows ffmpeg
│   └── ffmpeg-mac/
│       └── ffmpeg                # macOS ffmpeg
└── build/
    ├── icon.ico                  # Windows 图标
    └── icon.icns                 # macOS 图标
```

---

## 9. 关键流程

### 9.1 拖拽导入流程

```
用户拖入文件
     │
     ▼
Renderer 获取文件路径列表 (webkitGetAsEntry / file.path)
     │
     ├──► 过滤视频格式 (根据设置中的 supportedFormats)
     ├──► 提取公共前缀 → 智能命名 → 填入"合并后文件名"输入框
     ├──► 渲染文件列表（支持拖拽排序）
     │
     ▼
等待用户操作
```

### 9.2 合并流程

```
用户点击"开始合并"
     │
     ▼
Renderer → IPC invoke('merge:start') → Main Process
     │
     ├──► 校验: 文件列表非空、输出路径有效、文件名非空
     ├──► 生成 filelist.txt（按排序顺序，处理路径转义）
     ├──► 保存当前输出路径到配置 (如果 rememberLastPath=true)
     ├──► 调用 ffmpeg concat 合并
     │         │
     │         ├──► 解析 stderr 进度 → IPC('merge:progress') → 更新进度条
     │         │
     │         └──► 合并完成
     │
     ├──► IPC('merge:complete') → Renderer 显示成功提示
     │
     ├──► 如果 autoOpenOutputDir=true → 打开输出目录
     │
     └──► 如果 autoDeleteOriginal=true
              ├── 弹出确认对话框
              └── 确认后删除原始文件
```

### 9.3 配置加载流程

```
App 启动
     │
     ▼
Main Process 读取 config.json
     │
     ├──► 文件不存在 → 创建并写入 DEFAULT_CONFIG
     ├──► 文件存在 → 读取并合并默认值（防止新增字段缺失）
     │
     ▼
Renderer 启动时 IPC invoke('store:get') → 获取配置
     │
     ├──► 填充输出路径（上次路径 or 默认路径）
     ├──► 填充设置 Tab 的各项选项
     └──► 恢复上次打开的 Tab
```

---

## 10. electron-builder 打包配置要点

### 10.1 关键配置

```yaml
# electron-builder.yml
appId: com.videoutil.app
productName: VideoUtil
directories:
  output: dist
files:
  - src/**
  - package.json
extraResources:
  - from: resources/ffmpeg-win/
    to: ffmpeg/
    filter: ["**/*"]
  # macOS 打包时使用 ffmpeg-mac
mac:
  category: public.app-category.video
  target:
    - dmg
win:
  target:
    - nsis
```

### 10.2 FFmpeg 路径在打包后的解析

```javascript
// 打包后 ffmpeg 路径
const ffmpegPath = app.isPackaged
  ? path.join(process.resourcesPath, 'ffmpeg', 'ffmpeg' + (process.platform === 'win32' ? '.exe' : ''))
  : path.join(__dirname, '..', '..', 'resources', 'ffmpeg-win', 'ffmpeg.exe');
```

### 10.3 注意事项

- macOS 的 ffmpeg 需要有执行权限 (`chmod +x`)
- macOS 打包后可能需要签名才能运行
- Windows NSIS 安装包可配置是否创建桌面快捷方式
- FFmpeg 二进制文件较大（~80MB），会显著增加包体积

---

## 11. 安全策略

| 项目 | 策略 |
|------|------|
| nodeIntegration | `false` |
| contextIsolation | `true` |
| preload 脚本 | 通过 contextBridge 暴露白名单 API |
| 远程内容 | 不加载任何远程 URL |
| CSP | 设置 Content-Security-Policy |

---

## 12. 实现检查清单

开发时按以下顺序实现：

- [x] 1. 初始化项目：`package.json`、目录结构
- [x] 2. 主进程 `main.js`：创建窗口、加载页面
- [x] 3. Preload `preload.js`：contextBridge API
- [x] 4. 配置持久化 `store.js`：读写 config.json
- [x] 5. IPC 通道 `ipc.js`：注册所有 invoke/handle
- [x] 6. FFmpeg 服务 `ffmpeg.js`：路径解析、合并执行、进度解析
- [x] 7. UI 页面 `index.html`：3 个 Tab 页面结构
- [x] 8. 样式 `styles.css`：浅色简洁风格
- [x] 9. 拖拽导入 `drag-drop.js`：文件拖入
- [x] 10. 拖拽排序 `sortable-list.js`：列表排序
- [x] 11. 智能命名 `naming.js`：公共前缀提取
- [x] 12. 渲染主逻辑 `renderer.js`：串联所有功能
- [x] 13. 设置页面交互：读写配置、恢复默认
- [x] 14. 合并进度展示：进度条 + 状态文字
- [x] 15. 合并后操作：打开目录、删除原文件
- [x] 16. 快捷键绑定
- [x] 17. electron-builder 打包配置
- [ ] 18. Windows 打包测试
- [ ] 19. macOS 打包测试

---

## 13. 讨论记录摘要

| 轮次 | 用户要求 | 结论 |
|------|----------|------|
| 第1轮 | 用 Electron 实现视频合并，支持拖拽、智能命名、路径记忆、拖拽排序、自包含 | 确认需求，设计初步架构 |
| 第2轮 | 跨平台(win+mac)、参考 Python 版仅看逻辑、要 ASCII 交互图、先聊方案 | 输出架构图 + UI 草图 + 技术选型 |
| 第3轮 | UI 浅色简洁、智能命名深入设计、合并后可选删除原文件、所有设置持久化+恢复默认、Tab 分区、新项目独立开发 | 输出完整设计文档（即本文档） |
| 第4轮 | 将讨论内容写入 MD 文档，包含所有状态，可随时恢复上下文 | 生成本文档 |

---

## 14. 待确认/后续可能讨论

- macOS ffmpeg 二进制文件获取方式（需下载静态编译版）
- 应用图标设计
- 是否需要多语言支持
- 是否需要暗色模式
- 是否需要批量合并多组视频
- ffprobe 是否也需要打包（用于获取视频时长信息）
