import path from 'node:path';
import fs from 'node:fs';

export const TARGETS = ['codex', 'claude', 'chatgpt', 'doubao', 'dsh', 'gemini', 'workbuddy'];

/** Doubao 本地 .user_skills 目录自动探测（永不写内置 .skills） */
export function detectDoubaoDirs({ home, platform = process.platform, localAppData, env = process.env } = {}) {
  const dirs = [];
  const roots = [];
  if (platform === 'win32') {
    const lad = localAppData || env.LOCALAPPDATA || path.join(home, 'AppData', 'Local');
    roots.push(path.join(lad, 'Doubao', 'User Data'));
  } else if (platform === 'darwin') {
    roots.push(path.join(home, 'Library', 'Application Support', 'Doubao', 'User Data'));
  } else {
    roots.push(path.join(home, '.config', 'Doubao', 'User Data'), path.join(home, '.doubao'));
  }
  for (const root of roots) {
    let entries = [];
    try { entries = fs.readdirSync(root, { withFileTypes: true }); } catch { continue; }
    for (const e of entries) {
      if (!e.isDirectory() || !/^Profile\b/i.test(e.name)) continue;
      const d = path.join(root, e.name, '.doubao', 'agent_mode', 'workspace', '.user_skills');
      if (fs.existsSync(d)) dirs.push(d);
    }
  }
  return [...new Set(dirs)];
}

/**
 * 解析单个目标在指定 scope 下应该写到哪些目录。
 * 返回 [{ target, dir, kind }]；chatgpt 返回 note 说明“只在导出包里，不写本地”。
 */
export function resolveTargetDirs(target, { home, projectDir, scope = 'user', env = process.env, platform = process.platform, localAppData } = {}) {
  if (!TARGETS.includes(target)) throw new Error(`未知目标: ${target}（可用: ${TARGETS.join(', ')}）`);
  const shared = path.join(home, '.agents', 'skills');
  const proj = projectDir || process.cwd();
  if (scope === 'project') {
    switch (target) {
      case 'codex': case 'dsh': case 'gemini': return [{ target, dir: path.join(proj, '.agents', 'skills'), kind: 'project' }];
      case 'claude': return [{ target, dir: path.join(proj, '.claude', 'skills'), kind: 'project' }];
      case 'workbuddy': return [{ target, dir: path.join(proj, '.workbuddy', 'skills'), kind: 'project' }];
      case 'doubao': return [{ target, dir: path.join(proj, '.doubao', 'skills'), kind: 'project' }];
      case 'chatgpt': return [{ target, dir: null, kind: 'export-only', note: 'ChatGPT 网页端没有本地技能目录，请用导出包里的“ChatGPT”文件夹手动上传。' }];
    }
  }
  switch (target) {
    case 'codex': return [{ target, dir: shared, kind: 'shared' }];
    case 'claude': {
      const cfg = env.CLAUDE_CONFIG_DIR || path.join(home, '.claude');
      return [{ target, dir: path.join(cfg, 'skills'), kind: 'own' }];
    }
    case 'gemini': return [{ target, dir: shared, kind: 'shared' }];
    case 'dsh': return [{ target, dir: shared, kind: 'shared', note: 'DSH 桌面通过 customSkillDirs 也会读到 WorkBuddy / 豆包目录，内容一致不会冲突。' }];
    case 'workbuddy': return [{ target, dir: path.join(home, '.workbuddy', 'skills'), kind: 'own' }];
    case 'doubao': {
      const dirs = detectDoubaoDirs({ home, platform, localAppData, env });
      if (!dirs.length) return [{ target, dir: null, kind: 'not-found', note: '未探测到豆包本地 .user_skills 目录；可用 --doubao-workspace <路径> 指定。' }];
      // 多个 Profile 时优先只装已确认的主 Profile（Profile 1），避免往空 Profile 里乱写
      const main = dirs.filter((d) => /Profile 1[\\/]/i.test(d));
      return (main.length ? main : dirs).map((dir) => ({ target, dir, kind: 'own' }));
    }
    case 'chatgpt': return [{ target, dir: null, kind: 'export-only', note: 'ChatGPT 网页端没有本地技能目录，请用导出包里的“ChatGPT”文件夹手动上传。' }];
  }
  return [];
}

export function normalizePath(p) {
  return path.resolve(p).replace(/[\\/]+$/, '').toLowerCase();
}