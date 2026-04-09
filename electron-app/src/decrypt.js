'use strict';
const crypto = require('node:crypto');
const fs = require('node:fs');

function deriveKey(wxid, salt = 'saltiest') {
  return crypto.pbkdf2Sync(
    Buffer.from(wxid, 'utf8'),
    Buffer.from(salt, 'utf8'),
    1000,
    32,
    'sha1'
  );
}

function computeXorKey(wxid) {
  const b = Buffer.from(wxid, 'utf8');
  return b.length >= 2 ? b[b.length - 2] : 0x66;
}

/**
 * Decrypt a single .wxapkg file.
 * @param {string} wxid
 * @param {string} inputPath
 * @param {string} outputPath
 * @param {string} [iv]
 * @param {string} [salt]
 */
function decryptPackage(wxid, inputPath, outputPath, iv = 'the iv: 16 bytes', salt = 'saltiest') {
  const data = fs.readFileSync(inputPath);
  if (data.length < 6 + 1024) {
    throw new Error(`文件太短，无法解密：${inputPath}`);
  }

  const key = deriveKey(wxid, salt);
  const ivBuf = Buffer.from(iv, 'utf8');

  // AES-256-CBC decrypt first 1024 bytes (starting at offset 6)
  const decipher = crypto.createDecipheriv('aes-256-cbc', key, ivBuf);
  decipher.setAutoPadding(false);
  const aesChunk = Buffer.concat([
    decipher.update(data.slice(6, 6 + 1024)),
    decipher.final(),
  ]);

  // XOR decrypt the remainder
  const xorKey = computeXorKey(wxid);
  const tail = data.slice(6 + 1024);
  const xorChunk = Buffer.allocUnsafe(tail.length);
  for (let i = 0; i < tail.length; i++) {
    xorChunk[i] = tail[i] ^ xorKey;
  }

  // Combine: first 1023 bytes of AES result + XOR tail
  // (mirrors the Python slice: chunk[:-1] then tail)
  const result = Buffer.concat([aesChunk.slice(0, 1023), xorChunk]);
  fs.writeFileSync(outputPath, result);
}

module.exports = { decryptPackage };
