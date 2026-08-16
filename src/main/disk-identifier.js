/**
 * 硬盘唯一标识模块
 *
 * 功能：
 *   1. 通过 WMI 命令获取物理磁盘的硬件级唯一标识（SerialNumber + PNPDeviceID）
 *   2. 通过 vol 命令获取卷序列号作为补充标识
 *   3. 将多个标识组合为 hash 作为 diskId，独立于盘符变化
 *
 * 技术方案：
 *   - wmic diskdrive get SerialNumber,Index  → 物理磁盘序列号
 *   - wmic path Win32_DiskDrive get PNPDeviceID,Index → PNP 设备 ID
 *   - vol X: → 卷序列号（逻辑卷级别）
 *   - 最终 diskId = SHA256(serialNumber + pnpDeviceID)
 *
 * 注意：wmic 在 Windows 11 上已被标记为弃用，但仍可用。
 *       未来可考虑迁移到 PowerShell 的 Get-CimInstance。
 */

const { exec } = require('child_process');
const crypto = require('crypto');
const path = require('path');
const fs = require('fs');

/**
 * 执行命令并返回标准输出（Promise 封装）
 * @param {string} cmd - 要执行的命令
 * @param {number} [timeout=10000] - 超时时间（毫秒）
 * @returns {Promise<string>} stdout
 */
function execCommand(cmd, timeout = 10000) {
  return new Promise((resolve, reject) => {
    exec(cmd, { timeout, windowsHide: true, encoding: 'utf-8' }, (err, stdout, stderr) => {
      if (err) {
        reject(err);
      } else {
        resolve(stdout || '');
      }
    });
  });
}

/**
 * 执行 wmic 命令并解析表格输出
 *
 * wmic 输出格式示例：
 *   Index  PNPDeviceID
 *   0      USBSTOR\Disk...FFFF
 *   1      USBSTOR\Disk...GGGG
 *
 * @param {string} wmicPath - wmic 子路径，如 'diskdrive' 或 'path Win32_DiskDrive'
 * @param {string[]} properties - 要获取的属性列表，如 ['Index', 'SerialNumber']
 * @returns {Promise<Array<object>>} 解析后的对象数组
 */
async function queryWmi(wmicPath, properties) {
  const propStr = properties.join(',');
  const cmd = `wmic ${wmicPath} get ${propStr} /format:csv`;
  const output = await execCommand(cmd);

  const lines = output.split('\n').map((l) => l.trim()).filter((l) => l.length > 0);
  if (lines.length < 2) return [];

  // 第一行是表头
  const headers = lines[0].split(/\s*,\s*/).map((h) => h.trim());

  const results = [];
  for (let i = 1; i < lines.length; i++) {
    const values = lines[i].split(/\s*,\s*/).map((v) => v.trim());
    if (values.length < headers.length) continue;

    const obj = {};
    for (let j = 0; j < headers.length; j++) {
      obj[headers[j]] = values[j] || '';
    }
    results.push(obj);
  }
  return results;
}

/**
 * 获取 vol 命令的卷序列号
 *
 * vol X: 输出：
 *   驱动器 X 中的卷是 xxx
 *   卷的序列号是 XXXX-XXXX
 *
 * @param {string} driveLetter - 盘符，如 'E'
 * @returns {Promise<string|null>} 卷序列号，如 'XXXX-XXXX'，失败返回 null
 */
async function getVolumeSerial(driveLetter) {
  const drive = driveLetter.replace(/:/g, '').replace(/\\/g, '');
  try {
    const output = await execCommand(`vol ${drive}:`, 5000);
    // 匹配中文和英文输出中的序列号
    const match = output.match(/(?:卷的序列号是|Volume Serial Number is)\s+([0-9A-Fa-f-]+)/i);
    return match ? match[1].toUpperCase() : null;
  } catch (e) {
    return null;
  }
}

/**
 * 简单 hash 函数（SHA-256 的前 16 个字符）
 * @param {string} text
 * @returns {string}
 */
function shortHash(text) {
  return crypto
    .createHash('sha256')
    .update(text)
    .digest('hex')
    .substring(0, 16)
    .toUpperCase();
}

/**
 * 从扫描路径推导盘符
 * @param {string} scanDir - 扫描目录路径，如 'E:\fav\movies'
 * @returns {string|null} 盘符，如 'E'，无法识别时返回 null
 */
function extractDriveLetter(scanDir) {
  if (!scanDir) return null;
  // Windows 盘符：X: 或 X:\
  const match = scanDir.match(/^([A-Za-z]):/);
  return match ? match[1].toUpperCase() : null;
}

/**
 * 获取指定扫描路径对应的磁盘唯一标识
 *
 * 流程：
 *   1. 从扫描路径提取盘符
 *   2. 通过 vol 获取卷序列号
 *   3. 通过 wmic 获取物理磁盘的 SerialNumber 和 PNPDeviceID
 *   4. 组合为 diskId = shortHash(serialNumber + pnpDeviceID + volumeSerial)
 *
 * @param {string} scanDir - 扫描目录路径
 * @returns {Promise<object|null>} 磁盘标识信息
 *   { diskId, serialNumber, pnpDeviceId, volumeSerial, driveLetter }
 *   失败返回 null
 */
async function getDiskIdentifier(scanDir) {
  const driveLetter = extractDriveLetter(scanDir);
  if (!driveLetter) {
    return null;
  }

  // 并行获取卷序列号和物理磁盘信息
  const [volumeSerial, diskDrives, logicalDisks] = await Promise.all([
    getVolumeSerial(driveLetter),
    queryWmi('diskdrive', ['Index', 'SerialNumber', 'PNPDeviceID']).catch(() => []),
    queryWmi('path Win32_LogicalDisk', ['DeviceID', 'DriveType', 'SystemName']).catch(() => [])
  ]);

  // 尝试通过 Win32_DiskDriveToDiskPartition / Win32_LogicalDiskToPartition
  // 关联逻辑卷到物理磁盘。但 wmic 链式查询较复杂，
  // 简化策略：如果只有一个物理磁盘，直接使用它。
  // 如果有多个，尝试通过卷序列号匹配。
  //
  // 更可靠的方案：用 PowerShell Get-Partition | Get-Disk 获取映射，
  // 但为保持兼容性，先使用简化逻辑。

  let physicalDisk = null;

  if (diskDrives.length === 1) {
    physicalDisk = diskDrives[0];
  } else if (diskDrives.length > 1) {
    // 多磁盘情况：尝试通过关联查询获取映射
    // 使用 PowerShell 命令获取盘符对应的物理磁盘编号
    try {
      const psCmd = `powershell -Command "(Get-Partition -DriveLetter ${driveLetter} | Get-Disk).Number"`;
      const diskNumberStr = await execCommand(psCmd, 8000);
      const diskNumber = parseInt(diskNumberStr.trim(), 10);
      if (!isNaN(diskNumber) && diskDrives[diskNumber]) {
        physicalDisk = diskDrives[diskNumber];
      } else {
        // 回退：取第一个可移动磁盘
        physicalDisk = diskDrives.find((d) => d.PNPDeviceID && d.PNPDeviceID.includes('USBSTOR')) || diskDrives[0];
      }
    } catch (e) {
      // PowerShell 不可用，回退到取第一个 USB 磁盘
      physicalDisk = diskDrives.find((d) => d.PNPDeviceID && d.PNPDeviceID.includes('USBSTOR')) || diskDrives[0];
    }
  }

  if (!physicalDisk) {
    // 无法获取物理磁盘信息，只用卷序列号
    if (volumeSerial) {
      return {
        diskId: shortHash('vol:' + volumeSerial),
        serialNumber: '',
        pnpDeviceId: '',
        volumeSerial,
        driveLetter
      };
    }
    return null;
  }

  const serialNumber = (physicalDisk.SerialNumber || '').trim();
  const pnpDeviceId = (physicalDisk.PNPDeviceID || '').trim();

  // 组合标识
  const combined = [serialNumber, pnpDeviceId, volumeSerial || ''].join('|');
  const diskId = shortHash(combined);

  return {
    diskId,
    serialNumber,
    pnpDeviceId,
    volumeSerial,
    driveLetter
  };
}

/**
 * 同步版本：获取磁盘标识（内部调用异步方法）
 * 由于 wmic 是异步的，此函数仅用于测试环境中不推荐使用
 * @deprecated 使用异步版本 getDiskIdentifier
 */
// 不提供同步版本，所有调用方应使用异步接口

module.exports = {
  getDiskIdentifier,
  getVolumeSerial,
  queryWmi,
  extractDriveLetter,
  shortHash
};
