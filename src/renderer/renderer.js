/**
 * 渲染进程主逻辑
 * 侧边栏路由 + 视频合并 + 文件夹批量创建 + 设置管理
 */

(function () {
  'use strict';

  // ════════ 应用状态 ════════
  const state = {
    files: [],          // [{ path, name, ext, size, duration }]
    config: null,       // 配置对象
    isMerging: false,   // 是否正在合并
    removeMergeProgressListener: null,
    userEditedName: false,  // 用户是否手动修改了输出文件名
    userReordered: false,   // 用户是否手动拖拽排序过
    // 文件夹创建状态
    isCreatingFolders: false,
    removeFolderProgressListener: null,
    // 迅雷移动状态
    thunderScanResult: null,   // 扫描结果 { movable, skipped }
    isThunderMoving: false,
    removeThunderProgressListener: null,
    // 文件清洗状态
    builtinRules: [],          // 内置规则列表
    customRules: [],           // 自定义规则列表
    cleanPreviewResult: null,  // 清洗预览结果
    isCleanExecuting: false,
    removeCleanProgressListener: null,
    // 文件提取状态
    extractPreviewResult: null,
    isExtractExecuting: false,
    removeExtractProgressListener: null,
    // 重复文件查找状态
    dfScanDirs: [],           // 扫描目录列表
    dfIgnoreDirs: ['bin'],    // 忽略目录名列表
    dfKeepStrategy: 'pathFirst', // 保留策略
    dfScanResult: null,       // 扫描结果
    isDfDeleting: false,
    removeDfProgressListener: null,
    // 文件索引状态
    dfLoadedIndices: [],      // 已加载的索引文件路径列表
    dfMergeWithIndex: true,   // 扫描时是否合并索引
    dfMaintainIndex: false,   // 扫描时是否自动维护索引
    dfLastTag: '',            // 上次使用的索引标签
  };

  // ════════ DOM 元素引用 ════════
  const dom = {
    // Sidebar
    navItems: document.querySelectorAll('.nav-item'),
    featurePages: document.querySelectorAll('.feature-page'),
    // Drop zone
    dropZone: document.getElementById('drop-zone'),
    btnSelectFiles: document.getElementById('btn-select-files'),
    // File list
    fileListSection: document.getElementById('file-list-section'),
    fileList: document.getElementById('file-list'),
    fileCount: document.getElementById('file-count'),
    btnClearAll: document.getElementById('btn-clear-all'),
    btnClearList: document.getElementById('btn-clear-list'),
    // Output
    outputName: document.getElementById('output-name'),
    outputDir: document.getElementById('output-dir'),
    formatSuffix: document.querySelector('.format-suffix'),
    btnBrowseOutput: document.getElementById('btn-browse-output'),
    // Merge
    btnMerge: document.getElementById('btn-merge'),
    // Progress (merge)
    progressSection: document.getElementById('progress-section'),
    progressBar: document.getElementById('progress-bar'),
    progressPercent: document.getElementById('progress-percent'),
    progressStatus: document.getElementById('progress-status'),
    // Folder Creator
    fcBaseDir: document.getElementById('fc-base-dir'),
    fcBrowseBase: document.getElementById('fc-browse-base'),
    fcStart: document.getElementById('fc-start'),
    fcEnd: document.getElementById('fc-end'),
    fcStep: document.getElementById('fc-step'),
    fcCopyBat: document.getElementById('fc-copy-bat'),
    fcPreview: document.getElementById('fc-preview'),
    fcPreviewCount: document.getElementById('fc-preview-count'),
    fcPreviewRange: document.getElementById('fc-preview-range'),
    fcCreate: document.getElementById('fc-create'),
    fcOpenDir: document.getElementById('fc-open-dir'),
    fcProgressSection: document.getElementById('fc-progress-section'),
    fcProgressBar: document.getElementById('fc-progress-bar'),
    fcProgressPercent: document.getElementById('fc-progress-percent'),
    fcProgressStatus: document.getElementById('fc-progress-status'),
    // Settings
    defaultOutputDir: document.getElementById('default-output-dir'),
    btnBrowseDefault: document.getElementById('btn-browse-default'),
    rememberLastPath: document.getElementById('remember-last-path'),
    autoOpenOutput: document.getElementById('auto-open-output'),
    autoDeleteOriginal: document.getElementById('auto-delete-original'),
    sortByRadios: document.querySelectorAll('input[name="sort-by"]'),
    outputFormatRadios: document.querySelectorAll('input[name="output-format"]'),
    formatCheckboxes: document.querySelectorAll('.format-cb'),
    btnResetDefault: document.getElementById('btn-reset-default'),
    // Thunder Mover
    tmSourceDir: document.getElementById('tm-source-dir'),
    tmBrowseSource: document.getElementById('tm-browse-source'),
    tmTargetDir: document.getElementById('tm-target-dir'),
    tmBrowseTarget: document.getElementById('tm-browse-target'),
    tmScan: document.getElementById('tm-scan'),
    tmMove: document.getElementById('tm-move'),
    tmOpenSource: document.getElementById('tm-open-source'),
    tmOpenTarget: document.getElementById('tm-open-target'),
    tmPreview: document.getElementById('tm-preview'),
    tmMovableCount: document.getElementById('tm-movable-count'),
    tmSkippedCount: document.getElementById('tm-skipped-count'),
    tmMovableList: document.getElementById('tm-movable-list'),
    tmSkippedList: document.getElementById('tm-skipped-list'),
    tmProgressSection: document.getElementById('tm-progress-section'),
    tmProgressBar: document.getElementById('tm-progress-bar'),
    tmProgressPercent: document.getElementById('tm-progress-percent'),
    tmProgressLog: document.getElementById('tm-progress-log'),
    tmResultSection: document.getElementById('tm-result-section'),
    tmResultContent: document.getElementById('tm-result-content'),
    // File Cleaner - Name Cleaning
    ncDir: document.getElementById('nc-dir'),
    ncBrowse: document.getElementById('nc-browse'),
    ncToggleBuiltin: document.getElementById('nc-toggle-builtin'),
    ncBuiltinCount: document.getElementById('nc-builtin-count'),
    ncBuiltinList: document.getElementById('nc-builtin-list'),
    ncCustomList: document.getElementById('nc-custom-list'),
    ncNewRule: document.getElementById('nc-new-rule'),
    ncAddRule: document.getElementById('nc-add-rule'),
    ncPreview: document.getElementById('nc-preview'),
    ncExecute: document.getElementById('nc-execute'),
    ncOpenDir: document.getElementById('nc-open-dir'),
    ncPreviewSection: document.getElementById('nc-preview-section'),
    ncChangedCount: document.getElementById('nc-changed-count'),
    ncPreviewList: document.getElementById('nc-preview-list'),
    ncProgressSection: document.getElementById('nc-progress-section'),
    ncProgressBar: document.getElementById('nc-progress-bar'),
    ncProgressPercent: document.getElementById('nc-progress-percent'),
    ncProgressLog: document.getElementById('nc-progress-log'),
    // File Cleaner - Extract
    feDir: document.getElementById('fe-dir'),
    feBrowse: document.getElementById('fe-browse'),
    feStrategyRadios: document.querySelectorAll('input[name="fe-strategy"]'),
    feTopnRow: document.getElementById('fe-topn-row'),
    feTopn: document.getElementById('fe-topn'),
    feThresholdRow: document.getElementById('fe-threshold-row'),
    feThreshold: document.getElementById('fe-threshold'),
    feDeleteEmpty: document.getElementById('fe-delete-empty'),
    feDeleteRemaining: document.getElementById('fe-delete-remaining'),
    feRenameRadios: document.querySelectorAll('input[name="fe-rename"]'),
    fePreview: document.getElementById('fe-preview'),
    feExecute: document.getElementById('fe-execute'),
    feOpenDir: document.getElementById('fe-open-dir'),
    fePreviewSection: document.getElementById('fe-preview-section'),
    feExtractCount: document.getElementById('fe-extract-count'),
    fePreviewList: document.getElementById('fe-preview-list'),
    feProgressSection: document.getElementById('fe-progress-section'),
    feProgressBar: document.getElementById('fe-progress-bar'),
    feProgressPercent: document.getElementById('fe-progress-percent'),
    feProgressLog: document.getElementById('fe-progress-log'),
    // Sub-tabs
    subTabs: document.querySelectorAll('.sub-tab'),
    subtabPages: document.querySelectorAll('.subtab-page'),
    // Duplicate Finder
    dfScanDirs: document.getElementById('df-scan-dirs'),
    dfAddScanDir: document.getElementById('df-add-scan-dir'),
    dfIgnoreDirs: document.getElementById('df-ignore-dirs'),
    dfNewIgnore: document.getElementById('df-new-ignore'),
    dfAddIgnore: document.getElementById('df-add-ignore'),
    dfKeepStrategy: document.getElementById('df-keep-strategy'),
    dfScan: document.getElementById('df-scan'),
    dfStats: document.getElementById('df-stats'),
    dfStatTotal: document.getElementById('df-stat-total'),
    dfStatDupGroups: document.getElementById('df-stat-dup-groups'),
    dfStatDupFiles: document.getElementById('df-stat-dup-files'),
    dfStatDiffGroups: document.getElementById('df-stat-diff-groups'),
    dfStatIndex: document.getElementById('df-stat-index'),
    dfAutoBar: document.getElementById('df-auto-bar'),
    dfAutoHint: document.getElementById('df-auto-hint'),
    dfAutoDelete: document.getElementById('df-auto-delete'),
    dfResults: document.getElementById('df-results'),
    dfGroupsList: document.getElementById('df-groups-list'),
    dfProgressSection: document.getElementById('df-progress-section'),
    dfProgressBar: document.getElementById('df-progress-bar'),
    dfProgressPercent: document.getElementById('df-progress-percent'),
    dfProgressLog: document.getElementById('df-progress-log'),
    // 文件索引
    dfIndexLoaded: document.getElementById('df-index-loaded'),
    dfIndexAdd: document.getElementById('df-index-add'),
    dfIndexListDefault: document.getElementById('df-index-list-default'),
    dfIndexCreate: document.getElementById('df-index-create'),
    dfIndexForm: document.getElementById('df-index-form'),
    dfIndexTag: document.getElementById('df-index-tag'),
    dfIndexPath: document.getElementById('df-index-path'),
    dfIndexBrowse: document.getElementById('df-index-browse'),
    dfIndexSave: document.getElementById('df-index-save'),
    dfIndexCancel: document.getElementById('df-index-cancel'),
    // Persist checkboxes
    mergePersist: document.getElementById('merge-persist'),
    fcPersist: document.getElementById('fc-persist'),
    tmPersist: document.getElementById('tm-persist'),
    ncPersist: document.getElementById('nc-persist'),
    fePersist: document.getElementById('fe-persist'),
    dfPersist: document.getElementById('df-persist'),
    dfMergeIndex: document.getElementById('df-merge-index'),
    dfMaintainIndex: document.getElementById('df-maintain-index'),
    // Toast
    toast: document.getElementById('toast')
  };

  // ════════ 格式化工具 ════════

  /**
   * HTML 转义：防止文件名含特殊字符破坏 DOM
   */
  function escapeHtml(str) {
    if (str == null) return '';
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function formatSize(bytes) {
    if (bytes === 0) return '0 B';
    const units = ['B', 'KB', 'MB', 'GB', 'TB', 'PB'];
    const i = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
    return (bytes / Math.pow(1024, i)).toFixed(i === 0 ? 0 : 1) + ' ' + units[i];
  }

  function formatDuration(seconds) {
    if (!seconds || seconds <= 0) return '--';
    const h = Math.floor(seconds / 3600);
    const m = Math.floor((seconds % 3600) / 60);
    const s = Math.floor(seconds % 60);
    if (h > 0) {
      return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
    }
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }

  // ════════ Toast 通知 ════════

  let toastTimer = null;
  function showToast(message, type = 'info', duration = 3000) {
    if (toastTimer) clearTimeout(toastTimer);
    dom.toast.textContent = message;
    dom.toast.className = `toast ${type}`;
    dom.toast.style.display = 'block';
    toastTimer = setTimeout(() => {
      dom.toast.style.display = 'none';
    }, duration);
  }

  // ════════ 侧边栏路由 ════════

  function switchFeature(featureName) {
    dom.navItems.forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.feature === featureName);
    });
    dom.featurePages.forEach((page) => {
      page.classList.toggle('active', page.id === `feature-${featureName}`);
    });
    // 保存当前功能页
    if (state.config) {
      state.config.ui.lastFeature = featureName;
      window.electronAPI.setConfig('ui', { lastFeature: featureName });
    }
  }

  function initSidebar() {
    dom.navItems.forEach((btn) => {
      btn.addEventListener('click', () => switchFeature(btn.dataset.feature));
    });
  }

  // ════════ 视频合并功能 ════════

  function getSupportedFormats() {
    if (!state.config) return ['.mp4', '.avi', '.mov', '.mkv'];
    return state.config.merge.supportedFormats;
  }

  async function addFiles(filePaths) {
    if (!filePaths || filePaths.length === 0) return;

    const existingPaths = state.files.map((f) => f.path);
    const newPaths = filePaths.filter((p) => !existingPaths.includes(p));

    if (newPaths.length === 0) {
      showToast('文件已在列表中', 'info');
      return;
    }

    const supported = getSupportedFormats();
    const filtered = newPaths.filter((p) => {
      const dotIndex = p.lastIndexOf('.');
      if (dotIndex < 0) return false;
      const ext = p.substring(dotIndex).toLowerCase();
      return supported.includes(ext);
    });

    if (filtered.length === 0) {
      showToast('没有支持的文件格式', 'error');
      return;
    }

    try {
      const fileInfos = await window.electronAPI.getFileInfo(filtered);
      for (const info of fileInfos) {
        state.files.push({
          path: info.path,
          name: info.name,
          ext: info.ext,
          size: info.size,
          duration: 0,
          mtime: info.mtime || 0
        });
      }
    } catch (err) {
      showToast('获取文件信息失败: ' + err.message, 'error');
      return;
    }

    if (!state.userReordered) {
      applyDefaultSort();
    }

    renderFileList();
    updateMergedName();
    updateMergeButton();
    showToast(`已添加 ${filtered.length} 个文件`, 'success');
  }

  function applyDefaultSort() {
    const sortBy = state.config ? state.config.merge.defaultSortBy : 'name';
    state.files.sort((a, b) => {
      switch (sortBy) {
        case 'name':
          return a.name.localeCompare(b.name, 'zh-CN', { numeric: true });
        case 'size':
          return a.size - b.size;
        case 'time':
          return (a.mtime || 0) - (b.mtime || 0);
        default:
          return 0;
      }
    });
  }

  function renderFileList() {
    const count = state.files.length;
    dom.fileCount.textContent = count;

    if (count === 0) {
      dom.fileListSection.style.display = 'none';
      dom.dropZone.style.display = 'block';
      dom.fileList.innerHTML = '';
      return;
    }

    dom.fileListSection.style.display = 'block';
    dom.dropZone.style.display = 'none';

    dom.fileList.innerHTML = '';
    state.files.forEach((file, index) => {
      const li = document.createElement('li');
      li.className = 'file-item';
      li.setAttribute('data-index', index);
      li.setAttribute('draggable', 'true');
      li.innerHTML = `
        <span class="col-drag">☰</span>
        <span class="col-num">${index + 1}</span>
        <span class="col-name" title="${escapeHtml(file.path)}">${escapeHtml(file.name)}</span>
        <span class="col-size">${formatSize(file.size)}</span>
        <span class="col-duration">${formatDuration(file.duration)}</span>
        <span class="col-action"><button class="btn-remove" data-index="${index}" title="移除">✕</button></span>
      `;
      dom.fileList.appendChild(li);
    });

    dom.fileList.querySelectorAll('.btn-remove').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const idx = parseInt(btn.getAttribute('data-index'), 10);
        removeFile(idx);
      });
    });

    window.VideoUtil.initSortable(dom.fileList, (newOrder) => {
      const newFiles = newOrder.map((idx) => state.files[idx]);
      state.files = newFiles;
      state.userReordered = true;
      window.VideoUtil.renumberItems(dom.fileList);
      updateMergedName();
    });
  }

  function removeFile(index) {
    state.files.splice(index, 1);
    renderFileList();
    // 用户未手动编辑名称时，列表变化后自动重新推导合并名
    if (!state.userEditedName) {
      updateMergedName();
    }
    updateMergeButton();
  }

  function clearFiles() {
    if (state.files.length === 0) return;
    state.files = [];
    state.userEditedName = false;
    state.userReordered = false;
    renderFileList();
    updateMergedName();
    updateMergeButton();
    showToast('已清空文件列表', 'info');
  }

  function updateMergedName() {
    if (state.files.length === 0) {
      dom.outputName.value = '';
      state.userEditedName = false;
      return;
    }
    if (state.userEditedName) return;
    const names = state.files.map((f) => f.name);
    const mergedName = window.VideoUtil.deriveMergedName(names);
    dom.outputName.value = mergedName;
  }

  function updateMergeButton() {
    const hasFiles = state.files.length > 0;
    const hasOutputDir = dom.outputDir.value.trim() !== '';
    const hasOutputName = dom.outputName.value.trim() !== '';
    dom.btnMerge.disabled = !hasFiles || !hasOutputDir || !hasOutputName || state.isMerging;
  }

  function getOutputExtension() {
    if (!state.config) return '.mp4';
    const format = state.config.output.format;
    if (format === 'original') {
      return state.files.length > 0 ? state.files[0].ext : '.mp4';
    }
    return '.' + format;
  }

  function updateFormatSuffix() {
    dom.formatSuffix.textContent = getOutputExtension();
  }

  async function browseOutputDir() {
    const dir = await window.electronAPI.openDirectoryDialog();
    if (dir) {
      dom.outputDir.value = dir;
      updateMergeButton();
      if (dom.mergePersist?.checked) {
        window.electronAPI.setConfig('output', { lastPath: dir });
      }
    }
  }

  function getOutputPath() {
    const dir = dom.outputDir.value.trim();
    const name = dom.outputName.value.trim();
    const ext = getOutputExtension();
    const baseName = name.replace(/\.[^.]+$/, '');
    if (!dir) return '';
    // 规范化路径：确保目录和文件名之间只有一个分隔符
    const sep = dir.includes('\\') && !dir.includes('/') ? '\\' : '/';
    const cleanDir = dir.replace(/[\\/]+$/, '');
    return cleanDir + sep + baseName + ext;
  }

  async function startMerge() {
    if (state.isMerging) return;
    if (state.files.length === 0) {
      showToast('请先添加文件', 'error');
      return;
    }
    if (!dom.outputDir.value.trim()) {
      showToast('请选择输出目录', 'error');
      return;
    }
    if (!dom.outputName.value.trim()) {
      showToast('请输入输出文件名', 'error');
      return;
    }

    state.isMerging = true;
    updateMergeButton();
    dom.progressSection.style.display = 'block';
    updateProgress(0, '准备合并...', 0, state.files.length);

const filePaths = state.files.map((f) => f.path);
const outputPath = getOutputPath();
const rememberLastPath = dom.mergePersist?.checked !== false;

    if (state.removeMergeProgressListener) {
      state.removeMergeProgressListener();
    }
    state.removeMergeProgressListener = window.electronAPI.onMergeProgress((data) => {
      const { percent, currentFile, currentIndex, totalCount } = data;
      const status = currentFile
        ? `正在合并 (${currentIndex}/${totalCount}): ${currentFile}`
        : '正在合并...';
      updateProgress(percent, status, currentIndex, totalCount);
    });

    try {
      const result = await window.electronAPI.startMerge({
        files: filePaths,
        outputPath,
        rememberLastPath
      });

      if (state.removeMergeProgressListener) {
        state.removeMergeProgressListener();
        state.removeMergeProgressListener = null;
      }

      if (result.success) {
        updateProgress(100, '合并完成！', state.files.length, state.files.length);
        showToast('合并成功！', 'success', 4000);
        await handlePostMerge(result.outputPath);
      } else {
        showToast('合并失败: ' + result.error, 'error', 5000);
        dom.progressSection.style.display = 'none';
      }
    } catch (err) {
      if (state.removeMergeProgressListener) {
        state.removeMergeProgressListener();
        state.removeMergeProgressListener = null;
      }
      showToast('合并出错: ' + err.message, 'error', 5000);
      dom.progressSection.style.display = 'none';
    }

    state.isMerging = false;
    updateMergeButton();
  }

  function updateProgress(percent, status, currentIndex, totalCount) {
    if (percent < 0) {
      dom.progressBar.style.width = '100%';
      dom.progressPercent.textContent = '...';
      dom.progressStatus.textContent = status;
    } else {
      dom.progressBar.style.width = percent + '%';
      dom.progressPercent.textContent = percent + '%';
      dom.progressStatus.textContent = status;
    }
  }

  async function handlePostMerge(outputPath) {
    const config = state.config;

    if (config.output.autoOpenOutputDir) {
      const dir = outputPath.substring(0, outputPath.lastIndexOf('/'));
      await window.electronAPI.openPath(dir);
    }

    if (config.merge.autoDeleteOriginal) {
      const confirmed = await window.electronAPI.showMessageBox({
        title: '确认删除',
        message: '合并已完成，是否删除原始文件？',
        detail: `将删除 ${state.files.length} 个原始文件，此操作不可恢复。`
      });

      if (confirmed) {
        const filePaths = state.files.map((f) => f.path);
        const results = await window.electronAPI.deleteOriginalFiles(filePaths);
        const failed = results.filter((r) => !r.success);
        if (failed.length > 0) {
          showToast(`${results.length - failed.length} 个文件已删除，${failed.length} 个删除失败`, 'error');
        } else {
          showToast('原始文件已删除', 'success');
          state.files = [];
          renderFileList();
          updateMergedName();
          updateMergeButton();
        }
      }
    }
  }

  // ════════ 文件夹批量创建功能 ════════

  /**
   * 预览将要创建的文件夹列表
   */
  function updateFolderPreview() {
    const start = parseInt(dom.fcStart.value.trim(), 10);
    const end = parseInt(dom.fcEnd.value.trim(), 10);
    const step = parseInt(dom.fcStep.value.trim(), 10);
    const hasBaseDir = dom.fcBaseDir.value.trim() !== '';

    if (isNaN(start) || isNaN(end) || isNaN(step) || step <= 0 || start > end || !hasBaseDir) {
      dom.fcPreview.style.display = 'none';
      dom.fcCreate.disabled = true;
      return;
    }

    const count = Math.floor((end - start) / step) + 1;
    dom.fcPreview.style.display = 'block';
    dom.fcPreviewCount.textContent = `将创建 ${count} 个文件夹`;
    dom.fcPreviewRange.textContent = `${start} → ${end}（步进 ${step}）`;
    dom.fcCreate.disabled = false;
  }

  /**
   * 浏览选择基础目录
   */
  async function browseBaseDir() {
    const dir = await window.electronAPI.openDirectoryDialog({
      title: '选择基础目录'
    });
    if (dir) {
      dom.fcBaseDir.value = dir;
      updateFolderPreview();
      if (dom.fcPersist?.checked) {
        window.electronAPI.setConfig('folderCreator', { lastBaseDir: dir });
      }
    }
  }

  /**
   * 开始批量创建文件夹
   */
  async function startFolderCreation() {
    if (state.isCreatingFolders) return;

    const baseDir = dom.fcBaseDir.value.trim();
    const start = parseInt(dom.fcStart.value.trim(), 10);
    const end = parseInt(dom.fcEnd.value.trim(), 10);
    const step = parseInt(dom.fcStep.value.trim(), 10);
    const copyBat = dom.fcCopyBat.checked;

    if (!baseDir) {
      showToast('请选择基础目录', 'error');
      return;
    }
    if (isNaN(start) || isNaN(end) || isNaN(step) || step <= 0) {
      showToast('请输入有效的序号参数', 'error');
      return;
    }
    if (start > end) {
      showToast('起始序号不能大于结束序号', 'error');
      return;
    }

    const count = Math.floor((end - start) / step) + 1;
    if (count > 10000) {
      showToast('创建数量超过上限 10000', 'error');
      return;
    }

    // 记住设置
    if (dom.fcPersist?.checked) {
      window.electronAPI.setConfig('folderCreator', {
        lastBaseDir: baseDir,
        lastStart: dom.fcStart.value.trim(),
        lastEnd: dom.fcEnd.value.trim(),
        lastStep: dom.fcStep.value.trim(),
        copyBat
      });
    }

    state.isCreatingFolders = true;
    dom.fcCreate.disabled = true;
    dom.fcProgressSection.style.display = 'block';
    updateFolderProgress(0, '准备创建...', 0, count);

    // 监听进度
    if (state.removeFolderProgressListener) {
      state.removeFolderProgressListener();
    }
    state.removeFolderProgressListener = window.electronAPI.onFolderCreateProgress((data) => {
      const { percent, currentFolder, currentIndex, totalCount, errors } = data;
      let status = `正在创建 (${currentIndex}/${totalCount}): ${currentFolder}`;
      if (errors > 0) {
        status += `  [失败 ${errors}]`;
      }
      updateFolderProgress(percent, status, currentIndex, totalCount);
    });

    try {
      const result = await window.electronAPI.batchCreateFolders({
        baseDir,
        start,
        end,
        step,
        copyBat
      });

      if (state.removeFolderProgressListener) {
        state.removeFolderProgressListener();
        state.removeFolderProgressListener = null;
      }

      if (result.success) {
        updateFolderProgress(100, `创建完成！共 ${result.created} 个文件夹`, result.created, result.created);
        let msg = `成功创建 ${result.created} 个文件夹`;
        if (result.batCopied > 0) {
          msg += `，复制 ${result.batCopied} 个 bat 脚本`;
        }
        showToast(msg, 'success', 4000);
      } else {
        updateFolderProgress(100, `完成（${result.created} 成功，${result.failed} 失败）`, result.created + result.failed, result.created + result.failed);
        showToast(`创建 ${result.created} 个成功，${result.failed} 个失败`, 'error', 5000);
      }
    } catch (err) {
      if (state.removeFolderProgressListener) {
        state.removeFolderProgressListener();
        state.removeFolderProgressListener = null;
      }
      showToast('创建出错: ' + err.message, 'error', 5000);
      dom.fcProgressSection.style.display = 'none';
    }

    state.isCreatingFolders = false;
    dom.fcCreate.disabled = false;
  }

  /**
   * 更新文件夹创建进度
   */
  function updateFolderProgress(percent, status, currentIndex, totalCount) {
    dom.fcProgressBar.style.width = percent + '%';
    dom.fcProgressPercent.textContent = percent + '%';
    dom.fcProgressStatus.textContent = status;
  }

  /**
   * 打开基础目录
   */
  async function openBaseDir() {
    const dir = dom.fcBaseDir.value.trim();
    if (!dir) {
      showToast('请先选择基础目录', 'info');
      return;
    }
    await window.electronAPI.openPath(dir);
  }

  // ════════ 设置页面 ════════

  function loadSettingsUI() {
    const config = state.config;
    if (!config) return;

    dom.defaultOutputDir.value = config.output.defaultPath || '';
    dom.rememberLastPath.checked = config.output.rememberLastPath;
    dom.autoOpenOutput.checked = config.output.autoOpenOutputDir;
    dom.autoDeleteOriginal.checked = config.merge.autoDeleteOriginal;
    dom.sortByRadios.forEach((radio) => {
      radio.checked = radio.value === config.merge.defaultSortBy;
    });
    dom.outputFormatRadios.forEach((radio) => {
      radio.checked = radio.value === config.output.format;
    });
    dom.formatCheckboxes.forEach((cb) => {
      cb.checked = config.merge.supportedFormats.includes(cb.value);
    });
  }

  function saveSettings() {
    if (!state.config) return;

    const defaultPath = dom.defaultOutputDir.value.trim();
    const rememberLastPath = dom.rememberLastPath.checked;
    const autoOpenOutputDir = dom.autoOpenOutput.checked;
    const format = Array.from(dom.outputFormatRadios).find((r) => r.checked)?.value || 'mp4';

    window.electronAPI.setConfig('output', {
      defaultPath,
      rememberLastPath,
      autoOpenOutputDir,
      format
    });

    const autoDeleteOriginal = dom.autoDeleteOriginal.checked;
    const defaultSortBy = Array.from(dom.sortByRadios).find((r) => r.checked)?.value || 'name';
    const supportedFormats = Array.from(dom.formatCheckboxes)
      .filter((cb) => cb.checked)
      .map((cb) => cb.value);

    window.electronAPI.setConfig('merge', {
      autoDeleteOriginal,
      defaultSortBy,
      supportedFormats
    });

    state.config.output = { ...state.config.output, defaultPath, rememberLastPath, autoOpenOutputDir, format };
    state.config.merge = { ...state.config.merge, autoDeleteOriginal, defaultSortBy, supportedFormats };

    updateFormatSuffix();
  }

  async function browseDefaultOutputDir() {
    const dir = await window.electronAPI.openDirectoryDialog();
    if (dir) {
      dom.defaultOutputDir.value = dir;
      saveSettings();
    }
  }

  async function resetDefaultSettings() {
    const confirmed = await window.electronAPI.showMessageBox({
      title: '确认恢复默认',
      message: '确定要恢复所有默认设置吗？',
      detail: '所有自定义设置将被清除。'
    });

    if (confirmed) {
      state.config = await window.electronAPI.resetConfig();
      loadSettingsUI();
      if (!dom.outputDir.value && state.config.output.defaultPath) {
        dom.outputDir.value = state.config.output.defaultPath;
      }
      updateFormatSuffix();
      updateMergeButton();
      showToast('已恢复默认设置', 'success');
    }
  }

  function initSettingsEvents() {
    dom.btnBrowseDefault.addEventListener('click', browseDefaultOutputDir);
    dom.rememberLastPath.addEventListener('change', saveSettings);
    dom.autoOpenOutput.addEventListener('change', saveSettings);
    dom.autoDeleteOriginal.addEventListener('change', saveSettings);
    dom.sortByRadios.forEach((radio) => radio.addEventListener('change', saveSettings));
    dom.outputFormatRadios.forEach((radio) => radio.addEventListener('change', saveSettings));
    dom.formatCheckboxes.forEach((cb) => cb.addEventListener('change', saveSettings));
    dom.btnResetDefault.addEventListener('click', resetDefaultSettings);
  }

  // ════════ 迅雷下载文件移动功能 ════════

  /**
   * 更新迅雷移动按钮状态
   */
  function updateThunderButtons() {
    const hasSource = dom.tmSourceDir.value.trim() !== '';
    const hasTarget = dom.tmTargetDir.value.trim() !== '';
    dom.tmScan.disabled = !hasSource || state.isThunderMoving;
    dom.tmMove.disabled = !hasSource || !hasTarget || !state.thunderScanResult || state.thunderScanResult.movable.length === 0 || state.isThunderMoving;
  }

  /**
   * 渲染扫描预览结果
   */
  function renderThunderPreview() {
    if (!state.thunderScanResult) {
      dom.tmPreview.style.display = 'none';
      return;
    }

    const { movable, skipped } = state.thunderScanResult;
    dom.tmMovableCount.textContent = movable.length;
    dom.tmSkippedCount.textContent = skipped.length;

    // 渲染待移动列表
    dom.tmMovableList.innerHTML = '';
    movable.forEach((item) => {
      const li = document.createElement('li');
      li.className = 'tm-list-item';
      li.innerHTML = `
        <span class="tm-item-icon">${item.type === 'folder' ? '📁' : '📄'}</span>
        <span class="tm-item-name" title="${escapeHtml(item.name)}">${escapeHtml(item.name)}</span>
      `;
      dom.tmMovableList.appendChild(li);
    });

    // 渲染跳过列表
    dom.tmSkippedList.innerHTML = '';
    skipped.forEach((item) => {
      const li = document.createElement('li');
      li.className = 'tm-list-item';
      li.innerHTML = `
        <span class="tm-item-icon">${item.type === 'folder' ? '📁' : '📄'}</span>
        <span class="tm-item-name" title="${escapeHtml(item.reason)}">${escapeHtml(item.name)}</span>
        <span class="tm-item-reason">${escapeHtml(item.reason)}</span>
      `;
      dom.tmSkippedList.appendChild(li);
    });

    dom.tmPreview.style.display = 'block';
  }

  /**
   * 浏览选择迅雷源目录
   */
  async function browseThunderSource() {
    const dir = await window.electronAPI.openDirectoryDialog({
      title: '选择迅雷下载目录'
    });
    if (dir) {
      dom.tmSourceDir.value = dir;
      state.thunderScanResult = null;
      dom.tmPreview.style.display = 'none';
      dom.tmResultSection.style.display = 'none';
      updateThunderButtons();
      if (dom.tmPersist?.checked) {
        window.electronAPI.setConfig('thunderMover', { lastSourceDir: dir });
      }
    }
  }

  /**
   * 浏览选择目标目录
   */
  async function browseThunderTarget() {
    const dir = await window.electronAPI.openDirectoryDialog({
      title: '选择移动目标目录'
    });
    if (dir) {
      dom.tmTargetDir.value = dir;
      updateThunderButtons();
      if (dom.tmPersist?.checked) {
        window.electronAPI.setConfig('thunderMover', { lastTargetDir: dir });
      }
    }
  }

  /**
   * 执行扫描预览
   */
  async function scanThunderDir() {
    const sourceDir = dom.tmSourceDir.value.trim();
    if (!sourceDir) {
      showToast('请选择迅雷下载目录', 'error');
      return;
    }

    dom.tmScan.disabled = true;
    dom.tmScan.textContent = '🔍 扫描中...';

    try {
      const result = await window.electronAPI.thunderScan({ sourceDir });

      if (result.success) {
        state.thunderScanResult = result;
        renderThunderPreview();
        const total = result.movable.length + result.skipped.length;
        showToast(`扫描完成：${result.movable.length} 个待移动，${result.skipped.length} 个跳过，共 ${total} 项`, 'info', 4000);
      } else {
        showToast('扫描失败: ' + result.error, 'error', 5000);
      }
    } catch (err) {
      showToast('扫描出错: ' + err.message, 'error', 5000);
    } finally {
      dom.tmScan.textContent = '🔍 扫描预览';
      updateThunderButtons();
    }
  }

  /**
   * 添加进度日志行
   */
  function appendThunderLog(html, className) {
    const line = document.createElement('div');
    line.className = 'tm-log-line' + (className ? ' ' + className : '');
    line.innerHTML = html;
    dom.tmProgressLog.appendChild(line);
    dom.tmProgressLog.scrollTop = dom.tmProgressLog.scrollHeight;
  }

  /**
   * 执行移动操作
   */
  async function executeThunderMove() {
    if (state.isThunderMoving) return;

    const sourceDir = dom.tmSourceDir.value.trim();
    const targetDir = dom.tmTargetDir.value.trim();

    if (!sourceDir) {
      showToast('请选择迅雷下载目录', 'error');
      return;
    }
    if (!targetDir) {
      showToast('请选择目标目录', 'error');
      return;
    }
    if (!state.thunderScanResult || state.thunderScanResult.movable.length === 0) {
      showToast('没有可移动的文件，请先扫描', 'error');
      return;
    }

    // 确认对话框
    const movableCount = state.thunderScanResult.movable.length;
    const confirmed = await window.electronAPI.showMessageBox({
      title: '确认移动',
      message: `确认将 ${movableCount} 个文件/文件夹移动到目标目录？`,
      detail: `源: ${sourceDir}\n目标: ${targetDir}`
    });

    if (!confirmed) return;

    state.isThunderMoving = true;
    updateThunderButtons();
    dom.tmProgressSection.style.display = 'block';
    dom.tmResultSection.style.display = 'none';
    dom.tmProgressLog.innerHTML = '';
    dom.tmProgressBar.style.width = '0%';
    dom.tmProgressPercent.textContent = '0%';

    appendThunderLog('开始移动...', 'tm-log-info');

    // 监听进度
    if (state.removeThunderProgressListener) {
      state.removeThunderProgressListener();
    }
    state.removeThunderProgressListener = window.electronAPI.onThunderProgress((data) => {
      const { phase, currentName, currentType, action, reason, error, processed, total, percent } = data;

      if (phase === 'scan_complete') {
        appendThunderLog(`扫描完成：${data.movable} 个待移动，${data.skipped} 个跳过`, 'tm-log-info');
        return;
      }

      // 更新进度条
      if (typeof percent === 'number') {
        dom.tmProgressBar.style.width = percent + '%';
        dom.tmProgressPercent.textContent = percent + '%';
      }

      // 记录日志
      const icon = currentType === 'folder' ? '📁' : '📄';
      if (action === 'move') {
        appendThunderLog(`${icon} ${escapeHtml(currentName)} → 已移动`, 'tm-log-success');
      } else if (action === 'skip') {
        appendThunderLog(`⏳ ${icon} ${escapeHtml(currentName)} → 跳过 (${escapeHtml(reason)})`, 'tm-log-skip');
      } else if (action === 'error') {
        appendThunderLog(`❌ ${icon} ${escapeHtml(currentName)} → 失败: ${escapeHtml(error)}`, 'tm-log-error');
      }
    });

    try {
      const result = await window.electronAPI.thunderMove({
        sourceDir,
        targetDir
      });

      if (state.removeThunderProgressListener) {
        state.removeThunderProgressListener();
        state.removeThunderProgressListener = null;
      }

      // 显示结果汇总
      dom.tmResultSection.style.display = 'block';
      const errorCount = result.errors ? result.errors.length : 0;
      dom.tmResultContent.innerHTML = `
        <div class="tm-result-summary">
          <div class="tm-result-item tm-result-moved">
            <span class="tm-result-num">${result.moved}</span>
            <span class="tm-result-label">已移动</span>
          </div>
          <div class="tm-result-item tm-result-skipped">
            <span class="tm-result-num">${result.skipped}</span>
            <span class="tm-result-label">已跳过</span>
          </div>
          <div class="tm-result-item tm-result-error">
            <span class="tm-result-num">${errorCount}</span>
            <span class="tm-result-label">失败</span>
          </div>
        </div>
        ${errorCount > 0 ? `
          <div class="tm-result-errors">
            <div class="tm-result-errors-title">失败详情：</div>
            ${result.errors.map((e) => `<div class="tm-result-error-item">• ${escapeHtml(e.name)}: ${escapeHtml(e.error)}</div>`).join('')}
          </div>
        ` : ''}
      `;

      if (result.success && errorCount === 0) {
        dom.tmProgressBar.style.width = '100%';
        dom.tmProgressPercent.textContent = '100%';
        appendThunderLog('全部移动完成！', 'tm-log-success');
        showToast(`成功移动 ${result.moved} 个文件/文件夹`, 'success', 4000);
      } else if (result.moved > 0) {
        appendThunderLog(`完成：${result.moved} 成功，${errorCount} 失败`, 'tm-log-warn');
        showToast(`移动 ${result.moved} 个成功，${errorCount} 个失败`, 'error', 5000);
      } else {
        appendThunderLog('移动失败', 'tm-log-error');
        showToast('移动失败: ' + (result.error || '未知错误'), 'error', 5000);
      }

      // 清除扫描结果（需要重新扫描）
      state.thunderScanResult = null;
      dom.tmPreview.style.display = 'none';
    } catch (err) {
      if (state.removeThunderProgressListener) {
        state.removeThunderProgressListener();
        state.removeThunderProgressListener = null;
      }
      appendThunderLog('移动出错: ' + err.message, 'tm-log-error');
      showToast('移动出错: ' + err.message, 'error', 5000);
    } finally {
      state.isThunderMoving = false;
      updateThunderButtons();
    }
  }

  /**
   * 打开源/目标目录
   */
  async function openThunderDir(type) {
    const dir = type === 'source' ? dom.tmSourceDir.value.trim() : dom.tmTargetDir.value.trim();
    if (!dir) {
      showToast(`请先选择${type === 'source' ? '源' : '目标'}目录`, 'info');
      return;
    }
    await window.electronAPI.openPath(dir);
  }

  // ════════ 子标签页切换 ════════

  function initSubTabs() {
    dom.subTabs.forEach((btn) => {
      btn.addEventListener('click', () => {
        const target = btn.dataset.subtab;
        dom.subTabs.forEach((b) => b.classList.toggle('active', b === btn));
        dom.subtabPages.forEach((p) => {
          p.classList.toggle('active', p.id === `subtab-${target}`);
        });
      });
    });
  }

  // ════════ 文件名清洗功能 ════════

  function updateCleanButtons() {
    const hasDir = dom.ncDir.value.trim() !== '';
    dom.ncPreview.disabled = !hasDir || state.isCleanExecuting;
    dom.ncExecute.disabled = !hasDir || !state.cleanPreviewResult || state.cleanPreviewResult.length === 0 || state.isCleanExecuting;
  }

  function renderBuiltinRules() {
    dom.ncBuiltinCount.textContent = state.builtinRules.length;
    dom.ncBuiltinList.innerHTML = state.builtinRules
      .map((r, i) => `<div class="fc-builtin-item">${i + 1}. <code>${escapeHtml(r.pattern)}</code> → "<span class="fc-replacement">${escapeHtml(r.replacement || '(空)')}</span>"</div>`)
      .join('');
  }

  function renderCustomRules() {
    if (state.customRules.length === 0) {
      dom.ncCustomList.innerHTML = '<div class="fc-empty-hint">暂无自定义规则</div>';
      return;
    }
    dom.ncCustomList.innerHTML = state.customRules
      .map((rule, i) => `
        <div class="fc-custom-item">
          <span class="fc-custom-text" title="${escapeHtml(rule)}">${escapeHtml(rule)}</span>
          <button class="btn-remove fc-remove-rule" data-index="${i}" title="删除">✕</button>
        </div>
      `)
      .join('');

    dom.ncCustomList.querySelectorAll('.fc-remove-rule').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = parseInt(btn.dataset.index, 10);
        state.customRules.splice(idx, 1);
        saveCustomRules();
        renderCustomRules();
      });
    });
  }

function saveCustomRules() {
  if (dom.ncPersist && !dom.ncPersist.checked) return;
  window.electronAPI.setConfig('fileCleaner', { customRules: state.customRules });
}

  function addCustomRule() {
    const text = dom.ncNewRule.value.trim();
    if (!text) {
      showToast('请输入规则文本', 'error');
      return;
    }
    if (state.customRules.includes(text)) {
      showToast('该规则已存在', 'info');
      return;
    }
    state.customRules.push(text);
    dom.ncNewRule.value = '';
    saveCustomRules();
    renderCustomRules();
    showToast('规则已添加', 'success');
  }

  async function browseCleanDir() {
    const dir = await window.electronAPI.openDirectoryDialog({ title: '选择要清洗文件名的目录' });
    if (dir) {
      dom.ncDir.value = dir;
      state.cleanPreviewResult = null;
      dom.ncPreviewSection.style.display = 'none';
      updateCleanButtons();
      if (dom.ncPersist?.checked) {
        window.electronAPI.setConfig('fileCleaner', { lastCleanDir: dir });
      }
    }
  }

  async function previewClean() {
    const dir = dom.ncDir.value.trim();
    if (!dir) {
      showToast('请选择目录', 'error');
      return;
    }

    dom.ncPreview.disabled = true;
    dom.ncPreview.textContent = '扫描中...';

    try {
      const result = await window.electronAPI.cleanPreview({ dir, customRules: state.customRules });
      if (result.success) {
        const changed = result.preview.filter((f) => f.changed);
        state.cleanPreviewResult = changed;
        renderCleanPreview(result.preview);
        showToast(`扫描完成：${changed.length} 个文件将修改，${result.preview.length - changed.length} 个无需修改`, 'info', 4000);
      } else {
        showToast('预览失败: ' + result.error, 'error', 5000);
      }
    } catch (err) {
      showToast('预览出错: ' + err.message, 'error', 5000);
    } finally {
      dom.ncPreview.textContent = '🔍 预览';
      updateCleanButtons();
    }
  }

  function renderCleanPreview(preview) {
    const changed = preview.filter((f) => f.changed);
    dom.ncChangedCount.textContent = changed.length;

    if (changed.length === 0) {
      dom.ncPreviewList.innerHTML = '<div class="fc-empty-hint">没有需要修改的文件名</div>';
    } else {
      dom.ncPreviewList.innerHTML = changed
        .map((f) => `
          <div class="fc-preview-item">
            <span class="fc-preview-old" title="${escapeHtml(f.name)}">${escapeHtml(f.name)}</span>
            <span class="fc-preview-arrow">→</span>
            <span class="fc-preview-new" title="${escapeHtml(f.newName)}">${escapeHtml(f.newName)}</span>
          </div>
        `)
        .join('');
    }

    dom.ncPreviewSection.style.display = 'block';
  }

  function appendCleanLog(html, className) {
    const line = document.createElement('div');
    line.className = 'tm-log-line' + (className ? ' ' + className : '');
    line.innerHTML = html;
    dom.ncProgressLog.appendChild(line);
    dom.ncProgressLog.scrollTop = dom.ncProgressLog.scrollHeight;
  }

  async function executeClean() {
    if (state.isCleanExecuting) return;
    if (!state.cleanPreviewResult || state.cleanPreviewResult.length === 0) {
      showToast('没有需要清洗的文件，请先预览', 'error');
      return;
    }

    const dir = dom.ncDir.value.trim();
    const confirmed = await window.electronAPI.showMessageBox({
      title: '确认清洗',
      message: `确认对 ${state.cleanPreviewResult.length} 个文件执行改名？`,
      detail: `目录: ${dir}`
    });
    if (!confirmed) return;

    state.isCleanExecuting = true;
    updateCleanButtons();
    dom.ncProgressSection.style.display = 'block';
    dom.ncProgressLog.innerHTML = '';
    dom.ncProgressBar.style.width = '0%';
    dom.ncProgressPercent.textContent = '0%';

    appendCleanLog('开始清洗...', 'tm-log-info');

    if (state.removeCleanProgressListener) state.removeCleanProgressListener();
    state.removeCleanProgressListener = window.electronAPI.onCleanProgress((data) => {
      const { name, newName, action, processed, total } = data;
      if (typeof processed === 'number' && typeof total === 'number' && total > 0) {
        const percent = Math.round((processed / total) * 100);
        dom.ncProgressBar.style.width = percent + '%';
        dom.ncProgressPercent.textContent = percent + '%';
      }
      if (action === 'rename') {
        appendCleanLog(`📝 ${escapeHtml(name)} → ${escapeHtml(newName)}`, 'tm-log-success');
      } else if (action === 'skip') {
        appendCleanLog(`⏭️ ${escapeHtml(name)} (跳过)`, 'tm-log-skip');
      } else if (action === 'error') {
        appendCleanLog(`❌ ${escapeHtml(name)} (失败)`, 'tm-log-error');
      }
    });

    try {
      const result = await window.electronAPI.cleanExecute({ dir, customRules: state.customRules });
      if (state.removeCleanProgressListener) {
        state.removeCleanProgressListener();
        state.removeCleanProgressListener = null;
      }

      if (result.success) {
        dom.ncProgressBar.style.width = '100%';
        dom.ncProgressPercent.textContent = '100%';
        appendCleanLog(`清洗完成！改名 ${result.renamed} 个，跳过 ${result.skipped} 个`, 'tm-log-success');
        showToast(`清洗完成：改名 ${result.renamed} 个`, 'success', 4000);
      } else {
        appendCleanLog(`完成：${result.renamed} 成功，${result.errors.length} 失败`, 'tm-log-warn');
        showToast(`清洗 ${result.renamed} 个成功，${result.errors.length} 个失败`, 'error', 5000);
      }

      // 清除预览
      state.cleanPreviewResult = null;
      dom.ncPreviewSection.style.display = 'none';
    } catch (err) {
      if (state.removeCleanProgressListener) {
        state.removeCleanProgressListener();
        state.removeCleanProgressListener = null;
      }
      appendCleanLog('清洗出错: ' + err.message, 'tm-log-error');
      showToast('清洗出错: ' + err.message, 'error', 5000);
    } finally {
      state.isCleanExecuting = false;
      updateCleanButtons();
    }
  }

  // ════════ 文件提取功能 ════════

  function updateExtractButtons() {
    const hasDir = dom.feDir.value.trim() !== '';
    dom.fePreview.disabled = !hasDir || state.isExtractExecuting;
    dom.feExecute.disabled = !hasDir || !state.extractPreviewResult || state.extractPreviewResult.length === 0 || state.isExtractExecuting;
  }

  function updateStrategyUI() {
    const strategy = Array.from(dom.feStrategyRadios).find((r) => r.checked)?.value || 'topN';
    dom.feTopnRow.style.display = strategy === 'topN' ? 'flex' : 'none';
    dom.feThresholdRow.style.display = strategy === 'sizeThreshold' ? 'flex' : 'none';
  }

  async function browseExtractDir() {
    const dir = await window.electronAPI.openDirectoryDialog({ title: '选择要提取文件的目录' });
    if (dir) {
      dom.feDir.value = dir;
      state.extractPreviewResult = null;
      dom.fePreviewSection.style.display = 'none';
      updateExtractButtons();
      if (dom.fePersist?.checked) {
        window.electronAPI.setConfig('fileCleaner', { lastExtractDir: dir });
      }
    }
  }

function getExtractParams() {
const strategy = Array.from(dom.feStrategyRadios).find((r) => r.checked)?.value || 'topN';
const params = {};
if (strategy === 'topN') {
params.topN = parseInt(dom.feTopn.value, 10) || 1;
} else {
params.sizeThresholdMB = parseInt(dom.feThreshold.value, 10) || 100;
}
const renameStrategy = Array.from(dom.feRenameRadios).find((r) => r.checked)?.value || 'parenthesis';
const deleteRemaining = dom.feDeleteRemaining.checked;
return { strategy, params, renameStrategy, deleteRemaining };
}

function saveFileCleanerExtractConfig() {
if (!dom.fePersist?.checked) return;
const { strategy, params, renameStrategy, deleteRemaining } = getExtractParams();
const patch = {
extractStrategy: strategy,
deleteEmptyFolders: dom.feDeleteEmpty.checked,
deleteRemaining,
renameStrategy
};
// 仅在对应策略下保存参数值，避免切换策略时覆盖
if (strategy === 'topN') {
patch.extractTopN = params.topN || 1;
} else {
patch.extractSizeThreshold = params.sizeThresholdMB || 100;
}
window.electronAPI.setConfig('fileCleaner', patch);
}

async function previewExtract() {
const dir = dom.feDir.value.trim();
if (!dir) {
showToast('请选择目录', 'error');
return;
}

// 记住提取设置
saveFileCleanerExtractConfig();

dom.fePreview.disabled = true;
dom.fePreview.textContent = '扫描中...';

    const { strategy, params, renameStrategy, deleteRemaining } = getExtractParams();

    try {
      const result = await window.electronAPI.extractPreview({ dir, strategy, params, renameStrategy, deleteRemaining });
      if (result.success) {
        state.extractPreviewResult = result.preview;
        renderExtractPreview(result.preview);
        showToast(`扫描完成：${result.preview.length} 个文件将提取`, 'info', 3000);
      } else {
        showToast('预览失败: ' + result.error, 'error', 5000);
      }
    } catch (err) {
      showToast('预览出错: ' + err.message, 'error', 5000);
    } finally {
      dom.fePreview.textContent = '🔍 预览';
      updateExtractButtons();
    }
  }

  function renderExtractPreview(preview) {
    dom.feExtractCount.textContent = preview.length;
    if (preview.length === 0) {
      dom.fePreviewList.innerHTML = '<div class="fc-empty-hint">没有符合条件的文件</div>';
    } else {
      dom.fePreviewList.innerHTML = preview
        .map((f) => {
          const reasonTag = f.reason ? `<span class="fc-preview-reason ${f.willDelete ? 'fc-preview-reason-del' : ''}">${escapeHtml(f.reason)}</span>` : '';
          if (f.willDelete) {
            return `
          <div class="fc-preview-item">
            <span class="fc-preview-folder" title="${escapeHtml(f.folder)}">📁 ${escapeHtml(f.folder)}</span>
            <span class="fc-preview-arrow">🗑️</span>
            <span class="fc-preview-new fc-preview-del" title="${escapeHtml(f.fileName)}">${escapeHtml(f.fileName)}</span>
            ${reasonTag}
            <span class="fc-preview-size">${formatSize(f.size)}</span>
          </div>`;
          }
          const conflictTag = f.conflict ? ` <span class="fc-preview-conflict">→ ${escapeHtml(f.targetName)}</span>` : '';
          return `
          <div class="fc-preview-item">
            <span class="fc-preview-folder" title="${escapeHtml(f.folder)}">📁 ${escapeHtml(f.folder)}</span>
            <span class="fc-preview-arrow">→</span>
            <span class="fc-preview-new" title="${escapeHtml(f.fileName)}">${escapeHtml(f.fileName)}</span>${conflictTag}
            ${reasonTag}
            <span class="fc-preview-size">${formatSize(f.size)}</span>
          </div>`;
        })
        .join('');
    }
    dom.fePreviewSection.style.display = 'block';
  }

  function appendExtractLog(html, className) {
    const line = document.createElement('div');
    line.className = 'tm-log-line' + (className ? ' ' + className : '');
    line.innerHTML = html;
    dom.feProgressLog.appendChild(line);
    dom.feProgressLog.scrollTop = dom.feProgressLog.scrollHeight;
  }

  async function executeExtract() {
    if (state.isExtractExecuting) return;
    if (!state.extractPreviewResult || state.extractPreviewResult.length === 0) {
      showToast('没有可提取的文件，请先预览', 'error');
      return;
    }

    const dir = dom.feDir.value.trim();
    const { strategy, params, renameStrategy, deleteRemaining } = getExtractParams();
    const deleteEmpty = dom.feDeleteEmpty.checked;

    const confirmed = await window.electronAPI.showMessageBox({
      title: '确认提取',
      message: `确认提取 ${state.extractPreviewResult.length} 个文件到根目录？`,
      detail: `目录: ${dir}${deleteEmpty ? '\n（将删除空文件夹）' : ''}`
    });
    if (!confirmed) return;

    state.isExtractExecuting = true;
    updateExtractButtons();
    dom.feProgressSection.style.display = 'block';
    dom.feProgressLog.innerHTML = '';
    dom.feProgressBar.style.width = '0%';
    dom.feProgressPercent.textContent = '0%';

    appendExtractLog('开始提取...', 'tm-log-info');

    if (state.removeExtractProgressListener) state.removeExtractProgressListener();
    state.removeExtractProgressListener = window.electronAPI.onExtractProgress((data) => {
      const { fileName, folder, action, processed, total } = data;

      if (action === 'deleteFolders') {
        const folders = data.folders || [];
        folders.forEach((f) => {
          const name = f.split(/[\\/]/).pop();
          appendExtractLog(`🗑️ 删除空文件夹: ${escapeHtml(name)}`, 'tm-log-skip');
        });
        return;
      }

      if (action === 'deleteAccessory') {
        const count = data.count || 0;
        if (count > 0) {
          appendExtractLog(`🗑️ 清理 ${count} 个附属文件（图片/种子/文本等）`, 'tm-log-skip');
        }
        return;
      }

      if (typeof processed === 'number' && typeof total === 'number' && total > 0) {
        const percent = Math.round((processed / total) * 100);
        dom.feProgressBar.style.width = percent + '%';
        dom.feProgressPercent.textContent = percent + '%';
      }
      if (action === 'move') {
        appendExtractLog(`📦 ${folder ? '📁 ' + escapeHtml(folder) + '/' : ''}${escapeHtml(fileName)} → 已提取`, 'tm-log-success');
      } else if (action === 'delete') {
        appendExtractLog(`🗑️ ${folder ? '📁 ' + escapeHtml(folder) + '/' : ''}${escapeHtml(fileName)} → 已删除`, 'tm-log-skip');
      } else if (action === 'error') {
        appendExtractLog(`❌ ${escapeHtml(fileName)} (失败)`, 'tm-log-error');
      }
    });

    try {
      const result = await window.electronAPI.extractExecute({ dir, strategy, params, deleteEmptyFolders: deleteEmpty, renameStrategy, deleteRemaining, previewList: state.extractPreviewResult });
      if (state.removeExtractProgressListener) {
        state.removeExtractProgressListener();
        state.removeExtractProgressListener = null;
      }

      if (result.success) {
        dom.feProgressBar.style.width = '100%';
        dom.feProgressPercent.textContent = '100%';
        let msg = `提取完成！移动 ${result.moved} 个文件`;
        if (result.deletedFolders > 0) {
          msg += `，删除 ${result.deletedFolders} 个空文件夹`;
        }
        appendExtractLog(msg, 'tm-log-success');
        showToast(msg, 'success', 4000);
      } else {
        appendExtractLog(`完成：${result.moved} 成功，${result.errors.length} 失败`, 'tm-log-warn');
        showToast(`提取 ${result.moved} 个成功，${result.errors.length} 个失败`, 'error', 5000);
      }

      state.extractPreviewResult = null;
      dom.fePreviewSection.style.display = 'none';
    } catch (err) {
      if (state.removeExtractProgressListener) {
        state.removeExtractProgressListener();
        state.removeExtractProgressListener = null;
      }
      appendExtractLog('提取出错: ' + err.message, 'tm-log-error');
      showToast('提取出错: ' + err.message, 'error', 5000);
    } finally {
      state.isExtractExecuting = false;
      updateExtractButtons();
    }
  }

  async function openCleanOrExtractDir(type) {
    const dirEl = type === 'clean' ? dom.ncDir : dom.feDir;
    const dir = dirEl.value.trim();
    if (!dir) {
      showToast('请先选择目录', 'info');
      return;
    }
    await window.electronAPI.openPath(dir);
  }

  // ════════ 重复文件查找功能 ════════

  function updateDfButtons() {
    dom.dfScan.disabled = state.dfScanDirs.length === 0 || state.isDfDeleting;
  }

  function renderDfScanDirs() {
    if (state.dfScanDirs.length === 0) {
      dom.dfScanDirs.innerHTML = '<div class="fc-empty-hint">尚未添加扫描目录</div>';
      return;
    }
    dom.dfScanDirs.innerHTML = state.dfScanDirs
      .map(
        (dir, i) => `
        <div class="df-dir-item">
          <span class="df-dir-path" title="${escapeHtml(dir)}">📁 ${escapeHtml(dir)}</span>
          <button class="btn-remove df-remove-dir" data-index="${i}" title="移除">✕</button>
        </div>
      `
      )
      .join('');

    dom.dfScanDirs.querySelectorAll('.df-remove-dir').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = parseInt(btn.dataset.index, 10);
        state.dfScanDirs.splice(idx, 1);
        renderDfScanDirs();
        updateDfButtons();
        saveDfConfig();
      });
    });
  }

  function renderDfIgnoreDirs() {
    if (state.dfIgnoreDirs.length === 0) {
      dom.dfIgnoreDirs.innerHTML = '<div class="fc-empty-hint">无忽略目录</div>';
      return;
    }
    dom.dfIgnoreDirs.innerHTML = state.dfIgnoreDirs
      .map(
        (dir, i) => `
        <div class="df-ignore-item">
          <span class="df-ignore-name">${escapeHtml(dir)}</span>
          <button class="btn-remove df-remove-ignore" data-index="${i}" title="移除">✕</button>
        </div>
      `
      )
      .join('');

    dom.dfIgnoreDirs.querySelectorAll('.df-remove-ignore').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = parseInt(btn.dataset.index, 10);
        state.dfIgnoreDirs.splice(idx, 1);
        renderDfIgnoreDirs();
        saveDfConfig();
      });
    });
  }

function saveDfConfig() {
  if (dom.dfPersist && !dom.dfPersist.checked) return;
  window.electronAPI.setConfig('duplicateFinder', {
    lastScanDirs: state.dfScanDirs,
    ignoreDirs: state.dfIgnoreDirs,
    keepStrategy: state.dfKeepStrategy,
    lastIndexFiles: state.dfLoadedIndices,
    mergeWithIndex: state.dfMergeWithIndex,
    maintainIndex: state.dfMaintainIndex,
    lastTag: state.dfLastTag
  });
}

  async function dfAddScanDir() {
    const dir = await window.electronAPI.openDirectoryDialog({ title: '选择扫描目录' });
    if (dir) {
      if (state.dfScanDirs.includes(dir)) {
        showToast('该目录已添加', 'info');
        return;
      }
      state.dfScanDirs.push(dir);
      renderDfScanDirs();
      updateDfButtons();
      saveDfConfig();
    }
  }

  function dfAddIgnoreDir() {
    const text = dom.dfNewIgnore.value.trim();
    if (!text) {
      showToast('请输入目录名', 'error');
      return;
    }
    if (state.dfIgnoreDirs.includes(text)) {
      showToast('该忽略目录已存在', 'info');
      return;
    }
    state.dfIgnoreDirs.push(text);
    dom.dfNewIgnore.value = '';
    renderDfIgnoreDirs();
    saveDfConfig();
  }

  async function dfScan() {
    if (state.dfScanDirs.length === 0) {
      showToast('请至少添加一个扫描目录', 'error');
      return;
    }

    // 每次扫描都清空历史结果，确保是实时数据
    state.dfScanResult = null;
    dom.dfStats.style.display = 'none';
    dom.dfAutoBar.style.display = 'none';
    dom.dfResults.style.display = 'none';
    dom.dfGroupsList.innerHTML = '';
    dom.dfProgressSection.style.display = 'none';

    dom.dfScan.disabled = true;
    dom.dfScan.textContent = '🔍 扫描中...';

    try {
      const result = await window.electronAPI.duplicateScan({
        dirs: state.dfScanDirs,
        ignoreDirs: state.dfIgnoreDirs,
        keepStrategy: state.dfKeepStrategy,
        indexFiles: state.dfLoadedIndices,
        mergeWithIndex: state.dfMergeWithIndex
      });

      if (result.success) {
        state.dfScanResult = result;
        renderDfStats(result.stats);
        renderDfResults(result.groups, result.keepStrategy || state.dfKeepStrategy);

        const hasAutoDeletable = result.groups.some((g) => g.files.length > 1);
        dom.dfAutoBar.style.display = hasAutoDeletable ? 'flex' : 'none';
        const strategyLabels = {
          pathFirst: '路径优先',
          largest: '容量最大',
          smallest: '容量最小',
          medium: '容量适中'
        };
        const label = strategyLabels[result.keepStrategy || state.dfKeepStrategy] || '路径优先';
        if (dom.dfAutoHint) dom.dfAutoHint.textContent = `自动处理：按保留策略（${label}）标记，删除其余文件`;

        // 如果启用了「扫描时维护索引」，检查并提示创建/更新索引
        if (state.dfMaintainIndex) {
          await dfCheckMaintainIndex();
        }

        showToast(
          `扫描完成：${result.stats.duplicateGroups} 个重复组，${result.stats.diffSizeGroups} 个同名异大小组`,
          'info',
          4000
        );
      } else {
        showToast('扫描失败: ' + result.error, 'error', 5000);
      }
    } catch (err) {
      showToast('扫描出错: ' + err.message, 'error', 5000);
    } finally {
      dom.dfScan.textContent = '🔍 开始扫描';
      updateDfButtons();
    }
  }

  function renderDfStats(stats) {
    dom.dfStatTotal.textContent = stats.totalFiles;
    dom.dfStatDupGroups.textContent = stats.duplicateGroups;
    dom.dfStatDupFiles.textContent = stats.duplicateFiles;
    dom.dfStatDiffGroups.textContent = stats.diffSizeGroups;
    // 计算来自索引的文件数
    let indexFileCount = 0;
    if (state.dfScanResult && state.dfScanResult.groups) {
      for (const group of state.dfScanResult.groups) {
        for (const f of group.files) {
          if (f.source === 'index') indexFileCount++;
        }
      }
    }
    if (dom.dfStatIndex) dom.dfStatIndex.textContent = indexFileCount;
    dom.dfStats.style.display = 'flex';
  }

function renderDfResults(groups, keepStrategy) {
  // keepStrategy 仅用于日志/提示，实际的 keepIndex 已在 group 对象中
  void keepStrategy;
  if (groups.length === 0) {
      dom.dfGroupsList.innerHTML = '<div class="fc-empty-hint">未发现重复文件</div>';
    } else {
      dom.dfGroupsList.innerHTML = groups
        .map((group, gi) => {
          const badgeClass = group.duplicate ? 'df-badge-dup' : 'df-badge-diff';
          const badgeText = group.duplicate ? '重复' : '同名异大小';
          const keepIdx = typeof group.keepIndex === 'number' ? group.keepIndex : 0;
          const batchBtn = group.files.length > 1
            ? `<button class="btn btn-danger btn-sm df-group-del-batch" data-group-index="${gi}">🗑️ 按选择删除其余</button>`
            : '';
          return `
          <div class="df-group" data-group-index="${gi}">
            <div class="df-group-header">
              <span class="df-group-name" title="${escapeHtml(group.fileName)}">📄 ${escapeHtml(group.fileName)}</span>
              <span class="df-badge ${badgeClass}">${badgeText}</span>
              <span class="df-group-count">${group.files.length} 个</span>
              ${batchBtn}
            </div>
            <table class="df-file-table">
              <thead>
                <tr>
                  <th style="width:50px;">保留</th>
                  <th>文件位置</th>
                  <th style="width:80px;">来源</th>
                  <th style="width:100px;">大小</th>
                  <th style="width:80px;">操作</th>
                </tr>
              </thead>
              <tbody>
                ${group.files
                  .map(
                    (file, fi) => {
                      const sourceBadge = file.source === 'index'
                        ? `<span class="df-source-badge df-source-index" title="${escapeHtml(file.tag || file.diskId || '')}">📦 索引</span>`
                        : `<span class="df-source-badge df-source-drive">💾 本盘</span>`;
                      return `
                  <tr class="df-file-row${fi === keepIdx ? ' df-row-keep' : ''}" data-group="${gi}" data-file="${fi}" data-path="${escapeHtml(file.path)}">
                    <td class="df-file-keep">
                      <input type="radio" class="df-keep-radio" name="keep-${gi}" data-group="${gi}" data-file="${fi}" ${fi === keepIdx ? 'checked' : ''} title="标记此文件为保留" />
                      ${fi === keepIdx ? '<span class="df-keep-tag">保留</span>' : ''}
                    </td>
                    <td class="df-file-path" title="${escapeHtml(file.path)}">${escapeHtml(file.path)}</td>
                    <td class="df-file-source">${sourceBadge}</td>
                    <td class="df-file-size">${escapeHtml(file.sizeFormatted)}</td>
                    <td class="df-file-action">
                      ${fi === keepIdx ? '' : (file.source === 'index' ? '<span class="df-index-only-hint" title="索引来源文件无法直接删除">🔒</span>' : `<button class="btn btn-danger btn-sm df-del-btn" data-path="${escapeHtml(file.path)}">删除</button>`)}
                    </td>
                  </tr>
                `;
                    }
                  )
                  .join('')}
              </tbody>
            </table>
          </div>
        `;
        })
        .join('');

      // 绑定 radio 切换保留项
      dom.dfGroupsList.querySelectorAll('.df-keep-radio').forEach((radio) => {
        radio.addEventListener('change', () => {
          const gi = parseInt(radio.dataset.group, 10);
          const fi = parseInt(radio.dataset.file, 10);
          const group = state.dfScanResult.groups[gi];
          if (!group) return;
          group.keepIndex = fi; // 更新状态
          // 重新渲染该组
          rerenderDfGroup(gi);
        });
      });

      // 绑定单个删除按钮
      dom.dfGroupsList.querySelectorAll('.df-del-btn').forEach((btn) => {
        btn.addEventListener('click', async () => {
          const filePath = btn.dataset.path;
          const row = btn.closest('.df-file-row');
          const confirmed = await window.electronAPI.showMessageBox({
            title: '确认删除',
            message: '确认删除此文件？',
            detail: filePath
          });
          if (!confirmed) return;

          const result = await window.electronAPI.duplicateDelete({ filePath });
          if (result.success) {
            row.classList.add('df-row-deleted');
            row.innerHTML = '<td colspan="4" class="df-deleted-cell">✅ 已删除</td>';
            showToast('文件已删除', 'success');
          } else {
            showToast('删除失败: ' + result.error, 'error', 5000);
          }
        });
      });

      // 绑定组内批量删除按钮（按当前保留选择，删除其余）
      dom.dfGroupsList.querySelectorAll('.df-group-del-batch').forEach((btn) => {
        btn.addEventListener('click', async () => {
          const gi = parseInt(btn.dataset.groupIndex, 10);
          const group = state.dfScanResult.groups[gi];
          if (!group || group.files.length < 2) return;
          const keepIdx = typeof group.keepIndex === 'number' ? group.keepIndex : 0;
          const toDeletePaths = group.files
            .filter((_, fi) => fi !== keepIdx)
            .filter((f) => f.source !== 'index') // 索引来源文件无法直接删除
            .map((f) => ({ path: f.path, size: f.size }));
          const skippedIndex = group.files.filter((f, fi) => fi !== keepIdx && f.source === 'index');

          if (toDeletePaths.length === 0) {
            showToast('该组中除保留项外均为索引来源文件，无法直接删除', 'info');
            return;
          }

          const keepPath = group.files[keepIdx] ? group.files[keepIdx].path : '';
          const fileName = group.fileName;
          const confirmed = await window.electronAPI.showMessageBox({
            title: '确认批量删除',
            message: `确认保留所选文件，删除其余 ${toDeletePaths.length} 个文件？` + (skippedIndex.length > 0 ? `\n（跳过 ${skippedIndex.length} 个索引来源文件）` : ''),
            detail: `文件名: ${fileName}\n保留: ${keepPath}\n删除:\n${toDeletePaths.map((p) => '  ' + p.path).join('\n')}`
          });
          if (!confirmed) return;

          state.isDfDeleting = true;
          updateDfButtons();
          dom.dfProgressSection.style.display = 'block';
          dom.dfProgressLog.innerHTML = '';
          dom.dfProgressBar.style.width = '0%';
          dom.dfProgressPercent.textContent = '0%';

          appendDfLog(`开始删除 ${escapeHtml(fileName)} 的 ${toDeletePaths.length} 个副本...`, 'tm-log-info');

          if (state.removeDfProgressListener) state.removeDfProgressListener();
          state.removeDfProgressListener = window.electronAPI.onDuplicateProgress((data) => {
            const { filePath, action, processed, total } = data;
            if (typeof processed === 'number' && typeof total === 'number' && total > 0) {
              const percent = Math.round((processed / total) * 100);
              dom.dfProgressBar.style.width = percent + '%';
              dom.dfProgressPercent.textContent = percent + '%';
            }
            const f = (filePath || '').split(/[\\/]/).pop();
            if (action === 'delete') {
              appendDfLog(`🗑️ ${escapeHtml(f)} → 已删除`, 'tm-log-success');
            } else if (action === 'error') {
              appendDfLog(`❌ ${escapeHtml(f)} → 失败`, 'tm-log-error');
            }
          });

          try {
            const result = await window.electronAPI.duplicateDeleteBatch({ fileGroups: [toDeletePaths] });
            if (state.removeDfProgressListener) {
              state.removeDfProgressListener();
              state.removeDfProgressListener = null;
            }
            dom.dfProgressBar.style.width = '100%';
            dom.dfProgressPercent.textContent = '100%';
            if (result.errors.length === 0) {
              appendDfLog(`删除完成！共删除 ${result.deleted} 个文件`, 'tm-log-success');
              showToast(`删除完成：${result.deleted} 个文件`, 'success', 4000);
            } else {
              appendDfLog(`完成：${result.deleted} 成功，${result.errors.length} 失败`, 'tm-log-warn');
              showToast(`删除 ${result.deleted} 个成功，${result.errors.length} 个失败`, 'error', 5000);
            }
            appendDfLog('正在刷新扫描结果...', 'tm-log-info');
            await dfScan();
          } catch (err) {
            if (state.removeDfProgressListener) {
              state.removeDfProgressListener();
              state.removeDfProgressListener = null;
            }
            appendDfLog('删除出错: ' + escapeHtml(err.message), 'tm-log-error');
            showToast('删除出错: ' + err.message, 'error', 5000);
          } finally {
            state.isDfDeleting = false;
            updateDfButtons();
          }
        });
      });
    }
    dom.dfResults.style.display = 'block';
  }

  /**
   * 重新渲染单个分组（radio 切换后调用，只更新该组的 DOM）
   */
  function rerenderDfGroup(gi) {
    const group = state.dfScanResult.groups[gi];
    if (!group) return;
    const groupEl = dom.dfGroupsList.querySelector(`.df-group[data-group-index="${gi}"]`);
    if (!groupEl) return;
    const keepIdx = typeof group.keepIndex === 'number' ? group.keepIndex : 0;

    const tbody = groupEl.querySelector('tbody');
    if (tbody) {
      tbody.innerHTML = group.files
        .map(
          (file, fi) => {
            const sourceBadge = file.source === 'index'
              ? `<span class="df-source-badge df-source-index" title="${escapeHtml(file.tag || file.diskId || '')}">📦 索引</span>`
              : `<span class="df-source-badge df-source-drive">💾 本盘</span>`;
            return `
        <tr class="df-file-row${fi === keepIdx ? ' df-row-keep' : ''}" data-group="${gi}" data-file="${fi}" data-path="${escapeHtml(file.path)}">
          <td class="df-file-keep">
            <input type="radio" class="df-keep-radio" name="keep-${gi}" data-group="${gi}" data-file="${fi}" ${fi === keepIdx ? 'checked' : ''} title="标记此文件为保留" />
            ${fi === keepIdx ? '<span class="df-keep-tag">保留</span>' : ''}
          </td>
          <td class="df-file-path" title="${escapeHtml(file.path)}">${escapeHtml(file.path)}</td>
          <td class="df-file-source">${sourceBadge}</td>
          <td class="df-file-size">${escapeHtml(file.sizeFormatted)}</td>
          <td class="df-file-action">
            ${fi === keepIdx ? '' : (file.source === 'index' ? '<span class="df-index-only-hint" title="索引来源文件无法直接删除">🔒</span>' : `<button class="btn btn-danger btn-sm df-del-btn" data-path="${escapeHtml(file.path)}">删除</button>`)}
          </td>
        </tr>
      `
          }
        )
        .join('');
    }

    // 重新绑定该组的 radio 事件
    groupEl.querySelectorAll('.df-keep-radio').forEach((radio) => {
      radio.addEventListener('change', () => {
        const fgi = parseInt(radio.dataset.group, 10);
        const ffi = parseInt(radio.dataset.file, 10);
        const g = state.dfScanResult.groups[fgi];
        if (!g) return;
        g.keepIndex = ffi;
        rerenderDfGroup(fgi);
      });
    });

    // 重新绑定该组的单个删除按钮
    groupEl.querySelectorAll('.df-del-btn').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const filePath = btn.dataset.path;
        const row = btn.closest('.df-file-row');
        const confirmed = await window.electronAPI.showMessageBox({
          title: '确认删除',
          message: '确认删除此文件？',
          detail: filePath
        });
        if (!confirmed) return;

        const result = await window.electronAPI.duplicateDelete({ filePath });
        if (result.success) {
          row.classList.add('df-row-deleted');
          row.innerHTML = '<td colspan="4" class="df-deleted-cell">✅ 已删除</td>';
          showToast('文件已删除', 'success');
        } else {
          showToast('删除失败: ' + result.error, 'error', 5000);
        }
      });
    });
  }

  function appendDfLog(html, className) {
    const line = document.createElement('div');
    line.className = 'tm-log-line' + (className ? ' ' + className : '');
    line.innerHTML = html;
    dom.dfProgressLog.appendChild(line);
    dom.dfProgressLog.scrollTop = dom.dfProgressLog.scrollHeight;
  }

  /**
   * 根据保留策略在前端重新计算每组的 keepIndex
   * 用于策略切换后无需重新扫描即可更新保留标记
   */
  function recomputeKeepIndices(groups, strategy) {
    for (const group of groups) {
      if (!group.files || group.files.length === 0) continue;
      group.keepIndex = computeKeepIndexFrontend(group.files, strategy);
    }
  }

  /**
   * 前端版保留策略计算（与后端 computeKeepIndex 逻辑一致）
   */
  function computeKeepIndexFrontend(files, strategy) {
    if (!files || files.length === 0) return -1;
    if (files.length === 1) return 0;

    switch (strategy) {
      case 'largest':
        return files.reduce(
          (bestIdx, f, i) => (f.size > files[bestIdx].size ? i : bestIdx),
          0
        );

      case 'smallest':
        return files.reduce(
          (bestIdx, f, i) => (f.size < files[bestIdx].size ? i : bestIdx),
          0
        );

      case 'medium': {
        const sortedIndices = files
          .map((f, i) => ({ idx: i, size: f.size }))
          .sort((a, b) => a.size - b.size);
        const midPos = Math.floor((sortedIndices.length - 1) / 2);
        return sortedIndices[midPos].idx;
      }

      case 'pathFirst':
      default:
        return files.reduce(
          (bestIdx, f, i) => (f.path.localeCompare(files[bestIdx].path, 'zh') < 0 ? i : bestIdx),
          0
        );
    }
  }

  async function dfAutoDelete() {
    if (state.isDfDeleting) return;
    if (!state.dfScanResult) {
      showToast('请先扫描', 'error');
      return;
    }

    // 收集所有可批量处理的组（duplicate=true 且 files.length > 1），
    // 按保留策略排除保留项，其余本地文件删除。
    // 同名异大小（duplicate=false）不纳入自动删除，需手动确认。
    const groupsToDelete = [];
    let totalToDelete = 0;
    for (const group of state.dfScanResult.groups) {
      if (group.duplicate && group.files.length > 1) {
        const keepIdx = typeof group.keepIndex === 'number' ? group.keepIndex : 0;
        // 删除保留项之外的本地文件（索引来源文件无法删除，自动跳过）
        const toDelete = group.files
          .filter((_, fi) => fi !== keepIdx)
          .filter((f) => f.source !== 'index')
          .map((f) => ({ path: f.path, size: f.size }));
        if (toDelete.length > 0) {
          groupsToDelete.push(toDelete);
          totalToDelete += toDelete.length;
        }
      }
    }

    if (totalToDelete === 0) {
      showToast('没有可批量删除的文件', 'info');
      return;
    }

    const confirmed = await window.electronAPI.showMessageBox({
      title: '确认自动删除',
      message: `将自动删除 ${totalToDelete} 个文件`,
      detail: '每组按保留策略标记的文件将被保留，删除其余本地文件。\n仅处理完全重复的文件（同名同大小），同名异大小的文件需手动处理。\n索引来源的文件（其他硬盘）无法删除，将自动跳过。'
    });
    if (!confirmed) return;

    state.isDfDeleting = true;
    updateDfButtons();
    dom.dfProgressSection.style.display = 'block';
    dom.dfProgressLog.innerHTML = '';
    dom.dfProgressBar.style.width = '0%';
    dom.dfProgressPercent.textContent = '0%';

    appendDfLog(`开始自动删除 ${totalToDelete} 个重复文件...`, 'tm-log-info');

    if (state.removeDfProgressListener) state.removeDfProgressListener();
    state.removeDfProgressListener = window.electronAPI.onDuplicateProgress((data) => {
      const { filePath, action, processed, total } = data;
      if (typeof processed === 'number' && typeof total === 'number' && total > 0) {
        const percent = Math.round((processed / total) * 100);
        dom.dfProgressBar.style.width = percent + '%';
        dom.dfProgressPercent.textContent = percent + '%';
      }
      const fileName = filePath.split(/[\\/]/).pop();
      if (action === 'delete') {
        appendDfLog(`🗑️ ${escapeHtml(fileName)} → 已删除`, 'tm-log-success');
      } else if (action === 'error') {
        appendDfLog(`❌ ${escapeHtml(fileName)} → 失败`, 'tm-log-error');
      }
    });

    try {
      const result = await window.electronAPI.duplicateDeleteBatch({ fileGroups: groupsToDelete });
      if (state.removeDfProgressListener) {
        state.removeDfProgressListener();
        state.removeDfProgressListener = null;
      }

      dom.dfProgressBar.style.width = '100%';
      dom.dfProgressPercent.textContent = '100%';

      if (result.errors.length === 0) {
        appendDfLog(`自动删除完成！共删除 ${result.deleted} 个文件`, 'tm-log-success');
        showToast(`自动删除完成：${result.deleted} 个文件`, 'success', 4000);
      } else {
        appendDfLog(`完成：${result.deleted} 成功，${result.errors.length} 失败`, 'tm-log-warn');
        showToast(`删除 ${result.deleted} 个成功，${result.errors.length} 个失败`, 'error', 5000);
      }

      // 重新扫描刷新结果
      appendDfLog('正在刷新扫描结果...', 'tm-log-info');
      await dfScan();
    } catch (err) {
      if (state.removeDfProgressListener) {
        state.removeDfProgressListener();
        state.removeDfProgressListener = null;
      }
      appendDfLog('删除出错: ' + err.message, 'tm-log-error');
      showToast('删除出错: ' + err.message, 'error', 5000);
    } finally {
      state.isDfDeleting = false;
      updateDfButtons();
    }
  }

  // ════════ 文件索引功能 ════════

  /**
   * 渲染已加载的索引文件列表
   * 异步加载每个索引的 tag 信息并展示
   */
  async function renderLoadedIndices() {
    if (state.dfLoadedIndices.length === 0) {
      dom.dfIndexLoaded.innerHTML = '<div class="fc-empty-hint">未加载任何索引文件</div>';
      return;
    }

    // 先渲染基本列表，再逐个加载 tag 信息
    dom.dfIndexLoaded.innerHTML = state.dfLoadedIndices
      .map(
        (idxPath, i) => {
          const fileName = idxPath.split(/[\\/]/).pop();
          return `
        <div class="df-index-item" data-index="${i}" data-path="${escapeHtml(idxPath)}">
          <span class="df-index-icon">📦</span>
          <span class="df-index-name" title="${escapeHtml(idxPath)}">${escapeHtml(fileName)}</span>
          <span class="df-index-tag-badge df-index-tag-loading" id="df-index-tag-${i}">加载中...</span>
          <button class="btn btn-text btn-sm df-edit-tag-btn" data-index="${i}" data-path="${escapeHtml(idxPath)}" title="编辑标签">✏️</button>
          <button class="btn-remove df-remove-index" data-index="${i}" title="移除">✕</button>
        </div>
      `;
        }
      )
      .join('');

    // 逐个加载 tag
    for (let i = 0; i < state.dfLoadedIndices.length; i++) {
      const idxPath = state.dfLoadedIndices[i];
      const tagEl = document.getElementById(`df-index-tag-${i}`);
      if (!tagEl) continue;
      try {
        const result = await window.electronAPI.loadIndex({ filePath: idxPath });
        if (result.success && result.data) {
          const tag = result.data.tag || '';
          if (tag) {
            tagEl.textContent = tag;
            tagEl.className = 'df-index-tag-badge';
            tagEl.title = `标签: ${tag}`;
          } else {
            tagEl.textContent = '未命名';
            tagEl.className = 'df-index-tag-badge df-index-tag-empty';
            tagEl.title = '点击编辑设置标签';
          }
        } else {
          tagEl.textContent = '加载失败';
          tagEl.className = 'df-index-tag-badge df-index-tag-error';
        }
      } catch (e) {
        tagEl.textContent = '加载失败';
        tagEl.className = 'df-index-tag-badge df-index-tag-error';
      }
    }

    // 绑定移除按钮
    dom.dfIndexLoaded.querySelectorAll('.df-remove-index').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = parseInt(btn.dataset.index, 10);
        state.dfLoadedIndices.splice(idx, 1);
        renderLoadedIndices();
        saveDfConfig();
        showToast('已移除索引文件', 'info');
      });
    });

    // 绑定编辑标签按钮
    dom.dfIndexLoaded.querySelectorAll('.df-edit-tag-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = parseInt(btn.dataset.index, 10);
        const idxPath = btn.dataset.path;
        dfEditIndexTag(idx, idxPath);
      });
    });
  }

  /**
   * 内联编辑索引标签
   * 将指定索引项的 tag badge 替换为输入框，用户输入后回车/失焦保存，Esc 取消
   * @param {number} index - 索引在 dfLoadedIndices 中的位置
   * @param {string} idxPath - 索引文件路径
   */
  async function dfEditIndexTag(index, idxPath) {
    const tagEl = document.getElementById(`df-index-tag-${index}`);
    if (!tagEl) return;

    // 获取当前 tag
    let currentTag = '';
    try {
      const result = await window.electronAPI.loadIndex({ filePath: idxPath });
      if (result.success && result.data) {
        currentTag = result.data.tag || '';
      }
    } catch (e) {
      // 忽略
    }

    // 替换为内联输入框
    const input = document.createElement('input');
    input.type = 'text';
    input.className = 'df-index-tag-input';
    input.value = currentTag;
    input.placeholder = '输入标签';
    input.maxLength = 50;

    const parent = tagEl.parentElement;
    parent.replaceChild(input, tagEl);
    input.focus();
    input.select();

    let saved = false;

    async function saveTag() {
      if (saved) return;
      saved = true;
      const newTag = input.value.trim();

      // 如果值没变，直接恢复显示
      if (newTag === currentTag) {
        renderLoadedIndices();
        return;
      }

      try {
        const result = await window.electronAPI.updateIndexTag({ filePath: idxPath, newTag });
        if (result.success) {
          showToast('标签已更新', 'success');
        } else {
          showToast('更新标签失败: ' + result.error, 'error', 5000);
        }
      } catch (e) {
        showToast('更新标签出错: ' + e.message, 'error', 5000);
      }
      renderLoadedIndices();
    }

    function cancelEdit() {
      if (saved) return;
      saved = true;
      renderLoadedIndices();
    }

    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        saveTag();
      } else if (e.key === 'Escape') {
        e.preventDefault();
        cancelEdit();
      }
    });
    input.addEventListener('blur', () => {
      // 失焦时保存（延迟以避免与 keydown 冲突）
      setTimeout(() => {
        if (!saved) saveTag();
      }, 100);
    });
  }

  /**
   * 加载索引文件（通过文件选择对话框）
   */
  async function dfIndexAdd() {
    const filePaths = await window.electronAPI.selectIndexFiles();
    if (!filePaths || filePaths.length === 0) return;

    let added = 0;
    for (const fp of filePaths) {
      if (state.dfLoadedIndices.includes(fp)) continue;
      // 验证文件可加载
      const result = await window.electronAPI.loadIndex({ filePath: fp });
      if (result.success) {
        state.dfLoadedIndices.push(fp);
        added++;
      } else {
        showToast(`加载失败: ${result.error}`, 'error', 5000);
      }
    }
    if (added > 0) {
      renderLoadedIndices();
      saveDfConfig();
      showToast(`已加载 ${added} 个索引文件`, 'success');
    }
  }

  /**
   * 列出 config 目录下的默认索引文件
   */
  async function dfIndexListDefault() {
    const result = await window.electronAPI.listIndexFiles({});
    if (!result.success) {
      showToast('列出索引文件失败: ' + result.error, 'error', 5000);
      return;
    }
    if (!result.files || result.files.length === 0) {
      showToast(`config 目录下暂无 .fidx 索引文件\n路径: ${result.configDir}`, 'info', 4000);
      return;
    }

    // 逐个加载未已加载的索引
    let added = 0;
    for (const f of result.files) {
      if (state.dfLoadedIndices.includes(f.filePath)) continue;
      const loadResult = await window.electronAPI.loadIndex({ filePath: f.filePath });
      if (loadResult.success) {
        state.dfLoadedIndices.push(f.filePath);
        added++;
      }
    }
    if (added > 0) {
      renderLoadedIndices();
      saveDfConfig();
      showToast(`已加载 ${added} 个索引文件（共 ${result.files.length} 个）`, 'success');
    } else {
      showToast(`所有 ${result.files.length} 个索引文件已加载`, 'info');
    }
  }

  /**
   * 显示创建索引表单
   */
  function dfIndexShowForm() {
    if (state.dfScanDirs.length === 0) {
      showToast('请先添加扫描目录', 'error');
      return;
    }
    // 恢复上次标签
    if (dom.dfIndexTag) dom.dfIndexTag.value = state.dfLastTag || '';
    if (dom.dfIndexPath) dom.dfIndexPath.value = '';
    dom.dfIndexForm.style.display = 'block';
  }

  /**
   * 隐藏创建索引表单
   */
  function dfIndexHideForm() {
    dom.dfIndexForm.style.display = 'none';
  }

  /**
   * 选择保存路径
   */
  async function dfIndexBrowsePath() {
    const dir = await window.electronAPI.selectIndexSavePath();
    if (dir) {
      dom.dfIndexPath.value = dir;
    }
  }

  /**
   * 保存当前盘的索引
   */
  async function dfIndexSave() {
    if (state.dfScanDirs.length === 0) {
      showToast('请先添加扫描目录', 'error');
      return;
    }

    const tag = dom.dfIndexTag.value.trim();
    const customDir = dom.dfIndexPath.value.trim();

    dom.dfIndexSave.disabled = true;
    dom.dfIndexSave.textContent = '保存中...';

    try {
      // 1. 获取磁盘唯一标识
      const diskResult = await window.electronAPI.getDiskId({
        scanDir: state.dfScanDirs[0]
      });

      if (!diskResult.success) {
        showToast('获取磁盘标识失败: ' + diskResult.error + '\n将使用 unknown 作为磁盘ID', 'error', 5000);
      }

      const diskId = diskResult.success ? diskResult.diskId : 'unknown';

      // 2. 保存索引
      const saveResult = await window.electronAPI.saveIndex({
        scanDirs: state.dfScanDirs,
        ignoreDirs: state.dfIgnoreDirs,
        tag,
        diskId,
        filePath: customDir || undefined
      });

      if (saveResult.success) {
        state.dfLastTag = tag;
        saveDfConfig();
        showToast(`索引已保存：${saveResult.fileCount} 个文件`, 'success', 4000);
        dfIndexHideForm();

        // 询问是否立即加载该索引
        if (!state.dfLoadedIndices.includes(saveResult.filePath)) {
          state.dfLoadedIndices.push(saveResult.filePath);
          renderLoadedIndices();
          saveDfConfig();
        }
      } else {
        showToast('保存失败: ' + saveResult.error, 'error', 5000);
      }
    } catch (err) {
      showToast('保存出错: ' + err.message, 'error', 5000);
    } finally {
      dom.dfIndexSave.disabled = false;
      dom.dfIndexSave.textContent = '💾 保存索引';
    }
  }

  /**
   * 扫描时自动维护索引
   * - 获取当前盘的 diskId
   * - 在已加载的索引中查找 diskId 匹配的
   *   - 找到 → 比较差异，有差异则弹框询问是否更新
   *   - 没找到 → 弹框询问是否创建索引
   * - 新创建的索引自动加载到当前使用索引列表
   */
  async function dfCheckMaintainIndex() {
    if (!state.dfScanDirs || state.dfScanDirs.length === 0) return;

    // 扫描目录必须实际存在（移动硬盘拔掉、路径指向不存在的目录等情况下不提示索引操作）
    const firstDir = state.dfScanDirs[0];
    if (!firstDir || !await window.electronAPI.pathExists(firstDir)) return;

    // 获取当前盘的 diskId
    const diskResult = await window.electronAPI.getDiskId({
      scanDir: state.dfScanDirs[0]
    });
    if (!diskResult.success) return;

    const currentDiskId = diskResult.diskId;

    // 在已加载的索引中查找 diskId 匹配的
    let matchedIndex = null;
    let matchedIndexPath = null;
    for (const idxPath of state.dfLoadedIndices) {
      const loadResult = await window.electronAPI.loadIndex({ filePath: idxPath });
      if (!loadResult.success) continue;
      if (loadResult.data.diskId === currentDiskId) {
        matchedIndex = loadResult.data;
        matchedIndexPath = idxPath;
        break;
      }
    }

    if (matchedIndex && matchedIndexPath) {
      // ── 已有索引 → 检查差异，有差异则询问是否更新 ──
      const compareResult = await window.electronAPI.compareWithIndex({
        scanDirs: state.dfScanDirs,
        ignoreDirs: state.dfIgnoreDirs,
        indexFilePath: matchedIndexPath
      });

      if (compareResult.success && !compareResult.diff.isConsistent) {
        const diff = compareResult.diff;
        const tagLabel = matchedIndex.tag || '未命名';
        console.log('[dfCheckMaintainIndex] 差异详情:', {
          indexFile: matchedIndexPath,
          added: diff.added.length,
          removed: diff.removed.length,
          changed: diff.changed.length,
          addedPaths: diff.added.map(f => f.path).slice(0, 5),
          removedPaths: diff.removed.map(f => f.path).slice(0, 5)
        });
        const msg = `检测到索引「${tagLabel}」与当前盘存在差异：\n` +
          `新增 ${diff.added.length} 个文件\n` +
          `缺失 ${diff.removed.length} 个文件\n` +
          `变化 ${diff.changed.length} 个文件\n\n` +
          `是否更新该索引文件？`;

        const confirmed = await window.electronAPI.showMessageBox({
          title: '索引更新提示',
          message: msg,
          detail: `索引文件: ${matchedIndexPath}`,
          buttons: ['更新索引', '取消']
        });

        if (confirmed === 0) {
          const updateResult = await window.electronAPI.updateIndex({
            filePath: matchedIndexPath,
            scanDirs: state.dfScanDirs,
            ignoreDirs: state.dfIgnoreDirs
          });
          if (updateResult.success) {
            showToast(`索引「${tagLabel}」已更新`, 'success');
            renderLoadedIndices();
            // 更新后立即重新比较验证，如果仍有差异则记录日志
            const recheck = await window.electronAPI.compareWithIndex({
              scanDirs: state.dfScanDirs,
              ignoreDirs: state.dfIgnoreDirs,
              indexFilePath: matchedIndexPath
            });
            if (recheck.success && !recheck.diff.isConsistent) {
              console.error('[dfCheckMaintainIndex] 更新后仍有差异:', {
                added: recheck.diff.added.map(f => f.path).slice(0, 5),
                removed: recheck.diff.removed.map(f => f.path).slice(0, 5),
                changed: recheck.diff.changed.map(f => ({ current: f.current.path, indexed: f.indexed.path })).slice(0, 5)
              });
            }
          } else {
            showToast('更新索引失败: ' + updateResult.error, 'error', 5000);
          }
        }
      }
    } else {
      // ── 没有匹配的索引 → 询问是否创建 ──
      const confirmed = await window.electronAPI.showMessageBox({
        title: '创建索引提示',
        message: '当前盘尚未创建索引文件。\n是否为当前盘创建索引？\n\n创建后可与其他盘的索引进行跨盘去重。',
        buttons: ['创建索引', '取消']
      });

      if (confirmed === 0) {
        // 使用上次的标签（如果有）
        const tag = state.dfLastTag || '';
        const saveResult = await window.electronAPI.saveIndex({
          scanDirs: state.dfScanDirs,
          ignoreDirs: state.dfIgnoreDirs,
          tag,
          diskId: currentDiskId
        });

        if (saveResult.success) {
          state.dfLastTag = tag;
          // 新创建的索引自动加载到当前使用索引列表
          if (!state.dfLoadedIndices.includes(saveResult.filePath)) {
            state.dfLoadedIndices.push(saveResult.filePath);
            renderLoadedIndices();
            saveDfConfig();
          }
          showToast(`索引已创建：${saveResult.fileCount} 个文件`, 'success', 4000);
        } else {
          showToast('创建索引失败: ' + saveResult.error, 'error', 5000);
        }
      }
    }
  }

  // ════════ 快捷键 ════════

  function initShortcuts() {
    document.addEventListener('keydown', (e) => {
      const ctrlOrCmd = e.ctrlKey || e.metaKey;

      if (ctrlOrCmd && e.key === 'o') {
        e.preventDefault();
        handleSelectFiles();
      }

      if (ctrlOrCmd && e.key === 'Enter') {
        e.preventDefault();
        if (!dom.btnMerge.disabled) startMerge();
      }
    });
  }

  async function handleSelectFiles() {
    const filePaths = await window.electronAPI.openFileDialog();
    if (filePaths && filePaths.length > 0) {
      await addFiles(filePaths);
    }
  }

  // ════════ 初始化 ════════

  async function init() {
    // 加载配置
    state.config = await window.electronAPI.getConfig();

    // 初始化侧边栏
    initSidebar();

    // 恢复上次打开的功能页
    if (state.config.ui.lastFeature) {
      switchFeature(state.config.ui.lastFeature);
    }

    // ── 加载「记住设置」checkbox 状态 ──
    const persistMap = [
      { el: dom.mergePersist, section: 'output', cfg: state.config.output },
      { el: dom.fcPersist, section: 'folderCreator', cfg: state.config.folderCreator },
      { el: dom.tmPersist, section: 'thunderMover', cfg: state.config.thunderMover },
      { el: dom.ncPersist, section: 'fileCleaner', cfg: state.config.fileCleaner },
      { el: dom.fePersist, section: 'fileCleaner', cfg: state.config.fileCleaner },
      { el: dom.dfPersist, section: 'duplicateFinder', cfg: state.config.duplicateFinder }
    ];
    persistMap.forEach(({ el, section, cfg }) => {
      if (el && cfg) {
        el.checked = cfg.persistSettings !== false;
        el.addEventListener('change', () => {
          window.electronAPI.setConfig(section, { persistSettings: el.checked });
          // ncPersist 和 fePersist 共用 fileCleaner.persistSettings，保持同步
          if (section === 'fileCleaner') {
            const peer = el === dom.ncPersist ? dom.fePersist : dom.ncPersist;
            if (peer) peer.checked = el.checked;
          }
        });
      }
    });

    // ── 视频合并页初始化 ──
    window.VideoUtil.initDragDrop({
      onFilesAdded: (filePaths) => addFiles(filePaths),
      onSelectFiles: handleSelectFiles
    });

    loadSettingsUI();
    initSettingsEvents();

    // 始终从 config 恢复上次输出目录（不管 checkbox 状态）
    if (state.config.output.lastPath) {
      dom.outputDir.value = state.config.output.lastPath;
    } else if (state.config.output.defaultPath) {
      dom.outputDir.value = state.config.output.defaultPath;
    }

    updateFormatSuffix();
    updateMergeButton();

    dom.btnBrowseOutput.addEventListener('click', browseOutputDir);
    dom.btnMerge.addEventListener('click', startMerge);
    dom.btnClearAll.addEventListener('click', clearFiles);
    dom.btnClearList.addEventListener('click', clearFiles);
    dom.outputName.addEventListener('input', () => {
      state.userEditedName = true;
      updateMergeButton();
    });
    dom.outputDir.addEventListener('change', updateMergeButton);
    dom.outputFormatRadios.forEach((radio) => {
      radio.addEventListener('change', () => {
        updateFormatSuffix();
        updateMergeButton();
      });
    });

    // ── 文件夹创建页初始化 ──
    // 恢复上次基础目录
    if (state.config.folderCreator && state.config.folderCreator.lastBaseDir) {
      dom.fcBaseDir.value = state.config.folderCreator.lastBaseDir;
    }
    if (state.config.folderCreator) {
      dom.fcCopyBat.checked = state.config.folderCreator.copyBat;
      // 恢复序号参数
      if (state.config.folderCreator.lastStart) dom.fcStart.value = state.config.folderCreator.lastStart;
      if (state.config.folderCreator.lastEnd) dom.fcEnd.value = state.config.folderCreator.lastEnd;
      if (state.config.folderCreator.lastStep) dom.fcStep.value = state.config.folderCreator.lastStep;
    }

    dom.fcBrowseBase.addEventListener('click', browseBaseDir);
    dom.fcStart.addEventListener('input', updateFolderPreview);
    dom.fcEnd.addEventListener('input', updateFolderPreview);
    dom.fcStep.addEventListener('input', updateFolderPreview);
    dom.fcCreate.addEventListener('click', startFolderCreation);
    dom.fcOpenDir.addEventListener('click', openBaseDir);

    // 初始预览
    updateFolderPreview();

    // ── 迅雷移动页初始化 ──
    // 恢复上次路径
    if (state.config.thunderMover) {
      if (state.config.thunderMover.lastSourceDir) {
        dom.tmSourceDir.value = state.config.thunderMover.lastSourceDir;
      }
      if (state.config.thunderMover.lastTargetDir) {
        dom.tmTargetDir.value = state.config.thunderMover.lastTargetDir;
      }
    }
    dom.tmBrowseSource.addEventListener('click', browseThunderSource);
    dom.tmBrowseTarget.addEventListener('click', browseThunderTarget);
    dom.tmScan.addEventListener('click', scanThunderDir);
    dom.tmMove.addEventListener('click', executeThunderMove);
    dom.tmOpenSource.addEventListener('click', () => openThunderDir('source'));
    dom.tmOpenTarget.addEventListener('click', () => openThunderDir('target'));
    updateThunderButtons();

    // ── 文件提取/名字清洗页初始化 ──
    initSubTabs();

    // 加载内置规则
    state.builtinRules = await window.electronAPI.getCleanRules();
    renderBuiltinRules();

    // 恢复配置
    if (state.config.fileCleaner) {
      const fc = state.config.fileCleaner;
      if (fc.lastCleanDir) dom.ncDir.value = fc.lastCleanDir;
      if (fc.lastExtractDir) dom.feDir.value = fc.lastExtractDir;
      state.customRules = fc.customRules || [];
      // 提取策略
      dom.feStrategyRadios.forEach((r) => {
        r.checked = r.value === (fc.extractStrategy || 'topN');
      });
      dom.feTopn.value = fc.extractTopN || 1;
      dom.feThreshold.value = fc.extractSizeThreshold || 100;
dom.feDeleteEmpty.checked = fc.deleteEmptyFolders !== false;
dom.feDeleteRemaining.checked = fc.deleteRemaining || false;
dom.feRenameRadios.forEach((r) => {
  r.checked = r.value === (fc.renameStrategy || 'parenthesis');
});
}
    renderCustomRules();
    updateStrategyUI();
    updateCleanButtons();
    updateExtractButtons();

    // 名字清洗事件
    dom.ncBrowse.addEventListener('click', browseCleanDir);
    dom.ncAddRule.addEventListener('click', addCustomRule);
    dom.ncNewRule.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') addCustomRule();
    });
    dom.ncToggleBuiltin.addEventListener('click', () => {
      const isHidden = dom.ncBuiltinList.style.display === 'none';
      dom.ncBuiltinList.style.display = isHidden ? 'block' : 'none';
      dom.ncToggleBuiltin.textContent = isHidden ? '收起' : `展开 (${state.builtinRules.length}条)`;
    });
    dom.ncPreview.addEventListener('click', previewClean);
    dom.ncExecute.addEventListener('click', executeClean);
    dom.ncOpenDir.addEventListener('click', () => openCleanOrExtractDir('clean'));

    // 文件提取事件
    dom.feBrowse.addEventListener('click', browseExtractDir);
    dom.feStrategyRadios.forEach((r) => r.addEventListener('change', updateStrategyUI));
    dom.fePreview.addEventListener('click', previewExtract);
    dom.feExecute.addEventListener('click', executeExtract);
    dom.feOpenDir.addEventListener('click', () => openCleanOrExtractDir('extract'));

    // ── 重复文件删除页初始化 ──
    if (state.config.duplicateFinder) {
      const df = state.config.duplicateFinder;
      state.dfScanDirs = df.lastScanDirs || [];
      state.dfIgnoreDirs = df.ignoreDirs || ['bin'];
      state.dfKeepStrategy = df.keepStrategy || 'pathFirst';
      state.dfLoadedIndices = df.lastIndexFiles || [];
      state.dfMergeWithIndex = df.mergeWithIndex !== false;
      state.dfMaintainIndex = df.maintainIndex === true;
      state.dfLastTag = df.lastTag || '';
    }
    renderDfScanDirs();
    renderDfIgnoreDirs();
    renderLoadedIndices();
    if (dom.dfKeepStrategy) {
      dom.dfKeepStrategy.value = state.dfKeepStrategy;
    }
    if (dom.dfMergeIndex) {
      dom.dfMergeIndex.checked = state.dfMergeWithIndex;
    }
    if (dom.dfMaintainIndex) {
      dom.dfMaintainIndex.checked = state.dfMaintainIndex;
    }
    updateDfButtons();

    dom.dfAddScanDir.addEventListener('click', dfAddScanDir);
    dom.dfAddIgnore.addEventListener('click', dfAddIgnoreDir);
    dom.dfNewIgnore.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') dfAddIgnoreDir();
    });
    if (dom.dfKeepStrategy) {
      dom.dfKeepStrategy.addEventListener('change', () => {
        state.dfKeepStrategy = dom.dfKeepStrategy.value;
        saveDfConfig();
        // 如果已经有扫描结果，用新策略重新计算 keepIndex
        if (state.dfScanResult && state.dfScanResult.groups) {
          recomputeKeepIndices(state.dfScanResult.groups, state.dfKeepStrategy);
          renderDfResults(state.dfScanResult.groups, state.dfKeepStrategy);
          const strategyLabels = {
            pathFirst: '路径优先',
            largest: '容量最大',
            smallest: '容量最小',
            medium: '容量适中'
          };
          const label = strategyLabels[state.dfKeepStrategy] || '路径优先';
          if (dom.dfAutoHint) dom.dfAutoHint.textContent = `自动处理：按保留策略（${label}）标记，删除其余文件`;
        }
      });
    }
    dom.dfScan.addEventListener('click', dfScan);
    dom.dfAutoDelete.addEventListener('click', dfAutoDelete);

    // 文件索引事件
    if (dom.dfIndexAdd) dom.dfIndexAdd.addEventListener('click', dfIndexAdd);
    if (dom.dfIndexListDefault) dom.dfIndexListDefault.addEventListener('click', dfIndexListDefault);
    if (dom.dfIndexCreate) dom.dfIndexCreate.addEventListener('click', dfIndexShowForm);
    if (dom.dfIndexBrowse) dom.dfIndexBrowse.addEventListener('click', dfIndexBrowsePath);
    if (dom.dfIndexSave) dom.dfIndexSave.addEventListener('click', dfIndexSave);
    if (dom.dfIndexCancel) dom.dfIndexCancel.addEventListener('click', dfIndexHideForm);
    if (dom.dfMergeIndex) {
      dom.dfMergeIndex.addEventListener('change', () => {
        state.dfMergeWithIndex = dom.dfMergeIndex.checked;
        saveDfConfig();
      });
    }
    if (dom.dfMaintainIndex) {
      dom.dfMaintainIndex.addEventListener('change', () => {
        state.dfMaintainIndex = dom.dfMaintainIndex.checked;
        saveDfConfig();
      });
    }

    // 初始化快捷键
    initShortcuts();

    // ── 加载版本信息 ──
    try {
      const versionInfo = await window.electronAPI.getVersion();
      const verEl = document.getElementById('about-version');
      const dateEl = document.getElementById('about-release-date');
      if (verEl) verEl.textContent = versionInfo.version || '—';
      if (dateEl) dateEl.textContent = versionInfo.releaseDate || '—';
    } catch (e) {
      console.warn('无法加载版本信息:', e);
    }

    // 渲染初始文件列表
    renderFileList();

    console.log('媒体工具箱已初始化');
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
