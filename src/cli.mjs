#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { doctor, validateDist, planInstall, applyInstall, uninstall, loadLock, defaultDataDir } from './install.mjs';
import { buildExport } from './export.mjs';
import { TARGETS } from './targets.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = path.join(ROOT, 'dist', 'skills');

function parseArgs(argv) {
  const args = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith('--')) {
      const k = a.slice(2);
      const next = argv[i + 1];
      if (next && !next.startsWith('--')) { args[k] = next; i++; } else { args[k] = true; }
    } else args._.push(a);
  }
  return args;
}

function printPlan(plan) {
  const byAction = {};
  for (const e of plan.entries) (byAction[e.action] ||= []).push(e);
  console.log(`目标目录去重后共 ${new Set(plan.entries.map((e) => e.destDir)).size} 个目录，技能 ${plan.skills.length} 个，计划条目 ${plan.entries.length} 条`);
  for (const [action, list] of Object.entries(byAction)) {
    console.log(`\n[${action}] ${list.length} 条`);
    for (const e of list.slice(0, 40)) console.log(`  - ${e.skill} → ${e.destDir} (${e.targets.join('+')}) ${e.note || ''}`);
    if (list.length > 40) console.log(`  ... 另有 ${list.length - 40} 条`);
  }
  if (plan.skippedTargets.length) {
    console.log('\n不落盘的目标：');
    for (const s of plan.skippedTargets) console.log(`  - ${s.target}: ${s.note}`);
  }
}

const args = parseArgs(process.argv.slice(2));
const cmd = args._[0] || 'help';
const distDir = args.dist ? path.resolve(args.dist) : DIST;
const home = args.home ? path.resolve(args.home) : os.homedir();
const dataDir = args['data-dir'] ? path.resolve(args['data-dir']) : defaultDataDir(home);

try {
  if (cmd === 'help' || args.help) {
    console.log(`cross-agent-muse-pack CLI
用法:
  node src/cli.mjs doctor [--json]
  node src/cli.mjs validate
  node src/cli.mjs install --all [--scope user|project] [--project <dir>] [--dry-run|--apply] [--mode copy|link] [--force]
  node src/cli.mjs install --target codex,workbuddy,doubao --apply
  node src/cli.mjs uninstall [--skill name] [--apply]
  node src/cli.mjs export [--desktop <dir>]
可用目标: ${TARGETS.join(', ')}`);
  } else if (cmd === 'doctor') {
    const r = doctor({ home, distDir, projectDir: args.project || process.cwd() });
    if (args.json) console.log(JSON.stringify(r, null, 2));
    else {
      console.log(`平台 ${r.platform} / Node ${r.node} / 家目录 ${r.home}`);
      console.log('\n工具:');
      for (const [k, v] of Object.entries(r.tools)) console.log(`  ${k.padEnd(12)} ${v || '(未找到)'}`);
      console.log('\n七端目录:');
      for (const [t, ds] of Object.entries(r.targets)) {
        for (const d of ds) console.log(`  ${t.padEnd(10)} ${d.dir || '(无本地目录)'}  [${d.kind}]${d.dir ? (d.exists ? ' 已存在' : ' 不存在') : ''} ${d.note || ''}`);
      }
      console.log(`\n技能包校验: ${r.valid ? '通过' : '未通过'}（${r.skills.length} 个技能）`);
      for (const e of r.errors) console.log(`  ✗ ${e}`);
      for (const b of r.brokenLinks) console.log(`  ✗ 断链 ${b}`);
      const lock = loadLock(dataDir);
      console.log(`lock 记录 ${Object.keys(lock.installs).length} 条：${path.join(dataDir, 'lock.json')}`);
    }
  } else if (cmd === 'validate') {
    const r = validateDist(distDir);
    console.log(`技能 ${r.skills.length} 个，frontmatter 错误 ${r.errors.length}，断链 ${r.brokenLinks.length}`);
    for (const e of r.errors) console.log(`  ✗ ${e}`);
    for (const b of r.brokenLinks) console.log(`  ✗ ${b}`);
    process.exitCode = r.ok ? 0 : 1;
  } else if (cmd === 'install') {
    const targets = args.all ? [...TARGETS] : String(args.target || '').split(',').map((s) => s.trim()).filter(Boolean);
    if (!targets.length) { console.error('请指定 --all 或 --target codex,claude,...'); process.exit(2); }
    const scope = args.scope || 'user';
    const plan = planInstall({
      home, distDir, projectDir: args.project || process.cwd(), scope, targets, dataDir,
      doubaoWorkspace: args['doubao-workspace'] ? path.resolve(args['doubao-workspace']) : undefined,
      force: Boolean(args.force),
    });
    printPlan(plan);
    if (args.apply) {
      const results = applyInstall(plan, { mode: args.mode || 'copy', dataDir });
      const tally = {};
      for (const r of results) tally[r.result] = (tally[r.result] || 0) + 1;
      console.log('\n已执行:', JSON.stringify(tally));
      for (const r of results.filter((x) => x.result === 'failed')) console.log(`  ✗ ${r.skill} → ${r.destDir}: ${r.error}`);
      console.log(`lock 已写入: ${path.join(dataDir, 'lock.json')}`);
    } else {
      console.log('\n（这是 dry-run 预览，没有写任何文件；确认无误加 --apply 真正安装）');
    }
  } else if (cmd === 'uninstall') {
    const skills = args.skill ? String(args.skill).split(',').map((s) => s.trim()) : [];
    const rep = uninstall({ dataDir, skills, dryRun: !args.apply });
    for (const r of rep) console.log(`${r.skill} @ ${r.destDir}: 可删 ${r.removed} 个文件，保留用户改过的 ${r.keptUserModified.length} 个`);
    console.log(args.apply ? '已完成卸载' : '（预览，加 --apply 才真删）');
  } else if (cmd === 'export') {
    const desktopDir = args.desktop ? path.resolve(args.desktop) : path.join(os.homedir(), 'Desktop');
    const r = buildExport({ distDir, desktopDir, projectDir: ROOT, noticesFile: path.join(ROOT, 'THIRD_PARTY_NOTICES.md'), home });
    console.log(`导出包已生成: ${r.root}`);
    console.log(`zip 数: ${r.zips}，Python: ${r.python || '(未探测到)'}`);
  } else {
    console.error(`未知命令: ${cmd}`);
    process.exit(2);
  }
} catch (err) {
  console.error('出错:', err.message || err);
  process.exit(1);
}