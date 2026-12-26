import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

export function sha256File(file) {
  const h = crypto.createHash('sha256');
  h.update(fs.readFileSync(file));
  return h.digest('hex');
}

export function sha256Text(t) {
  return crypto.createHash('sha256').update(t).digest('hex');
}

/** 递归列出目录下所有文件（相对路径用 / 分隔），可排除 .DS_Store 等 */
export function walkFiles(dir, ignore = []) {
  const out = [];
  const walk = (abs, rel) => {
    let entries = [];
    try { entries = fs.readdirSync(abs, { withFileTypes: true }); } catch { return; }
    for (const e of entries.sort((a, b) => a.name.localeCompare(b.name))) {
      if (ignore.includes(e.name)) continue;
      const a = path.join(abs, e.name);
      const r = rel ? `${rel}/${e.name}` : e.name;
      if (e.isDirectory()) walk(a, r);
      else if (e.isFile()) out.push(r);
    }
  };
  walk(dir, '');
  return out;
}

/** 目录内容指纹：所有文件相对路径 + 内容的 SHA256 汇总 */
export function treeSnapshot(dir) {
  const files = {};
  for (const rel of walkFiles(dir)) files[rel] = sha256File(path.join(dir, rel));
  const joined = Object.keys(files).sort().map((k) => `${k}:${files[k]}`).join('\n');
  return { files, hash: sha256Text(joined) };
}

export function fileSnapshot(dir) {
  const files = {};
  for (const rel of walkFiles(dir)) files[rel] = sha256File(path.join(dir, rel));
  return files;
}

export function diffFiles(expected, actual) {
  const changed = [];
  const missing = [];
  for (const [rel, hash] of Object.entries(expected)) {
    if (!(rel in actual)) missing.push(rel);
    else if (actual[rel] !== hash) changed.push(rel);
  }
  return { changed, missing };
}

/** 防止相对路径 / 绝对路径 / 盘符 / .. 逃出目标目录 */
export function assertSafeRel(rel) {
  if (!rel || rel.includes('\0')) throw new Error(`非法相对路径: ${JSON.stringify(rel)}`);
  if (/^[a-zA-Z]:/.test(rel) || rel.startsWith('/') || rel.startsWith('\\')) throw new Error(`绝对路径被拒绝: ${rel}`);
  const norm = rel.replace(/\\/g, '/');
  if (norm.split('/').some((seg) => seg === '..' || seg === '')) throw new Error(`危险路径被拒绝: ${rel}`);
  if (/[\x00-\x1f\x7f]/.test(rel)) throw new Error(`控制字符路径被拒绝: ${JSON.stringify(rel)}`);
  return norm;
}