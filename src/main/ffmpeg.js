/**
 * FFmpeg 服务模块
 * 负责：路径解析、合并执行、进度解析、时长探测
 */

const { app } = require('electron');
const { spawn, execFile } = require('child_process');
const path = require('path');
const fs = require('fs');
const os = require('os');

/**
 * 解析 ffmpeg 可执行文件路径
 * 优先级：
 *   1. 打包后的 extraResources 中的 ffmpeg
 *   2. 开发模式下项目 resources/ 目录中的 ffmpeg
 *   3. 系统 PATH 中的 ffmpeg（兜底）
 * @returns {string} ffmpeg 路径
 */
function getFFmpegPath() {
  const ext = process.platform === 'win32' ? '.exe' : '';

  // 1. 打包模式：extraResources/ffmpeg/ffmpeg(.exe)
  if (app.isPackaged) {
    const packagedPath = path.join(
      process.resourcesPath,
      'ffmpeg',
      'ffmpeg' + ext
    );
    if (fs.existsSync(packagedPath)) {
      return packagedPath;
    }
  }

  // 2. 开发模式：resources/ffmpeg-win/ffmpeg.exe 或 resources/ffmpeg-mac/ffmpeg
  const devDir = process.platform === 'win32' ? 'ffmpeg-win' : 'ffmpeg-mac';
  const devPath = path.join(
    __dirname,
    '..',
    '..',
    'resources',
    devDir,
    'ffmpeg' + ext
  );
  if (fs.existsSync(devPath)) {
    return devPath;
  }

  // 3. 兜底：系统 PATH 中的 ffmpeg
  return 'ffmpeg';
}

/**
 * 解析 ffprobe 可执行文件路径（同目录）
 * @returns {string} ffprobe 路径
 */
function getFFprobePath() {
  const ext = process.platform === 'win32' ? '.exe' : '';

  if (app.isPackaged) {
    const packagedPath = path.join(
      process.resourcesPath,
      'ffmpeg',
      'ffprobe' + ext
    );
    if (fs.existsSync(packagedPath)) {
      return packagedPath;
    }
  }

  const devDir = process.platform === 'win32' ? 'ffmpeg-win' : 'ffmpeg-mac';
  const devPath = path.join(
    __dirname,
    '..',
    '..',
    'resources',
    devDir,
    'ffprobe' + ext
  );
  if (fs.existsSync(devPath)) {
    return devPath;
  }

  return 'ffprobe';
}

/**
 * 探测单个视频文件的时长（秒）
 * @param {string} filePath - 视频文件路径
 * @returns {Promise<number>} 时长（秒），失败返回 0
 */
function probeDuration(filePath) {
  return new Promise((resolve) => {
    const ffprobePath = getFFprobePath();
    const args = [
      '-v', 'error',
      '-show_entries', 'format=duration',
      '-of', 'default=noprint_wrappers=1:nokey=1',
      filePath
    ];

    execFile(ffprobePath, args, { maxBuffer: 1024 * 1024 }, (err, stdout) => {
      if (err) {
        console.error('ffprobe 探测失败:', filePath, err.message);
        resolve(0);
        return;
      }
      const dur = parseFloat(stdout.trim());
      resolve(isNaN(dur) ? 0 : dur);
    });
  });
}

/**
 * 探测所有视频片段的总时长
 * @param {string[]} filePaths - 视频文件路径数组
 * @returns {Promise<number>} 总时长（秒）
 */
async function probeTotalDuration(filePaths) {
  let total = 0;
  for (const fp of filePaths) {
    total += await probeDuration(fp);
  }
  return total;
}

/**
 * 将秒数转为 ffmpeg 时间格式 HH:MM:SS.xx
 * @param {number} seconds
 * @returns {string}
 */
function secondsToTimeStr(seconds) {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = seconds % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${s.toFixed(2).padStart(5, '0')}`;
}

/**
 * 解析 ffmpeg stderr 中的 time= 字段
 * @param {string} stderrLine - stderr 输出一行
 * @returns {number|null} 当前处理时间（秒），无法解析返回 null
 */
function parseProgressTime(stderrLine) {
  const match = stderrLine.match(/time=\s*(\d+):(\d+):(\d+\.?\d*)/);
  if (!match) return null;
  const h = parseInt(match[1], 10);
  const m = parseInt(match[2], 10);
  const s = parseFloat(match[3]);
  return h * 3600 + m * 60 + s;
}

/**
 * 生成 filelist.txt 内容
 * 路径中的单引号需要转义，统一使用正斜杠
 * @param {string[]} filePaths - 有序文件路径数组
 * @returns {string} filelist.txt 内容
 */
function generateFileListContent(filePaths) {
  return filePaths
    .map((fp) => {
      // 将路径中的单引号替换为 '\'' 进行转义
      const escaped = fp.replace(/'/g, "'\\''");
      return `file '${escaped}'`;
    })
    .join('\n') + '\n';
}

/**
 * 执行视频合并
 * @param {object} options - 合并选项
 * @param {string[]} options.files - 有序文件路径数组
 * @param {string} options.outputPath - 输出文件完整路径
 * @param {function} options.onProgress - 进度回调 (percent: number, currentFile: string, currentIndex: number, totalCount: number) => void
 * @returns {Promise<void>} 合并成功 resolve，失败 reject
 */
/** 当前活跃的 ffmpeg 子进程引用（用于退出时清理） */
let activeProcess = null;

/**
 * 获取当前活跃的 ffmpeg 子进程
 * @returns {ChildProcess|null}
 */
function getActiveProcess() {
  return activeProcess;
}

async function mergeVideos({ files, outputPath, onProgress }) {
  const ffmpegPath = getFFmpegPath();

  // 探测总时长及每个文件的时长（用于计算进度和推断当前文件）
  const fileDurations = [];
  let totalDuration = 0;
  for (const fp of files) {
    const dur = await probeDuration(fp);
    fileDurations.push(dur);
    totalDuration += dur;
  }

  // 生成临时 filelist.txt（用 Date.now + 随机数避免并发冲突）
  const tmpDir = os.tmpdir();
  const fileListPath = path.join(tmpDir, `videomerger_filelist_${Date.now()}_${Math.random().toString(36).slice(2, 8)}.txt`);
  const fileListContent = generateFileListContent(files);
  fs.writeFileSync(fileListPath, fileListContent, 'utf-8');

  // 构建 ffmpeg 命令参数
  const args = [
    '-y',
    '-f', 'concat',
    '-safe', '0',
    '-i', fileListPath,
    '-c', 'copy',
    '-fflags', '+genpts',
    '-avoid_negative_ts', 'make_zero',
    outputPath
  ];

  return new Promise((resolve, reject) => {
    const proc = spawn(ffmpegPath, args, {
      windowsHide: true
    });
    activeProcess = proc;

    // 临时文件清理函数（确保任何路径下都会清理）
    function cleanupTempFile() {
      try {
        fs.unlinkSync(fileListPath);
      } catch (e) {
        // 忽略清理失败
      }
    }

    let stderrBuffer = '';
    let currentFileIndex = 0;

    // 计算每个文件的累计起始时间
    const cumulativeStarts = [];
    let acc = 0;
    for (const dur of fileDurations) {
      cumulativeStarts.push(acc);
      acc += dur;
    }

    proc.stderr.on('data', (data) => {
      stderrBuffer += data.toString();
      const lines = stderrBuffer.split('\n');
      // 保留最后一个不完整的行
      stderrBuffer = lines.pop() || '';

      for (const line of lines) {
        const currentTime = parseProgressTime(line);
        if (currentTime !== null) {
          // 计算进度百分比
          let percent;
          if (totalDuration > 0) {
            percent = Math.min(100, Math.round((currentTime / totalDuration) * 100));
          } else {
            // ffprobe 探测失败时的兜底：无法精确计算，给出不确定进度
            percent = -1;
          }

          // concat 模式下 ffmpeg 不输出 opening '...' 行
          // 改为根据累计时长推断当前文件索引
          if (totalDuration > 0 && fileDurations.length > 0) {
            for (let i = 0; i < cumulativeStarts.length; i++) {
              const segStart = cumulativeStarts[i];
              const segEnd = segStart + fileDurations[i];
              // 当前时间落在某段内，或超过该段（防浮点误差，加 0.5s 容差）
              if (currentTime >= segStart - 0.5 && currentTime < segEnd + 0.5) {
                currentFileIndex = i;
                break;
              }
            }
          }

          // 兼容非 concat 模式的 opening 日志（如果存在）
          const openingMatch = line.match(/opening '([^']+)'/);
          if (openingMatch) {
            const openedFile = openingMatch[1];
            const idx = files.findIndex(
              (f) => path.resolve(f) === path.resolve(openedFile)
            );
            if (idx >= 0) currentFileIndex = idx;
          }

          const currentFile = files[currentFileIndex]
            ? path.basename(files[currentFileIndex])
            : '';
          if (onProgress) {
            onProgress(percent, currentFile, currentFileIndex + 1, files.length);
          }
        }
      }
    });

    proc.on('close', (code) => {
      activeProcess = null;
      cleanupTempFile();

      if (code === 0) {
        // 最终进度设为 100%
        if (onProgress) {
          onProgress(100, '', files.length, files.length);
        }
        resolve();
      } else {
        reject(new Error(`FFmpeg 合并失败，退出码: ${code}`));
      }
    });

    proc.on('error', (err) => {
      activeProcess = null;
      cleanupTempFile();
      reject(new Error(`无法启动 FFmpeg: ${err.message}`));
    });
  });
}

module.exports = {
  getFFmpegPath,
  getFFprobePath,
  probeDuration,
  probeTotalDuration,
  mergeVideos,
  generateFileListContent,
  parseProgressTime,
  secondsToTimeStr,
  getActiveProcess
};
