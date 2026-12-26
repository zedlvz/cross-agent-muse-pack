import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { planInstall, applyInstall, uninstall, loadLock, validateDist, scanDist } from '../src/install.mjs';

const DIST = path.resolve('dist', 'skills');

function fakeHome() {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'muse-pack-home-'));
  const lad = path.join(home, 'AppData', 'Local');
  const doubao = path.join(lad, 'Doubao', 'User Data', 'Profile 1', '.doubao', 'agent_mode', 'workspace', '.user_skills');
  fs.mkdirSync(doubao, { recursive: true });
  return { home, lad, doubao, dataDir: path.join(home, '.cross-agent-muse-pack') };
}

test('dist 校验：19 个技能、frontmatter 与相对链接全部通过', () => {
  const r = validateDist(DIST);
  assert.equal(r.errors.length, 0, r.errors.join('\n'));
  assert.equal(r.brokenLinks.length, 0, r.brokenLinks.join('\n'));
  assert.equal(r.skills.length, 19);
  for (const s of r.skills) assert.equal(s.name, s.dirName);
});

test('安装：codex/dsh/gemini 共享 .agents/skills 去重，一次写入三端生效', () => {
  const env = fakeHome();
  const plan = planInstall({ home: env.home, distDir: DIST, dataDir: env.dataDir, targets: ['codex', 'dsh', 'gemini'], platform: 'win32', localAppData: env.lad });
  const shared = plan.entries.filter((e) => e.destDir.startsWith(path.join(env.home, '.agents', 'skills')));
  assert.equal(shared.length, 19);
  assert.ok(shared.every((e) => e.targets.includes('codex') && e.targets.includes('dsh') && e.targets.includes('gemini')));
  assert.equal(new Set(plan.entries.map((e) => e.destDir)).size, 19);
  const results = applyInstall(plan, { dataDir: env.dataDir });
  assert.equal(results.filter((r) => r.result === 'installed').length, 19);
  const dest = path.join(env.home, '.agents', 'skills', 'universal-active-learning');
  assert.ok(fs.existsSync(path.join(dest, 'SKILL.md')));
  const lock = loadLock(env.dataDir);
  assert.equal(Object.keys(lock.installs).length, 19);
  fs.rmSync(env.home, { recursive: true, force: true });
});

test('重复安装幂等：第二次全部 skip-same', () => {
  const env = fakeHome();
  const opts = { home: env.home, distDir: DIST, dataDir: env.dataDir, targets: ['workbuddy'], platform: 'win32', localAppData: env.lad };
  applyInstall(planInstall(opts), { dataDir: env.dataDir });
  const plan2 = planInstall(opts);
  assert.ok(plan2.entries.every((e) => e.action === 'skip-same'));
  const res2 = applyInstall(plan2, { dataDir: env.dataDir });
  assert.ok(res2.every((r) => r.result === 'unchanged'));
  fs.rmSync(env.home, { recursive: true, force: true });
});

test('保护非本工具的同名目录：skip-foreign 且不覆盖', () => {
  const env = fakeHome();
  const wb = path.join(env.home, '.workbuddy', 'skills');
  const foreign = path.join(wb, 'muse-xkit');
  fs.mkdirSync(foreign, { recursive: true });
  fs.writeFileSync(path.join(foreign, 'SKILL.md'), '别人的技能\n');
  const plan = planInstall({ home: env.home, distDir: DIST, dataDir: env.dataDir, targets: ['workbuddy'], platform: 'win32', localAppData: env.lad });
  const entry = plan.entries.find((e) => e.destDir === foreign);
  assert.equal(entry.action, 'skip-foreign');
  applyInstall(plan, { dataDir: env.dataDir });
  assert.equal(fs.readFileSync(path.join(foreign, 'SKILL.md'), 'utf8'), '别人的技能\n');
  fs.rmSync(env.home, { recursive: true, force: true });
});

test('同内容非本工具安装的目录：adopt-same 登记，不重复复制', () => {
  const env = fakeHome();
  const wb = path.join(env.home, '.workbuddy', 'skills');
  fs.mkdirSync(wb, { recursive: true });
  const src = path.join(DIST, 'universal-find-skills');
  fs.cpSync(src, path.join(wb, 'universal-find-skills'), { recursive: true });
  const plan = planInstall({ home: env.home, distDir: DIST, dataDir: env.dataDir, targets: ['workbuddy'], platform: 'win32', localAppData: env.lad });
  assert.equal(plan.entries.find((e) => e.skill === 'universal-find-skills').action, 'adopt-same');
  applyInstall(plan, { dataDir: env.dataDir });
  assert.ok(loadLock(env.dataDir).installs[path.join(wb, 'universal-find-skills')]);
  fs.rmSync(env.home, { recursive: true, force: true });
});

test('卸载：不误删用户改过的文件，其余文件删干净并清理空目录', () => {
  const env = fakeHome();
  const opts = { home: env.home, distDir: DIST, dataDir: env.dataDir, targets: ['workbuddy'], platform: 'win32', localAppData: env.lad };
  applyInstall(planInstall(opts), { dataDir: env.dataDir });
  const dest = path.join(env.home, '.workbuddy', 'skills', 'universal-active-learning');
  const edited = path.join(dest, 'SKILL.md');
  fs.appendFileSync(edited, '\n用户自己加的备注\n');
  const rep = uninstall({ dataDir: env.dataDir, skills: ['universal-active-learning'], dryRun: true });
  assert.equal(rep.length, 1);
  assert.ok(rep[0].keptUserModified.includes('SKILL.md'));
  assert.ok(rep[0].removed > 0);
  uninstall({ dataDir: env.dataDir, skills: ['universal-active-learning'] });
  assert.ok(fs.existsSync(edited), '用户改过的文件应保留');
  assert.ok(!fs.existsSync(path.join(dest, 'scripts', 'memory.mjs')));
  // 未改过的技能整个删掉
  uninstall({ dataDir: env.dataDir, skills: ['universal-find-skills'] });
  assert.ok(!fs.existsSync(path.join(env.home, '.workbuddy', 'skills', 'universal-find-skills')));
  fs.rmSync(env.home, { recursive: true, force: true });
});

test('豆包本地目录与自定义 --doubao-workspace 都支持', () => {
  const env = fakeHome();
  const plan = planInstall({ home: env.home, distDir: DIST, dataDir: env.dataDir, targets: ['doubao'], platform: 'win32', localAppData: env.lad });
  assert.ok(plan.entries.length === 19);
  assert.ok(plan.entries.every((e) => e.destDir.startsWith(env.doubao)));
  const custom = path.join(env.home, 'my-doubao-skills');
  const plan2 = planInstall({ home: env.home, distDir: DIST, dataDir: env.dataDir, targets: ['doubao'], platform: 'win32', localAppData: env.lad, doubaoWorkspace: custom });
  assert.ok(plan2.entries.every((e) => e.destDir.startsWith(custom)));
  fs.rmSync(env.home, { recursive: true, force: true });
});

test('用户改过已安装技能后再 apply：默认跳过不覆盖', () => {
  const env = fakeHome();
  const opts = { home: env.home, distDir: DIST, dataDir: env.dataDir, targets: ['workbuddy'], platform: 'win32', localAppData: env.lad };
  applyInstall(planInstall(opts), { dataDir: env.dataDir });
  const f = path.join(env.home, '.workbuddy', 'skills', 'muse-xkit', 'SKILL.md');
  fs.appendFileSync(f, '\n我自己改的\n');
  const plan2 = planInstall(opts);
  assert.equal(plan2.entries.find((e) => e.skill === 'muse-xkit').action, 'skip-user-modified');
  fs.rmSync(env.home, { recursive: true, force: true });
});

test('scanDist：所有技能名与目录一致且 description 不超长', () => {
  const skills = scanDist(DIST);
  assert.equal(skills.length, 19);
  for (const s of skills) {
    assert.equal(s.name, s.dirName);
    assert.ok(s.data.description.length > 0 && s.data.description.length <= 1024);
  }
});