"use strict";
const fs = require("node:fs");
const path = require("node:path");
const { decryptPackage } = require("./decrypt");

/**
 * Resolve the wxappUnpacker directory, accounting for packaged app vs dev.
 */
function getUnpackerDir(app) {
  if (app.isPackaged) {
    return path.join(process.resourcesPath, "wxappUnpacker");
  }
  return path.join(__dirname, "..", "..", "wxappUnpacker");
}

function uniquePath(base) {
  if (!fs.existsSync(base)) return base;
  const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
  const ext = path.extname(base);
  const stem = path.basename(base, ext);
  return path.join(path.dirname(base), `${stem}_${stamp}${ext}`);
}

/**
 * Returns true if the file is already a valid unencrypted wxapkg (magic 0xBE at offset 0).
 */
function isAlreadyDecrypted(filePath) {
  const fd = fs.openSync(filePath, 'r');
  const buf = Buffer.alloc(1);
  fs.readSync(fd, buf, 0, 1, 0);
  fs.closeSync(fd);
  return buf[0] === 0xBE;
}

/**
 * Decrypt a single .wxapkg into decryptDir, return the output path.
 */
function decryptToDir(wxid, wxapkgPath, decryptDir) {
  fs.mkdirSync(decryptDir, { recursive: true });
  const stem = path.basename(wxapkgPath, ".wxapkg") || "dec";
  let decPath = path.join(decryptDir, `${stem}.dec.wxapkg`);
  decPath = uniquePath(decPath);
  decryptPackage(wxid, wxapkgPath, decPath);
  return decPath;
}

/**
 * Unpack a decrypted .wxapkg using wuWxapkg.js as a library.
 * Returns the output directory path.
 */
function findNodeBin() {
  const isWin = process.platform === 'win32';
  const exe = isWin ? 'node.exe' : 'node';

  // Prefer the node binary bundled into extraResources at build time.
  const bundled = path.join(process.resourcesPath, 'node', exe);
  if (fs.existsSync(bundled)) return bundled;

  // Fallback: env hints and well-known system locations.
  const candidates = [
    process.env.npm_node_execpath,
    process.env.NODE,
    ...(isWin ? [
      'C:\\Program Files\\nodejs\\node.exe',
      'C:\\Program Files (x86)\\nodejs\\node.exe',
    ] : [
      '/usr/local/bin/node',
      '/opt/homebrew/bin/node',
      '/usr/bin/node',
      '/opt/local/bin/node',
    ]),
  ];
  for (const c of candidates) {
    if (c && fs.existsSync(c)) return c;
  }
  return 'node';
}

function spawnNode(jsPath, args, cwd, log) {
  const { spawnSync } = require("node:child_process");
  const nodeBin = findNodeBin();
  const result = spawnSync(nodeBin, [jsPath, ...args], {
    cwd,
    encoding: "utf8",
    timeout: 120000,
  });
  const output = (result.stdout || "") + (result.stderr || "");
  if (output) log(output.trimEnd());
  return { output, status: result.status, error: result.error };
}

function unpackWxapkg(unpackerDir, decWxapkgPath, log, mainDir) {
  const jsPath = path.join(unpackerDir, "wuWxapkg.js");
  if (!fs.existsSync(jsPath)) {
    throw new Error(`未找到解包脚本：${jsPath}`);
  }

  const cwd = path.dirname(unpackerDir);
  const args = mainDir ? [`-s=${mainDir}`, decWxapkgPath] : [decWxapkgPath];
  const { output, status, error } = spawnNode(jsPath, args, cwd, log);

  const subpkgMarker = "检测到此包是分包后的子包";
  if (output.includes(subpkgMarker)) {
    // throw Object.assign(new Error('subpackage'), { isSubpackage: true });
  }

  if (status !== 0 || error) {
    // throw new Error(`解包失败（exit ${status}）：${output.slice(0, 300)}`);
  }

  const stem = path.basename(decWxapkgPath, path.extname(decWxapkgPath));
  const outDir = path.join(path.dirname(decWxapkgPath), stem);
  return outDir;
}

/**
 * Move unpack result to resDir/nameHint (with collision avoidance).
 */
function moveUnpackResult(unpackDir, resDir, nameHint) {
  fs.mkdirSync(resDir, { recursive: true });
  let target = path.join(resDir, nameHint);
  target = uniquePath(target);
  fs.renameSync(unpackDir, target);
  return target;
}

/**
 * Main pipeline: decrypt + unpack all .wxapkg files in inputDir.
 * @param {object} opts
 * @param {string} opts.wxid
 * @param {string} opts.inputDir   - directory containing .wxapkg files
 * @param {string} opts.resDir     - where to put final results
 * @param {Electron.App} opts.app
 * @param {(msg: string) => void} opts.log  - streaming log callback
 * @returns {{ processed: string[], skipped: string[] }}
 */
async function runPipeline({ wxid, inputDir, resDir, app, askMainDir, log }) {
  const unpackerDir = getUnpackerDir(app);
  const decryptDir = path.join(inputDir, "_decrypt_tmp");

  // Scan for unencrypted .wxapkg files
  const allFiles = fs.readdirSync(inputDir, { withFileTypes: true });
  const wxapkgFiles = allFiles
    .filter(
      (d) =>
        d.isFile() &&
        d.name.endsWith(".wxapkg") &&
        !d.name.endsWith(".dec.wxapkg")
    )
    .map((d) => path.join(inputDir, d.name))
    .sort();

  if (wxapkgFiles.length === 0) {
    throw new Error("在指定目录下未找到 .wxapkg 文件（已跳过 *.dec.wxapkg）。");
  }

  log(`发现 ${wxapkgFiles.length} 个待处理文件。`);

  const processed = [];
  const skipped = [];
  const subpackageQueue = []; // { wxapkgPath, decPath }
  let mainResDir = null; // first successfully unpacked main package dir in resDir

  // First pass: decrypt (if needed) + unpack main packages
  for (const wxapkgPath of wxapkgFiles) {
    const name = path.basename(wxapkgPath);

    let decPath;
    if (isAlreadyDecrypted(wxapkgPath)) {
      log(`\n[${name}] 检测到未加密文件，跳过解密，直接解包...`);
      decPath = wxapkgPath;
    } else {
      log(`\n[${name}] 开始解密...`);
      try {
        decPath = decryptToDir(wxid, wxapkgPath, decryptDir);
        log(`[${name}] 解密完成 → ${decPath}`);
      } catch (err) {
        log(`[${name}] 解密失败：${err.message}`);
        skipped.push(wxapkgPath);
        continue;
      }
    }

    log(`[${name}] 开始解包...`);
    let unpackDir;
    try {
      unpackDir = unpackWxapkg(unpackerDir, decPath, log);
    } catch (err) {
      if (err.isSubpackage) {
        log(`[${name}] 检测到子包，加入子包队列等待二次处理。`);
        subpackageQueue.push({ wxapkgPath, decPath });
        continue;
      }
      log(`[${name}] 解包失败：${err.message}`);
      skipped.push(wxapkgPath);
      continue;
    }

    const nameHint = path.basename(wxapkgPath, ".wxapkg");
    const finalDir = moveUnpackResult(unpackDir, resDir, nameHint);
    log(`[${name}] 完成 → ${finalDir}`);
    processed.push({ src: name, dst: finalDir });
    if (!mainResDir) mainResDir = finalDir;
  }

  // Second pass: retry subpackages with -s=<mainDir>
  if (subpackageQueue.length > 0) {
    let mainDir = mainResDir;
    if (!mainDir && askMainDir) {
      const subpkgNames = subpackageQueue.map((q) =>
        path.basename(q.wxapkgPath)
      );
      log(`\n检测到 ${subpackageQueue.length} 个子包，等待用户指定主包目录...`);
      mainDir = await askMainDir(subpkgNames);
    }
    if (!mainDir) {
      log(`\n警告：未指定主包目录，子包将被跳过。`);
      for (const { wxapkgPath } of subpackageQueue) skipped.push(wxapkgPath);
    } else {
      log(
        `\n开始处理 ${subpackageQueue.length} 个子包（主包目录：${mainDir}）...`
      );
      for (const { wxapkgPath, decPath } of subpackageQueue) {
        const name = path.basename(wxapkgPath);
        log(`\n[${name}] 子包解包（-s=${mainDir}）...`);
        let unpackDir;
        try {
          unpackDir = unpackWxapkg(unpackerDir, decPath, log, mainDir);
        } catch (err) {
          log(`[${name}] 子包解包失败：${err.message}`);
          skipped.push(wxapkgPath);
          continue;
        }
        const nameHint = path.basename(wxapkgPath, ".wxapkg");
        const finalDir = moveUnpackResult(unpackDir, resDir, nameHint);
        log(`[${name}] 子包完成 → ${finalDir}`);
        processed.push({ src: name, dst: finalDir });
      }
    }
  }

  // Clean up temp decrypt dir
  try {
    fs.rmSync(decryptDir, { recursive: true, force: true });
  } catch (_) {}

  return { processed, skipped };
}

module.exports = { runPipeline };
