/**
 * 配置持久化模块
 * 负责读写 config.json，支持默认值合并、版本化迁移、恢复默认设置
 *
 * ═══════════════════════════════════════════════════════════
 * ⚠️ 重要：修改配置结构时必须同步更新 CONFIG_VERSION！
 * ═══════════════════════════════════════════════════════════
 *
 * 只要 DEFAULT_CONFIG 的结构发生变化，就必须做以下三件事：
 *
 *   1. CONFIG_VERSION +1
 *   2. 在 MIGRATIONS 中注册迁移函数（处理字段重命名/数据转换等）
 *   3. 更新 DEFAULT_CONFIG 为新结构
 *
 * 什么算「结构变更」（必须 +1）：
 *   - 新增分区（如新增 xxxMover）
 *   - 删除分区
 *   - 分区内新增字段
 *   - 分区内删除字段
 *   - 字段重命名
 *   - 字段类型变化
 *
 * 什么不算「结构变更」（无需 +1）：
 *   - 修改默认值（如把 lastPath 的默认 '' 改为 'D:/output'）
 *   - 修改注释
 *
 * 迁移机制：
 *   - loadConfig 时检测旧版本，自动执行迁移链（v0→v1→v2→...→当前）
 *   - 迁移前自动备份旧配置到 config.json.v{旧版本}.bak.json
 *   - mergeConfig 作为最终兜底，补齐新增字段、清理废弃字段
 *   - 忘记注册迁移函数也不怕：mergeConfig 会自动补齐新增字段、丢弃废弃字段
 *     （但字段重命名会丢数据，所以重命名必须写迁移函数）
 */

const { app } = require('electron');
const fs = require('fs');
const path = require('path');

/* ═══════════════════════════════════════
   当前配置版本号

   ⚠️⚠️⚠️⚠️⚠️⚠️⚠️⚠️⚠️⚠️⚠️⚠️⚠️⚠️⚠️⚠️⚠️⚠️⚠️⚠️⚠️⚠️⚠️⚠️
   ⚠️ 修改 DEFAULT_CONFIG 结构时，必须将此版本号 +1！
   ⚠️ 并在下方 MIGRATIONS 数组中添加对应的迁移函数！
   ⚠️ 忘记加版本号 = 旧用户配置不会触发迁移 = 数据可能丢失！
   ⚠️⚠️⚠️⚠️⚠️⚠️⚠️⚠️⚠️⚠️⚠️⚠️⚠️⚠️⚠️⚠️⚠️⚠️⚠️⚠️⚠️⚠️⚠️⚠️

   版本历史：
     v0 — 初始版本（无 configVersion 字段）
     v1 — 新增 thunderMover 分区
     v2 — 新增 fileCleaner 分区
     v3 — 新增 duplicateFinder 分区
   v4 — 新增 persistSettings 字段 + folderCreator 序号记忆
   v5 — fileCleaner 新增命名策略 + deleteRemaining
   v6 — duplicateFinder 新增 keepStrategy 字段
   v7 — duplicateFinder 新增文件索引功能 (lastIndexFiles, mergeWithIndex, lastTag)
   ═══════════════════════════════════════ */
const CONFIG_VERSION = 8;

/**
 * 默认配置
 *
 * ⚠️ 修改以下结构后必须同步操作：
 *    1. CONFIG_VERSION +1
 *    2. MIGRATIONS 添加迁移函数（字段重命名/删除时必须，新增字段可选）
 */
const DEFAULT_CONFIG = {
  configVersion: CONFIG_VERSION,
  output: {
    lastPath: '',
    defaultPath: '',
    rememberLastPath: true,
    autoOpenOutputDir: false,
    format: 'mp4',
    persistSettings: true
  },
  merge: {
    autoDeleteOriginal: false,
    defaultSortBy: 'name',
    supportedFormats: ['.mp4', '.avi', '.mov', '.mkv']
  },
  folderCreator: {
    lastBaseDir: '',
    lastStart: '',
    lastEnd: '',
    lastStep: '1',
    copyBat: true,
    persistSettings: true
  },
  thunderMover: {
    lastSourceDir: '',
    lastTargetDir: '',
    persistSettings: true
  },
  fileCleaner: {
    lastCleanDir: '',
    lastExtractDir: '',
    customRules: [],
    extractStrategy: 'topN',
    extractTopN: 1,
    extractSizeThreshold: 100,
    deleteEmptyFolders: true,
    deleteRemaining: false,
    renameStrategy: 'parenthesis',
    persistSettings: true
  },
  duplicateFinder: {
    lastScanDirs: [],
    ignoreDirs: ['bin'],
    keepStrategy: 'pathFirst',
    // ── 文件索引功能 ──
    lastIndexFiles: [],      // 上次加载的索引文件路径列表（持久化）
    mergeWithIndex: true,    // 扫描时是否合并已加载的索引文件进行跨盘去重
    maintainIndex: false,   // 扫描时是否自动维护当前盘的索引（检查/创建/更新）
    lastTag: '',             // 上次使用的索引标签
    persistSettings: true
  },
  ui: {
    lastFeature: 'merge',
    windowSize: { width: 900, height: 700 }
  }
};

/* ═══════════════════════════════════════
   迁移函数注册表

   ⚠️ 每次修改 DEFAULT_CONFIG 结构并 bump CONFIG_VERSION 后，
   ⚠️ 必须在此数组末尾添加对应的迁移函数！

   作用：将旧版本配置升级到新版本，处理需要精确迁移的场景：
     - 字段重命名（lastSourceDir → sourceDir）
     - 数据格式转换（string → array）
     - 分区重命名/合并/拆分

   新增字段可以不写迁移函数（mergeConfig 会自动补默认值），
   但字段重命名/删除/类型变更必须写，否则旧数据会丢失！

   函数签名: (config) => config  (原地修改并返回)
   ═══════════════════════════════════════ */
const MIGRATIONS = [
  {
    version: 1,
    description: '添加迅雷移动配置 (thunderMover)',
    migrate(config) {
      if (!config.thunderMover) {
        config.thunderMover = { lastSourceDir: '', lastTargetDir: '' };
      }
      return config;
    }
  },
  {
    version: 2,
    description: '添加文件提取/名字清洗配置 (fileCleaner)',
    migrate(config) {
      if (!config.fileCleaner) {
        config.fileCleaner = {
          lastCleanDir: '',
          lastExtractDir: '',
          customRules: [],
          extractStrategy: 'topN',
          extractTopN: 1,
          extractSizeThreshold: 100,
          deleteEmptyFolders: true
        };
      }
      return config;
    }
  },
  {
    version: 3,
    description: '添加重复文件查找配置 (duplicateFinder)',
    migrate(config) {
      if (!config.duplicateFinder) {
        config.duplicateFinder = {
          lastScanDirs: [],
          ignoreDirs: ['bin']
        };
      }
      return config;
    }
  },
  {
    version: 4,
    description: '新增 persistSettings 字段 + folderCreator 序号记忆',
    migrate(config) {
      const sections = ['output', 'folderCreator', 'thunderMover', 'fileCleaner', 'duplicateFinder'];
      for (const sec of sections) {
        if (config[sec] && config[sec].persistSettings === undefined) {
          config[sec].persistSettings = true;
        }
      }
      if (config.folderCreator) {
        if (config.folderCreator.lastStart === undefined) config.folderCreator.lastStart = '';
        if (config.folderCreator.lastEnd === undefined) config.folderCreator.lastEnd = '';
        if (config.folderCreator.lastStep === undefined) config.folderCreator.lastStep = '1';
      }
      return config;
    }
  },
  {
    version: 5,
    description: 'fileCleaner 新增命名策略 + deleteRemaining',
    migrate(config) {
      if (config.fileCleaner) {
        if (config.fileCleaner.deleteRemaining === undefined) config.fileCleaner.deleteRemaining = false;
        if (config.fileCleaner.renameStrategy === undefined) config.fileCleaner.renameStrategy = 'parenthesis';
      }
      return config;
    }
  },
  {
    version: 6,
    description: 'duplicateFinder 新增 keepStrategy 字段',
    migrate(config) {
      if (config.duplicateFinder && config.duplicateFinder.keepStrategy === undefined) {
        config.duplicateFinder.keepStrategy = 'pathFirst';
      }
      return config;
    }
  },
  {
    version: 7,
    description: 'duplicateFinder 新增文件索引功能 (lastIndexFiles, mergeWithIndex, lastTag)',
    migrate(config) {
      if (config.duplicateFinder) {
        if (config.duplicateFinder.lastIndexFiles === undefined) {
          config.duplicateFinder.lastIndexFiles = [];
        }
        if (config.duplicateFinder.mergeWithIndex === undefined) {
          config.duplicateFinder.mergeWithIndex = true;
        }
        if (config.duplicateFinder.lastTag === undefined) {
          config.duplicateFinder.lastTag = '';
        }
      }
      return config;
    }
  },
  {
    version: 8,
    description: 'duplicateFinder 新增 maintainIndex 字段',
    migrate(config) {
      if (config.duplicateFinder) {
        if (config.duplicateFinder.maintainIndex === undefined) {
          config.duplicateFinder.maintainIndex = false;
        }
      }
      return config;
    }
  }
];

/* ═══════════════════════════════════════
   路径相关
   ═══════════════════════════════════════ */

/**
 * 获取配置文件所在目录
 *
 * 策略：配置文件放在 exe 同级目录的 config 子目录中
 *   - Portable 版：通过 PORTABLE_EXECUTABLE_DIR 环境变量定位 exe 实际目录，
 *                  配置跟着 exe 走，删 exe + config 文件夹即清理干净
 *   - NSIS 安装版：配置在安装目录内，卸载时随安装目录一起删除
 *   - 开发模式：放在项目根目录的 config 文件夹
 *
 * 兜底：如果 exe 所在目录不可写（如安装在 C:\Program Files），
 *       回退到 Electron 标准 userData 目录
 *
 * 注意：Portable 版运行时会自解压到 %TEMP% 临时目录，app.getPath('exe')
 *       返回的是临时解压路径，关闭后即被清理。必须使用 PORTABLE_EXECUTABLE_DIR
 *       环境变量才能拿到 portable exe 的真实所在目录。
 */
function getConfigDir() {
  let configDir;

  if (app.isPackaged) {
    // Portable 版：PORTABLE_EXECUTABLE_DIR 指向 exe 实际所在目录
    // NSIS 安装版：使用 exe 所在目录（安装目录）
    let baseDir;
    if (process.env.PORTABLE_EXECUTABLE_DIR) {
      baseDir = process.env.PORTABLE_EXECUTABLE_DIR;
    } else {
      baseDir = path.dirname(app.getPath('exe'));
    }
    configDir = path.join(baseDir, 'config');

    // 测试目录是否可写
    try {
      if (!fs.existsSync(configDir)) {
        fs.mkdirSync(configDir, { recursive: true });
      }
      const testFile = path.join(configDir, '.write_test');
      fs.writeFileSync(testFile, 'test', 'utf-8');
      fs.unlinkSync(testFile);
    } catch (e) {
      // 不可写（如安装在 Program Files），回退到 userData
      console.warn('exe 同级目录不可写，回退到 userData:', e.message);
      configDir = path.join(app.getPath('userData'));
    }
  } else {
    // 开发模式：放在项目根目录的 config 文件夹
    configDir = path.join(__dirname, '..', '..', 'config');
  }

  return configDir;
}

/**
 * 获取配置文件路径
 */
function getConfigPath() {
  return path.join(getConfigDir(), 'config.json');
}

/* ═══════════════════════════════════════
   工具函数
   ═══════════════════════════════════════ */

/**
 * 深拷贝对象
 */
function deepClone(obj) {
  return JSON.parse(JSON.stringify(obj));
}

/**
 * 将用户配置与默认配置深度合并
 * - 以默认配置为骨架，用户值覆盖默认值
 * - 自动补齐新增字段（用户配置中缺少的）
 * - 自动丢弃废弃字段（默认配置中不存在的 key 不会出现在结果中）
 * - 数组类型：直接用用户值替换（不做逐元素合并）
 *
 * @param {object} defaultObj - 默认配置
 * @param {object} userObj - 用户配置
 * @returns {object} 合并后的配置
 */
function mergeConfig(defaultObj, userObj) {
  const result = deepClone(defaultObj);
  if (!userObj || typeof userObj !== 'object') return result;

  for (const key of Object.keys(defaultObj)) {
    if (key in userObj) {
      // null 值直接用默认值，不走递归合并
      if (userObj[key] === null) {
        continue;
      }
      if (
        typeof defaultObj[key] === 'object' &&
        defaultObj[key] !== null &&
        !Array.isArray(defaultObj[key]) &&
        typeof userObj[key] === 'object' &&
        userObj[key] !== null
      ) {
        // 递归合并嵌套对象
        result[key] = mergeConfig(defaultObj[key], userObj[key]);
      } else {
        // 基本类型或数组：直接用用户值
        result[key] = userObj[key];
      }
    }
    // 不在 defaultObj 中的 key（废弃字段）不会被遍历到 → 自动丢弃
  }
  return result;
}

/* ═══════════════════════════════════════
   迁移逻辑
   ═══════════════════════════════════════ */

/**
 * 执行配置迁移
 * 从 oldVersion 逐步执行迁移函数，直到 CONFIG_VERSION
 *
 * @param {object} config - 旧配置
 * @param {number} oldVersion - 旧版本号（不存在则为 0）
 * @returns {{ config: object, migrated: boolean, migrations: string[] }}
 */
function runMigrations(config, oldVersion) {
  const startVersion = oldVersion || 0;
  const appliedMigrations = [];

  if (startVersion >= CONFIG_VERSION) {
    return { config, migrated: false, migrations: [] };
  }

  let result = { ...config };

  // 按版本顺序执行迁移
  for (const migration of MIGRATIONS) {
    if (migration.version > startVersion) {
      try {
        result = migration.migrate(result);
        appliedMigrations.push(`v${migration.version}: ${migration.description}`);
      } catch (err) {
        console.error(`迁移到 v${migration.version} 失败:`, err);
        // 迁移失败也要继续，mergeConfig 会兜底补齐
      }
    }
  }

  // 标记新版本号
  result.configVersion = CONFIG_VERSION;

  return {
    config: result,
    migrated: appliedMigrations.length > 0,
    migrations: appliedMigrations
  };
}

/**
 * 备份旧配置文件
 * @param {string} configPath - 配置文件路径
 * @param {number} oldVersion - 旧版本号
 */
function backupConfig(configPath, oldVersion) {
  try {
    const backupPath = configPath.replace(
      '.json',
      `.v${oldVersion || 0}.bak.json`
    );
    if (fs.existsSync(configPath)) {
      fs.copyFileSync(configPath, backupPath);
      console.log(`配置已备份到: ${backupPath}`);
    }
  } catch (err) {
    console.warn('备份配置失败（不影响迁移）:', err.message);
  }
}

/* ═══════════════════════════════════════
   核心读写
   ═══════════════════════════════════════ */

/**
 * 读取配置文件
 *
 * 流程：
 *   1. 文件不存在 → 写入默认配置并返回
 *   2. 文件存在 → 解析 JSON
 *   3. 检查 configVersion，若低于当前版本：
 *      a. 备份旧配置
 *      b. 执行迁移链
 *      c. mergeConfig 补齐/清理字段
 *      d. 保存迁移后的配置
 *      e. 打印迁移日志
 *   4. 版本一致 → mergeConfig 后返回
 *
 * @returns {object} 配置对象
 */
function loadConfig() {
  const configPath = getConfigPath();
  const configDir = path.dirname(configPath);

  try {
    if (!fs.existsSync(configDir)) {
      fs.mkdirSync(configDir, { recursive: true });
    }

    // 文件不存在 → 写入默认配置
    if (!fs.existsSync(configPath)) {
      const defaultCfg = deepClone(DEFAULT_CONFIG);
      fs.writeFileSync(configPath, JSON.stringify(defaultCfg, null, 2), 'utf-8');
      return defaultCfg;
    }

    // 读取并解析
    const raw = fs.readFileSync(configPath, 'utf-8');
    const userConfig = JSON.parse(raw);

    // 检查版本号
    const oldVersion = userConfig.configVersion || 0;

    if (oldVersion < CONFIG_VERSION) {
      // 需要迁移
      console.log(`检测到旧配置版本 v${oldVersion}，当前版本 v${CONFIG_VERSION}，开始迁移...`);

      // 1. 备份旧配置
      backupConfig(configPath, oldVersion);

      // 2. 执行迁移链
      const { config: migratedConfig, migrations } = runMigrations(userConfig, oldVersion);

      // 3. mergeConfig 补齐新增字段、清理废弃字段
      const finalConfig = mergeConfig(DEFAULT_CONFIG, migratedConfig);
      finalConfig.configVersion = CONFIG_VERSION;

      // 4. 保存迁移后的配置
      fs.writeFileSync(configPath, JSON.stringify(finalConfig, null, 2), 'utf-8');

      // 5. 打印迁移日志
      if (migrations.length > 0) {
        console.log('配置迁移完成，已应用以下迁移:');
        migrations.forEach((m) => console.log(`  ✓ ${m}`));
      }
      console.log(`配置已从 v${oldVersion} 升级到 v${CONFIG_VERSION}`);

      return finalConfig;
    }

    // 版本一致，正常合并（补齐可能遗漏的字段）
    const merged = mergeConfig(DEFAULT_CONFIG, userConfig);
    merged.configVersion = CONFIG_VERSION;
    return merged;
  } catch (err) {
    console.error('读取配置失败，使用默认配置:', err);
    return deepClone(DEFAULT_CONFIG);
  }
}

/**
 * 保存配置到文件
 * @param {object} config - 配置对象
 */
function saveConfig(config) {
  const configPath = getConfigPath();
  const configDir = path.dirname(configPath);

  try {
    if (!fs.existsSync(configDir)) {
      fs.mkdirSync(configDir, { recursive: true });
    }
    // 确保版本号始终是最新的
    config.configVersion = CONFIG_VERSION;
    fs.writeFileSync(configPath, JSON.stringify(config, null, 2), 'utf-8');
  } catch (err) {
    console.error('保存配置失败:', err);
  }
}

/**
 * 获取默认配置（深拷贝）
 * @returns {object} 默认配置
 */
function getDefaultConfig() {
  return deepClone(DEFAULT_CONFIG);
}

/**
 * 更新配置中的部分字段（浅层合并到对应分区）
 * @param {object} config - 当前完整配置
 * @param {string} section - 分区名 (output / merge / ui 等)
 * @param {object} patch - 要更新的字段
 * @returns {object} 更新后的完整配置
 */
function updateConfigSection(config, section, patch) {
  if (!config[section]) {
    config[section] = {};
  }
  config[section] = { ...config[section], ...patch };
  saveConfig(config);
  return config;
}

module.exports = {
  CONFIG_VERSION,
  DEFAULT_CONFIG,
  MIGRATIONS,
  loadConfig,
  saveConfig,
  getDefaultConfig,
  updateConfigSection,
  getConfigPath
};
