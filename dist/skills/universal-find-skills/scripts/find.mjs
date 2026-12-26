#!/usr/bin/env node
// universal-find-skills 内核：只读查询 + 只读核验，绝不执行第三方技能脚本
// 用法:
//   node scripts/find.mjs search <关键词...> [--json]
//   node scripts/find.mjs inspect <owner/repo/skillId> [--json] [--no-audit]
// 数据来源：skills.sh 官方搜索 API、GitHub 公开 REST API、skills.sh 审计接口（失败标 unknown，绝不当 safe）
import path from 'node:path';

const UA = 'cross-agent-muse-pack/1.0 (read-only skill discovery)';
const MAX_MERGED = 25;

export function stripAnsi(s) {
  return String(s ?? '')
    // eslint-disable-next-line no-control-regex
    .replace(/\u001b\[[0-9;?]*[ -/]*[@-~]/g, '')
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, '');
}

async function getJson(url, { timeout = 12000, headers = {} } = {}) {
  const r = await fetch(url, { headers: { 'User-Agent': UA, Accept: 'application/json', ...headers }, signal: AbortSignal.timeout(timeout) });
  const text = await r.text();
  if (!r.ok) throw new Error(`HTTP ${r.status} ${url}`);
  return JSON.parse(text);
}

function normSkills(payload) {
  const arr = Array.isArray(payload?.skills) ? payload.skills : [];
  return arr.map((s) => ({
    id: String(s.id || `${s.source}/${s.skillId}`),
    source: String(s.source || ''),
    skillId: String(s.skillId || s.name || ''),
    name: stripAnsi(String(s.name || s.skillId || '')),
    installs: Number(s.installs || 0),
  }));
}

function exactMatch(skill, words) {
  const hay = `${skill.name} ${skill.skillId}`.toLowerCase();
  return words.every((w) => hay.includes(w));
}

export async function searchSkills(query, { fetchImpl = getJson } = {}) {
  const q = stripAnsi(query).trim().replace(/\s+/g, ' ');
  if (!q) throw new Error('搜索词不能为空');
  const words = q.toLowerCase().split(' ').filter(Boolean);
  const first = await fetchImpl(`https://skills.sh/api/search?q=${encodeURIComponent(q)}`);
  let exact = normSkills(first).filter((s) => exactMatch(s, words));
  const tried = [q];
  if (exact.length < 10 && words.length >= 2 && words.length <= 6) {
    const merged = [...exact];
    const seen = new Set(merged.map((s) => s.id));
    for (let i = 0; i < words.length; i++) {
      if (merged.length >= MAX_MERGED) break;
      const sub = words.filter((_, j) => j !== i).join(' ');
      if (!sub || tried.includes(sub)) continue;
      tried.push(sub);
      try {
        const r = await fetchImpl(`https://skills.sh/api/search?q=${encodeURIComponent(sub)}`);
        for (const s of normSkills(r)) {
          if (merged.length >= MAX_MERGED) break;
          if (!seen.has(s.id)) { merged.push(s); seen.add(s.id); }
        }
      } catch { /* 单个补全失败不影响主结果 */ }
    }
    exact = merged;
  } else {
    // 精确结果够多时，把 API 语义结果按安装量并进一个上限 25 的列表
    const all = normSkills(first);
    const seen = new Set(exact.map((s) => s.id));
    for (const s of all) {
      if (exact.length >= MAX_MERGED) break;
      if (!seen.has(s.id)) { exact.push(s); seen.add(s.id); }
    }
  }
  exact.sort((a, b) => b.installs - a.installs);
  return { query: q, queriesTried: tried, count: exact.length, results: exact };
}

function cmpInstalls(a, b) { return b.installs - a.installs; }

export async function inspectSkill(id, { fetchImpl = getJson, audit = true } = {}) {
  const parts = String(id).split('/').filter(Boolean);
  if (parts.length < 3) throw new Error('id 格式应为 owner/repo/skillId，例如 vercel-labs/agent-skills/react-best-practices');
  const skillId = parts.pop();
  const repo = parts.join('/');
  const out = { id: String(id), repo, skillId, checkedAt: new Date().toISOString(), warnings: [] };
  // 1) 仓库信息
  try {
    const info = await fetchImpl(`https://api.github.com/repos/${repo}`);
    out.repoInfo = { stars: Number(info.stargazers_count || 0), archived: Boolean(info.archived), license: info.license?.spdx_id || 'UNKNOWN', branch: info.default_branch || 'main', pushedAt: info.pushed_at || null };
  } catch (e) {
    out.repoInfo = { stars: 0, license: 'UNKNOWN', branch: 'main', error: String(e.message || e) };
    out.warnings.push(`GitHub 仓库信息获取失败：${e.message || e}`);
  }
  // 2) 文件树（真实拉取候选文件清单）
  const branch = out.repoInfo.branch || 'main';
  let files = [];
  try {
    const tree = await fetchImpl(`https://api.github.com/repos/${repo}/git/trees/${encodeURIComponent(branch)}?recursive=1`);
    const entries = Array.isArray(tree.tree) ? tree.tree : [];
    const candidates = entries.filter((e) => e.type === 'blob' && (e.path === `${skillId}/SKILL.md` || e.path.endsWith(`/${skillId}/SKILL.md`)));
    if (candidates.length) {
      const dir = candidates[0].path.slice(0, -'/SKILL.md'.length);
      out.skillDir = dir;
      files = entries.filter((e) => e.type === 'blob' && e.path.startsWith(dir + '/')).map((e) => e.path.slice(dir.length + 1));
    } else {
      out.warnings.push(`在仓库默认分支 ${branch} 里没找到 ${skillId}/SKILL.md（可能嵌套更深或分支不同）`);
    }
  } catch (e) {
    out.warnings.push(`GitHub 文件树获取失败：${e.message || e}`);
  }
  out.files = files.slice(0, 200);
  out.fileCount = files.length;
  // 3) 读 SKILL.md 头部（只读，不执行）
  out.skill = { name: null, description: null };
  if (out.skillDir) {
    try {
      const r = await fetch(`https://raw.githubusercontent.com/${repo}/${branch}/${out.skillDir}/SKILL.md`, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(12000) });
      if (r.ok) {
        const text = (await r.text()).slice(0, 8000);
        const m = text.match(/^---\r?\n([\s\S]*?)\r?\n---/);
        if (m) {
          const nm = m[1].match(/^name:\s*(.+)$/m);
          const dm = m[1].match(/^description:\s*(.+)$/m);
          out.skill.name = nm ? nm[1].trim().replace(/^["']|["']$/g, '') : null;
          out.skill.description = dm ? dm[1].trim().replace(/^["']|["']$/g, '').slice(0, 400) : null;
        }
        out.skill.hasScriptsDir = files.some((f) => f.startsWith('scripts/') || f.endsWith('.py') || f.endsWith('.sh') || f.endsWith('.mjs') || f.endsWith('.js'));
        out.skill.mentions = {
          python: /\bpython3?\b|\.py\b/i.test(text),
          node: /\b(npx|npm|node)\b/i.test(text),
          ffmpeg: /ffmpeg|ffprobe/i.test(text),
          browser: /playwright|puppeteer|browser/i.test(text),
          mcp: /\bMCP\b/.test(text),
        };
      }
    } catch (e) { out.warnings.push(`SKILL.md 读取失败：${e.message || e}`); }
  }
  // 4) 审计（失败/超时标 unknown，绝不标 safe）
  out.audit = 'unknown';
  if (audit) {
    try {
      const a = await fetchImpl(`https://skills.sh/tele/audit?owner=${encodeURIComponent(parts[0])}&repo=${encodeURIComponent(parts.slice(1).join('/'))}&skill=${encodeURIComponent(skillId)}`, { timeout: 6000 });
      const status = String(a?.status || a?.verdict || a?.result || '').toLowerCase();
      if (['safe', 'pass', 'passed', 'clean'].includes(status)) out.audit = 'safe';
      else if (['warn', 'warning', 'risky', 'flagged'].includes(status)) out.audit = 'risky';
      else if (['fail', 'failed', 'unsafe', 'malicious'].includes(status)) out.audit = 'unsafe';
      else out.audit = 'unknown';
    } catch {
      out.audit = 'unknown';
    }
  }
  // 5) 七端兼容分级
  const text = `${out.skill.description || ''}`;
  const hasScripts = Boolean(out.skill.hasScriptsDir) || (out.skill.mentions && Object.values(out.skill.mentions).some(Boolean));
  const needsLocal = Boolean(out.skill.mentions?.python || out.skill.mentions?.node || out.skill.mentions?.ffmpeg);
  const localGrade = hasScripts ? (needsLocal ? '完整可用（需要本机 Python/Node/ffmpeg，缺工具时只能用提示词部分）' : '完整可用（含脚本）') : '完整可用（纯提示词）';
  const cloudGrade = hasScripts && needsLocal ? '部分可用（云端沙箱通常跑不了本机脚本，只用提示词部分或接远程 MCP）' : '完整可用（纯提示词）';
  out.compat = {
    codex: localGrade, claude: localGrade, dsh: localGrade, gemini: localGrade, workbuddy: localGrade, doubao: localGrade,
    chatgpt: cloudGrade,
  };
  // 6) 综合推荐分（0-100）与理由
  const stars = out.repoInfo.stars || 0;
  const installs = Number(out.installs || 0);
  let score = 40;
  if (installs >= 1000) score += 20; else if (installs >= 100) score += 10;
  if (stars >= 1000) score += 20; else if (stars >= 100) score += 10;
  if (out.repoInfo.license && out.repoInfo.license !== 'UNKNOWN') score += 10;
  if (out.audit === 'safe') score += 10; else if (out.audit === 'risky' || out.audit === 'unsafe') score -= 25;
  if (out.repoInfo.archived) score -= 10;
  if (out.warnings.length) score -= 5 * Math.min(out.warnings.length, 3);
  out.score = Math.max(0, Math.min(100, score));
  void cmpInstalls; void text; void path;
  return out;
}

// ---------- CLI ----------
const isMain = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'));
if (isMain) {
  const args = process.argv.slice(2);
  const cmd = args[0];
  const jsonMode = args.includes('--json');
  const rest = args.slice(1).filter((a) => !a.startsWith('--'));
  try {
    if (cmd === 'search') {
      const r = await searchSkills(rest.join(' '));
      if (jsonMode) console.log(JSON.stringify(r, null, 2));
      else {
        console.log(`搜到 ${r.count} 个候选（实际查询：${r.queriesTried.map((q) => `"${q}"`).join(' / ')}）`);
        for (const s of r.results) console.log(`- ${s.id}  ★${s.installs}  ${s.name}`);
      }
    } else if (cmd === 'inspect') {
      const id = rest[0];
      if (!id) throw new Error('用法: node find.mjs inspect <owner/repo/skillId>');
      const r = await inspectSkill(id, { audit: !args.includes('--no-audit') });
      if (jsonMode) console.log(JSON.stringify(r, null, 2));
      else {
        console.log(`${r.id}（推荐分 ${r.score}/100）`);
        console.log(`仓库: ${r.repo}  stars=${r.repoInfo.stars}  license=${r.repoInfo.license}  archived=${r.repoInfo.archived}  审计=${r.audit}`);
        console.log(`文件 ${r.fileCount} 个：${r.files.slice(0, 12).join(', ')}${r.fileCount > 12 ? ' ...' : ''}`);
        console.log('七端兼容：');
        for (const [k, v] of Object.entries(r.compat)) console.log(`  ${k.padEnd(10)} ${v}`);
        for (const w of r.warnings) console.log('  ⚠ ' + w);
      }
    } else {
      console.log('用法:\n  node find.mjs search <关键词...> [--json]\n  node find.mjs inspect <owner/repo/skillId> [--json] [--no-audit]');
    }
  } catch (e) {
    console.error('出错:', e.message || e);
    process.exit(1);
  }
}