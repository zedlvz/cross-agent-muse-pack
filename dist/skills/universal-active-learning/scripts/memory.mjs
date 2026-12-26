#!/usr/bin/env node
// 通用主动学习：记忆库读写（带文件锁 + 原子替换，多 AI 同时写不会写坏）
// 默认库：$HOME/.universal-active-learning/memory/methods.json
// 项目专属：--project <项目目录> → <项目>/.agent-learning/methods.json
// 环境变量 UNIVERSAL_LEARNING_DIR 可整体改库目录（测试/隔离用）
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import { redact } from './redact.mjs';

export function resolveStore({ project, home = os.homedir(), env = process.env } = {}) {
  if (project) return path.join(path.resolve(project), '.agent-learning', 'methods.json');
  if (env.UNIVERSAL_LEARNING_DIR) return path.join(path.resolve(env.UNIVERSAL_LEARNING_DIR), 'methods.json');
  return path.join(home, '.universal-active-learning', 'memory', 'methods.json');
}

function sleep(ms) { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms); }

export function withLock(storeFile, fn, { timeoutMs = 8000, staleMs = 15000 } = {}) {
  fs.mkdirSync(path.dirname(storeFile), { recursive: true });
  const lockFile = storeFile + '.lock';
  const start = Date.now();
  let fd = null;
  while (fd === null) {
    try {
      fd = fs.openSync(lockFile, 'wx');
      fs.writeSync(fd, JSON.stringify({ pid: process.pid, at: Date.now() }));
    } catch (e) {
      if (e.code !== 'EEXIST') throw e;
      try {
        const st = fs.statSync(lockFile);
        if (Date.now() - st.mtimeMs > staleMs) { fs.rmSync(lockFile, { force: true }); continue; }
      } catch {}
      if (Date.now() - start > timeoutMs) throw new Error(`等待记忆库锁超时: ${lockFile}`);
      sleep(25 + Math.floor(Math.random() * 40));
    }
  }
  try {
    return fn();
  } finally {
    try { fs.closeSync(fd); } catch {}
    try { fs.rmSync(lockFile, { force: true }); } catch {}
  }
}

export function readStore(storeFile) {
  try {
    const j = JSON.parse(fs.readFileSync(storeFile, 'utf8'));
    if (!Array.isArray(j.entries)) j.entries = [];
    return j;
  } catch {
    return { version: 1, entries: [] };
  }
}

export function writeStoreAtomic(storeFile, store) {
  const tmp = `${storeFile}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(store, null, 2), 'utf8');
  fs.renameSync(tmp, storeFile);
}

function mutate(storeFile, fn) {
  return withLock(storeFile, () => {
    const store = readStore(storeFile);
    const out = fn(store);
    writeStoreAtomic(storeFile, store);
    return out;
  });
}

function newId() {
  return crypto.randomUUID().slice(0, 8);
}

function scrub(v) {
  return v === undefined || v === null ? '' : redact(String(v)).text;
}

export function addMethod(storeFile, data) {
  if (!data.problem || !data.solution) throw new Error('至少要有 --problem 和 --solution');
  return mutate(storeFile, (store) => {
    const now = new Date().toISOString().slice(0, 10);
    const entry = {
      id: newId(),
      problem: scrub(data.problem),
      solution: scrub(data.solution),
      repo: scrub(data.repo),
      usage: scrub(data.usage),
      limits: scrub(data.limits),
      verify: scrub(data.verify),
      platform: scrub(data.platform),
      versions: scrub(data.versions),
      uses: 1,
      improvements: 0,
      upgrade: { status: 'none' },
      createdAt: now,
      updatedAt: now,
      lastUsedAt: now,
    };
    store.entries.push(entry);
    return entry;
  });
}

export function listMethods(storeFile) {
  return readStore(storeFile).entries;
}

export function searchMethods(storeFile, query) {
  const words = String(query || '').toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return listMethods(storeFile);
  return listMethods(storeFile).filter((e) => {
    const hay = [e.problem, e.solution, e.repo, e.usage, e.limits, e.platform, e.versions].join(' ').toLowerCase();
    return words.every((w) => hay.includes(w));
  });
}

export function useMethod(storeFile, id) {
  return mutate(storeFile, (store) => {
    const e = store.entries.find((x) => x.id === id);
    if (!e) throw new Error(`找不到方法 ${id}`);
    e.uses += 1;
    e.lastUsedAt = e.updatedAt = new Date().toISOString().slice(0, 10);
    return e;
  });
}

export function improveMethod(storeFile, id, note) {
  return mutate(storeFile, (store) => {
    const e = store.entries.find((x) => x.id === id);
    if (!e) throw new Error(`找不到方法 ${id}`);
    e.improvements += 1;
    e.updatedAt = new Date().toISOString().slice(0, 10);
    e.improveLog = e.improveLog || [];
    e.improveLog.push({ date: e.updatedAt, note: scrub(note) });
    return e;
  });
}

/** 达标才提议升级：使用 >=5 次且验证改进 >=2 次，且还没提议过 */
export function shouldProposeUpgrade(entry) {
  return entry.uses >= 5 && entry.improvements >= 2 && (!entry.upgrade || entry.upgrade.status === 'none');
}

export function markUpgrade(storeFile, id, { status, reply = '', skillName = '', skillPath = '' }) {
  return mutate(storeFile, (store) => {
    const e = store.entries.find((x) => x.id === id);
    if (!e) throw new Error(`找不到方法 ${id}`);
    const today = new Date().toISOString().slice(0, 10);
    e.upgrade = { ...(e.upgrade || {}), status, reply: scrub(reply), date: today };
    if (skillName) e.upgrade.skillName = skillName;
    if (skillPath) e.upgrade.skillPath = skillPath;
    if (status === 'upgraded') {
      e.upgradeLine = `${e.problem} → 已升级为 skill：${skillName}（路径：${skillPath}）`;
    }
    e.updatedAt = today;
    return e;
  });
}

/** 全局路由块：成对标记，重复写入幂等（不会重复追加） */
export const ROUTE_START = '<!-- universal-active-learning:start -->';
export const ROUTE_END = '<!-- universal-active-learning:end -->';

export function buildRouteBlock(entries) {
  const rows = entries.map((e) => `| ${e.trigger} | ${e.skill} |`).join('\n');
  return `${ROUTE_START}
## 主动学习（强制路由）

任务卡住、结果不符、反复报错、或因遇阻准备换方案、降低标准、请用户付费/补充信息时，调用 \`universal-active-learning\` 技能。同一问题已有流程在执行时，继续当前步骤。汇报完成前按用户最后确认的范围核对交付。

| 触发词 / 场景 | 调用的 skill |
| --- | --- |
${rows}
${ROUTE_END}`;
}

export function applyRouteBlock(file, block) {
  const old = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';
  const re = new RegExp(`${ROUTE_START}[\\s\\S]*?${ROUTE_END}`);
  let next;
  if (re.test(old)) next = old.replace(re, block);
  else next = (old ? old.replace(/\s*$/, '\n\n') : '') + block + '\n';
  const changed = next !== old;
  if (changed) {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const tmp = `${file}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, next, 'utf8');
    fs.renameSync(tmp, file);
  }
  return { file, changed };
}

export { redact };

// ---------- CLI ----------
const isMain = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'));
if (isMain) {
  const argv = process.argv.slice(2);
  const cmd = argv[0];
  const opt = (name) => { const i = argv.indexOf(`--${name}`); return i === -1 ? undefined : argv[i + 1]; };
  const storeFile = resolveStore({ project: opt('project') });
  const print = (o) => console.log(JSON.stringify(o, null, 2));
  try {
    if (cmd === 'list') print(listMethods(storeFile));
    else if (cmd === 'search') print(searchMethods(storeFile, argv.slice(1).filter((a) => !a.startsWith('--') && argv[argv.indexOf(a) - 1] !== '--project').join(' ')));
    else if (cmd === 'add') print(addMethod(storeFile, { problem: opt('problem'), solution: opt('solution'), repo: opt('repo'), usage: opt('usage'), limits: opt('limits'), verify: opt('verify'), platform: opt('platform'), versions: opt('versions') }));
    else if (cmd === 'use') print(useMethod(storeFile, argv[1]));
    else if (cmd === 'improve') print(improveMethod(storeFile, argv[1], opt('note') || ''));
    else if (cmd === 'upgrade') print(markUpgrade(storeFile, argv[1], { status: opt('status') || 'proposed', reply: opt('reply') || '', skillName: opt('skill-name') || '', skillPath: opt('skill-path') || '' }));
    else if (cmd === 'route') {
      const file = opt('file');
      const entries = String(opt('entries') || '任务卡住/结果不符/反复报错|universal-active-learning').split(';').filter(Boolean).map((s) => { const [trigger, skill] = s.split('|'); return { trigger: trigger.trim(), skill: (skill || 'universal-active-learning').trim() }; });
      print(applyRouteBlock(file, buildRouteBlock(entries)));
    } else {
      console.log(`用法: node memory.mjs <list|search|add|use|improve|upgrade|route> [--project <dir>] ...
  add --problem ... --solution ... [--repo ...] [--usage ...] [--limits ...] [--verify ...] [--platform ...] [--versions ...]
  use <id> | improve <id> --note <...> | upgrade <id> --status proposed|approved|declined|deferred|upgraded [--reply ...] [--skill-name ...] [--skill-path ...]
  route --file <AGENTS.md> [--entries "触发词|skill;..."]
库位置: ${storeFile}`);
    }
  } catch (e) {
    console.error('出错:', e.message);
    process.exit(1);
  }
}