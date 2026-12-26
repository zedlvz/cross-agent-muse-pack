import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { treeSnapshot, fileSnapshot, diffFiles, sha256File, assertSafeRel } from './hash.mjs';
import { resolveTargetDirs, normalizePath } from './targets.mjs';
import { parseFrontmatter, validateSkillMeta } from './frontmatter.mjs';

export const PACK_NAME = 'cross-agent-muse-pack';

export function defaultDataDir(home = os.homedir()) {
  return path.join(home, '.cross-agent-muse-pack');
}

export function scanDist(distDir) {
  if (!fs.existsSync(distDir)) throw new Error(`dist 目录不存在: ${distDir}（先运行 node scripts/build_dist.py）`);
  const skills = [];
  for (const e of fs.readdirSync(distDir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    if (!e.isDirectory()) continue;
    const dir = path.join(distDir, e.name);
    const skillMd = path.join(dir, 'SKILL.md');
    if (!fs.existsSync(skillMd)) continue;
    const text = fs.readFileSync(skillMd, 'utf8');
    const { data } = parseFrontmatter(text);
    const snap = treeSnapshot(dir);
    skills.push({ name: data.name || e.name, dirName: e.name, dir, data, snapshot: snap, text });
  }
  return skills;
}

/** 检查 Markdown 里的相对链接是否都存在 */
export function checkMarkdownLinks(dir, { skipHttp = true } = {}) {
  const broken = [];
  const files = Object.keys(fileSnapshot(dir)).filter((f) => f.toLowerCase().endsWith('.md'));
  for (const rel of files) {
    const abs = path.join(dir, rel);
    const lines = fs.readFileSync(abs, 'utf8').split(/\r?\n/);
    const re = /\[[^\]]*\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g;
    lines.forEach((line, i) => {
      let m;
      while ((m = re.exec(line))) {
        let target = m[1].trim();
        if (skipHttp && /^(https?:|mailto:|tel:|#|data:)/i.test(target)) continue;
        target = target.split('#')[0];
        if (!target) continue;
        try { target = decodeURIComponent(target); } catch {}
        const resolved = path.resolve(path.dirname(abs), target);
        if (!fs.existsSync(resolved)) broken.push({ file: rel, line: i + 1, link: m[1] });
      }
    });
  }
  return broken;
}

/** 校验 dist 下所有技能：frontmatter、目录名、断链 */
export function validateDist(distDir) {
  const skills = scanDist(distDir);
  const errors = [];
  const linkIssues = [];
  for (const s of skills) {
    const errs = validateSkillMeta(s.data, s.dirName);
    for (const e of errs) errors.push(`${s.name}: ${e}`);
    const broken = checkMarkdownLinks(s.dir);
    for (const b of broken) linkIssues.push(`${s.dirName}/${b.file}:${b.line} -> ${b.link}`);
  }
  const allBroken = linkIssues.filter((x) => !/SKIPPED-LINK/.test(x));
  return { ok: errors.length === 0 && allBroken.length === 0, skills, errors, brokenLinks: allBroken };
}

export function loadLock(dataDir) {
  const file = path.join(dataDir, 'lock.json');
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return { version: 1, installs: {} }; }
}

export function saveLock(dataDir, lock) {
  fs.mkdirSync(dataDir, { recursive: true });
  lock.updatedAt = new Date().toISOString();
  const tmp = path.join(dataDir, `lock.${process.pid}.tmp`);
  fs.writeFileSync(tmp, JSON.stringify(lock, null, 2));
  fs.renameSync(tmp, path.join(dataDir, 'lock.json'));
}

/**
 * 生成安装计划（不写任何文件）。
 * 返回 { entries: [{ skill, destDir, targets, action, note }], skippedTargets: [...] }
 */
export function planInstall({
  home = os.homedir(), distDir, projectDir, scope = 'user', targets = [], dataDir, env = process.env,
  platform = process.platform, localAppData, doubaoWorkspace, force = false,
} = {}) {
  const skills = scanDist(distDir);
  const dirOptions = { home, projectDir, scope, env, platform, localAppData };
  const resolved = [];
  for (const t of targets) {
    let dirs = resolveTargetDirs(t, dirOptions);
    if (t === 'doubao' && doubaoWorkspace) dirs = [{ target: 'doubao', dir: doubaoWorkspace, kind: 'own' }];
    for (const d of dirs) resolved.push(d);
  }
  const lock = loadLock(dataDir || defaultDataDir(home));
  const map = new Map();
  const skippedTargets = [];
  for (const r of resolved) {
    if (!r.dir) { skippedTargets.push({ target: r.target, kind: r.kind, note: r.note }); continue; }
    const key = normalizePath(r.dir);
    if (!map.has(key)) map.set(key, { dir: path.resolve(r.dir), targets: [], kind: r.kind });
    const g = map.get(key);
    if (!g.targets.includes(r.target)) g.targets.push(r.target);
  }
  const entries = [];
  for (const g of map.values()) {
    for (const s of skills) {
      const destDir = path.join(g.dir, s.name);
      const rec = lock.installs[path.resolve(destDir)];
      let action = 'install';
      let note = '';
      if (fs.existsSync(destDir)) {
        const cur = treeSnapshot(destDir);
        if (cur.hash === s.snapshot.hash) {
          action = rec ? 'skip-same' : 'adopt-same';
          note = rec ? '已安装且内容一致' : '目录已存在且内容一致（登记为本工具管理）';
        } else if (rec) {
          const drift = diffFiles(rec.files, cur.files);
          const untouched = drift.changed.length === 0 && drift.missing.length === 0;
          if (untouched) { action = force ? 'update' : 'update'; note = '旧版本，可安全更新'; }
          else { action = force ? 'overwrite-user-modified' : 'skip-user-modified'; note = `用户改过 ${drift.changed.length} 个文件，默认不覆盖`; }
        } else {
          action = force ? 'overwrite-foreign' : 'skip-foreign';
          note = '非本工具安装的同名目录，默认跳过不覆盖';
        }
      }
      entries.push({ skill: s.name, sourceDir: s.dir, destDir, targets: g.targets, action, note, snapshot: s.snapshot });
    }
  }
  return { entries, skippedTargets, skills, lock, scope, dataDir: dataDir || defaultDataDir(home) };
}

function linkOrCopyDir(src, dest) {
  // 先试 junction/symlink，失败回退复制
  try {
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.symlinkSync(src, dest, process.platform === 'win32' ? 'junction' : 'dir');
    return 'link';
  } catch {
    copyDir(src, dest);
    return 'copy';
  }
}

export function copyDir(src, dest) {
  fs.mkdirSync(dest, { recursive: true });
  const snap = Object.keys(fileSnapshot(src));
  for (const rel of snap) assertSafeRel(rel);
  for (const rel of snap) {
    const from = path.join(src, rel);
    const to = path.join(dest, rel);
    fs.mkdirSync(path.dirname(to), { recursive: true });
    fs.copyFileSync(from, to);
  }
}

/** 执行计划，返回每条结果 */
export function applyInstall(plan, { mode = 'copy', dataDir, backup = true } = {}) {
  const lock = loadLock(dataDir);
  const results = [];
  const ts = new Date().toISOString().replace(/[:.]/g, '-');
  for (const e of plan.entries) {
    const dest = path.resolve(e.destDir);
    let result = { skill: e.skill, destDir: dest, targets: e.targets, action: e.action, result: 'skipped', note: e.note };
    try {
      if (e.action === 'skip-same') {
        result.result = 'unchanged';
      } else if (e.action === 'adopt-same') {
        lock.installs[dest] = { skill: e.skill, targets: e.targets, mode: 'copy', files: e.snapshot.files, hash: e.snapshot.hash, installedAt: new Date().toISOString() };
        result.result = 'adopted';
      } else if (e.action.startsWith('skip-')) {
        result.result = 'skipped';
      } else {
        // 需要写入：已有目录时先备份
        if (fs.existsSync(dest) && backup) {
          const bdir = path.join(dataDir, 'backups', ts, e.skill);
          copyDir(dest, bdir);
          result.backup = bdir;
          fs.rmSync(dest, { recursive: true, force: true });
        } else if (fs.existsSync(dest)) {
          fs.rmSync(dest, { recursive: true, force: true });
        }
        let usedMode = 'copy';
        if (mode === 'link') {
          usedMode = linkOrCopyDir(e.sourceDir, dest);
        } else {
          copyDir(e.sourceDir, dest);
        }
        lock.installs[dest] = { skill: e.skill, targets: e.targets, mode: usedMode, files: e.snapshot.files, hash: e.snapshot.hash, installedAt: new Date().toISOString() };
        result.result = e.action === 'install' ? 'installed' : 'updated';
        result.mode = usedMode;
      }
    } catch (err) {
      result.result = 'failed';
      result.error = String(err.message || err);
    }
    results.push(result);
  }
  saveLock(dataDir, lock);
  return results;
}

/** 卸载：只删 lock 记录里、且当前哈希未被用户改过的文件 */
export function uninstall({ dataDir, skills = [], dryRun = false } = {}) {
  const lock = loadLock(dataDir);
  const report = [];
  for (const [dest, rec] of Object.entries(lock.installs)) {
    if (skills.length && !skills.includes(rec.skill)) continue;
    const current = fs.existsSync(dest) ? treeSnapshot(dest).files : {};
    const removed = [];
    const kept = [];
    for (const [rel, hash] of Object.entries(rec.files)) {
      if (current[rel] === hash) {
        removed.push(rel);
        if (!dryRun) fs.rmSync(path.join(dest, rel), { force: true });
      } else if (rel in current) kept.push(rel);
    }
    // 清理空目录
    if (!dryRun && fs.existsSync(dest)) {
      const prune = (d) => {
        for (const ent of fs.readdirSync(d, { withFileTypes: true })) {
          if (ent.isDirectory()) prune(path.join(d, ent.name));
        }
        if (fs.readdirSync(d).length === 0) fs.rmdirSync(d);
      };
      prune(dest);
      if (fs.existsSync(dest)) {
        // 还留有用户修改过的文件，保留目录并把 lock 缩成剩下的文件
        const rest = treeSnapshot(dest).files;
        lock.installs[dest].files = rest;
      } else {
        delete lock.installs[dest];
      }
    }
    report.push({ skill: rec.skill, destDir: dest, removed: removed.length, keptUserModified: kept });
  }
  if (!dryRun) saveLock(dataDir, lock);
  return report;
}

export function doctor({ home = os.homedir(), distDir, projectDir, env = process.env, platform = process.platform, localAppData } = {}) {
  const report = { platform, home, node: process.version, tools: {}, targets: {}, skills: [] };
  for (const cmd of ['node', 'npm', 'npx', 'git', 'curl', 'ffmpeg', 'ffprobe', 'py', 'python', 'python3', 'uv', 'agent-reach']) {
    const found = findOnPath(cmd, env, platform);
    report.tools[cmd] = found || null;
  }
  const opts = { home, projectDir, env, platform, localAppData };
  for (const t of ['codex', 'claude', 'chatgpt', 'doubao', 'dsh', 'gemini', 'workbuddy']) {
    const dirs = resolveTargetDirs(t, { ...opts, scope: 'user' });
    report.targets[t] = dirs.map((d) => ({ dir: d.dir, kind: d.kind, exists: d.dir ? fs.existsSync(d.dir) : false, note: d.note }));
  }
  const v = validateDist(distDir);
  report.skills = v.skills.map((s) => ({ name: s.name, files: Object.keys(s.snapshot.files).length, hash: s.snapshot.hash.slice(0, 12) }));
  report.valid = v.ok;
  report.errors = v.errors;
  report.brokenLinks = v.brokenLinks;
  return report;
}

export function findOnPath(cmd, env = process.env, platform = process.platform) {
  const pathVar = env.PATH || env.Path || '';
  const exts = platform === 'win32' ? (env.PATHEXT || '.EXE;.CMD;.BAT;.COM').split(';') : [''];
  for (const dir of pathVar.split(path.delimiter)) {
    for (const ext of exts) {
      const p = path.join(dir, cmd + (platform === 'win32' && !cmd.toLowerCase().endsWith(ext.toLowerCase()) ? ext.toLowerCase() : ''));
      try { if (fs.statSync(p).isFile()) return p; } catch {}
    }
  }
  return null;
}

export { sha256File };