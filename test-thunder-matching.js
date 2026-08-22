/**
 * 迅雷移动 — 文件夹名匹配检测逻辑测试
 *
 * 判定规则：文件夹内是否存在文件名（去掉扩展名后）与文件夹名
 * 有"包含关系"（双向，大小写不敏感）的文件。
 * 有 → 说明下载已开始 → 可移动
 * 无 → 说明还没开始下载 → 跳过
 *
 * 注意：未完成后缀（.bt.xltd 等）的检查优先级更高，
 *       有未完成文件时直接跳过，不走匹配检查。
 */

const fs = require('fs');
const path = require('path');
const os = require('os');

const { scanSourceDirectory } = require('./src/main/thunder-mover.js');

// ════════ 工具函数 ════════

function mkdirp(dir) {
  fs.mkdirSync(dir, { recursive: true });
}

function createFile(filePath, content = '') {
  mkdirp(path.dirname(filePath));
  fs.writeFileSync(filePath, content);
}

let passCount = 0;
let failCount = 0;

function assert(condition, testName, detail) {
  if (condition) {
    console.log(`  ✅ ${testName}`);
    passCount++;
  } else {
    console.log(`  ❌ ${testName}`);
    if (detail) console.log(`     ${detail}`);
    failCount++;
  }
}

// ════════ 创建 mock 目录结构 ════════

const tmpRoot = path.join(os.tmpdir(), `thunder-test-${Date.now()}`);
console.log(`\n📁 测试根目录: ${tmpRoot}\n`);

// --- 场景 1: 文件夹名包含文件名（用户真实案例）---
// kks11.cc@ADN-468C → ADN-468C.mp4
const dir1 = path.join(tmpRoot, 's1');
mkdirp(dir1);
const folder1 = path.join(dir1, 'kks11.cc@ADN-468C');
mkdirp(folder1);
createFile(path.join(folder1, 'ADN-468C.mp4'), 'video');
createFile(path.join(folder1, 'URL.txt'), 'url');

// --- 场景 2: 文件名 = 文件夹名（用户真实案例）---
// NSFS160C → NSFS160C.mp4
const dir2 = path.join(tmpRoot, 's2');
mkdirp(dir2);
const folder2 = path.join(dir2, 'NSFS160C');
mkdirp(folder2);
createFile(path.join(folder2, 'NSFS160C.mp4'), 'video');

// --- 场景 3: 文件夹内有文件但无包含关系（还没开始下载）---
const dir3 = path.join(tmpRoot, 's3');
mkdirp(dir3);
const folder3 = path.join(dir3, 'kks11.cc@ADN-999X');
mkdirp(folder3);
createFile(path.join(folder3, 'URL.txt'), 'url');
createFile(path.join(folder3, 'readme.md'), 'readme');

// --- 场景 4: 空目录（还没开始下载）---
const dir4 = path.join(tmpRoot, 's4');
mkdirp(dir4);
const folder4 = path.join(dir4, 'some_empty_task');
mkdirp(folder4);

// --- 场景 5: 含未完成后缀（已有逻辑优先，不走匹配检查）---
const dir5 = path.join(tmpRoot, 's5');
mkdirp(dir5);
const folder5 = path.join(dir5, 'ADN-468D');
mkdirp(folder5);
createFile(path.join(folder5, 'ADN-468D.mp4.bt.xltd'), 'partial');

// --- 场景 6: 文件名包含文件夹名（反向包含）---
// The.Matrix.1999 → The.Matrix.1999.BluRay.mkv
const dir6 = path.join(tmpRoot, 's6');
mkdirp(dir6);
const folder6 = path.join(dir6, 'The.Matrix.1999');
mkdirp(folder6);
createFile(path.join(folder6, 'The.Matrix.1999.BluRay.mkv'), 'video');

// --- 场景 7: 大小写不敏感 ---
// Dune.2021 → DUNE.2021.1080p.mp4
const dir7 = path.join(tmpRoot, 's7');
mkdirp(dir7);
const folder7 = path.join(dir7, 'Dune.2021');
mkdirp(folder7);
createFile(path.join(folder7, 'DUNE.2021.1080p.mp4'), 'video');

// --- 场景 8: 嵌套子目录中找到匹配文件 ---
const dir8 = path.join(tmpRoot, 's8');
mkdirp(dir8);
const folder8 = path.join(dir8, 'Stranger.Things.S04');
mkdirp(folder8);
createFile(path.join(folder8, 'extras', 'Stranger.Things.S04.trailer.mp4'), 'trailer');

// --- 场景 9: 独立文件不受此规则影响 ---
const dir9 = path.join(tmpRoot, 's9');
mkdirp(dir9);
createFile(path.join(dir9, 'standalone.mp4'), 'video');

// --- 场景 10: 文件夹内同时有匹配文件和未完成文件 → 未完成优先 ---
const dir10 = path.join(tmpRoot, 's10');
mkdirp(dir10);
const folder10 = path.join(dir10, 'mixed.task');
mkdirp(folder10);
createFile(path.join(folder10, 'mixed.task.mp4'), 'complete');
createFile(path.join(folder10, 'other.part.rar.bt.xltd'), 'incomplete');

// ════════ 运行测试 ════════

console.log('═══════════════════════════════════════');
console.log('  scanSourceDirectory 测试');
console.log('═══════════════════════════════════════\n');

// 场景 1: kks11.cc@ADN-468C → ADN-468C.mp4 → 应移动
{
  const result = scanSourceDirectory(dir1);
  const movable = result.movable.find(m => m.name === 'kks11.cc@ADN-468C');
  const skipped = result.skipped.find(s => s.name === 'kks11.cc@ADN-468C');
  assert(!!movable, '场景1: kks11.cc@ADN-468C 含 ADN-468C.mp4 → 应在 movable 中');
  assert(!skipped, '场景1: kks11.cc@ADN-468C → 不应在 skipped 中');
}

// 场景 2: NSFS160C → NSFS160C.mp4 → 应移动
{
  const result = scanSourceDirectory(dir2);
  const movable = result.movable.find(m => m.name === 'NSFS160C');
  assert(!!movable, '场景2: NSFS160C 含 NSFS160C.mp4 → 应在 movable 中');
}

// 场景 3: kks11.cc@ADN-999X 只有 URL.txt + readme.md → 应跳过
{
  const result = scanSourceDirectory(dir3);
  const skipped = result.skipped.find(s => s.name === 'kks11.cc@ADN-999X');
  const movable = result.movable.find(m => m.name === 'kks11.cc@ADN-999X');
  assert(!!skipped, '场景3: kks11.cc@ADN-999X 只有无关文件 → 应在 skipped 中');
  assert(!movable, '场景3: kks11.cc@ADN-999X → 不应在 movable 中');
  assert(
    skipped && skipped.reason.includes('未开始下载'),
    '场景3: reason 应包含"未开始下载"',
    `实际 reason: ${skipped?.reason}`
  );
}

// 场景 4: 空目录 → 应跳过
{
  const result = scanSourceDirectory(dir4);
  const skipped = result.skipped.find(s => s.name === 'some_empty_task');
  assert(!!skipped, '场景4: 空目录 → 应在 skipped 中');
  assert(
    skipped && skipped.reason.includes('未开始下载'),
    '场景4: reason 应包含"未开始下载"',
    `实际 reason: ${skipped?.reason}`
  );
}

// 场景 5: 含 .bt.xltd → 应跳过（已有逻辑，reason = 文件夹内含未完成下载）
{
  const result = scanSourceDirectory(dir5);
  const skipped = result.skipped.find(s => s.name === 'ADN-468D');
  assert(!!skipped, '场景5: 含 .bt.xltd 文件 → 应在 skipped 中');
  assert(
    skipped && skipped.reason.includes('未完成下载'),
    '场景5: reason 应包含"未完成下载"（已有逻辑优先）',
    `实际 reason: ${skipped?.reason}`
  );
}

// 场景 6: 文件名包含文件夹名（反向）→ 应移动
{
  const result = scanSourceDirectory(dir6);
  const movable = result.movable.find(m => m.name === 'The.Matrix.1999');
  assert(!!movable, '场景6: The.Matrix.1999 含 The.Matrix.1999.BluRay.mkv → 应在 movable 中（反向包含）');
}

// 场景 7: 大小写不敏感 → 应移动
{
  const result = scanSourceDirectory(dir7);
  const movable = result.movable.find(m => m.name === 'Dune.2021');
  assert(!!movable, '场景7: Dune.2021 含 DUNE.2021.1080p.mp4 → 应在 movable 中（大小写不敏感）');
}

// 场景 8: 嵌套子目录中匹配 → 应移动
{
  const result = scanSourceDirectory(dir8);
  const movable = result.movable.find(m => m.name === 'Stranger.Things.S04');
  assert(!!movable, '场景8: 嵌套子目录中有匹配文件 → 应在 movable 中');
}

// 场景 9: 独立文件 → 应移动（不受文件夹名匹配规则影响）
{
  const result = scanSourceDirectory(dir9);
  const movable = result.movable.find(m => m.name === 'standalone.mp4');
  assert(!!movable, '场景9: 独立文件 → 应在 movable 中（不受此规则影响）');
}

// 场景 10: 同时有匹配文件和未完成文件 → 未完成优先
{
  const result = scanSourceDirectory(dir10);
  const skipped = result.skipped.find(s => s.name === 'mixed.task');
  assert(!!skipped, '场景10: 同时有匹配文件和未完成文件 → 应在 skipped 中');
  assert(
    skipped && skipped.reason.includes('未完成下载'),
    '场景10: reason 应包含"未完成下载"（未完成检查优先于匹配检查）',
    `实际 reason: ${skipped?.reason}`
  );
}

// ════════ 汇总 ════════

console.log('\n═══════════════════════════════════════');
console.log(`  测试结果: ${passCount} 通过, ${failCount} 失败`);
console.log('═══════════════════════════════════════');

// 清理
try {
  fs.rmSync(tmpRoot, { recursive: true, force: true });
  console.log(`\n🧹 已清理临时目录`);
} catch (e) {
  console.log(`\n⚠️ 清理失败，请手动删除: ${tmpRoot}`);
}

process.exit(failCount > 0 ? 1 : 0);
