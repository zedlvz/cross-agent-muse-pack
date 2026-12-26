import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import os from 'node:os';
import fs from 'node:fs';
import { parseFrontmatter, stringifyFrontmatter, normalizeFrontmatter, slugify, validateSkillMeta } from '../src/frontmatter.mjs';
import { resolveTargetDirs, detectDoubaoDirs, TARGETS } from '../src/targets.mjs';
import { zipDirectory } from '../src/zip.mjs';

test('frontmatter 解析：中文引号、嵌套 metadata、数组', () => {
  const text = `---\nname: demo-skill\ndescription: "中文触发：做某事"\nmetadata:\n  version: "1.0.0"\n  author: me\n---\n\n# 正文\n`;
  const { data, body } = parseFrontmatter(text);
  assert.equal(data.name, 'demo-skill');
  assert.equal(data.description, '中文触发：做某事');
  assert.equal(data.metadata.version, '1.0.0');
  assert.ok(body.startsWith('\n# 正文'));
});

test('frontmatter 规范化：中文 name 转 slug，version 收进 metadata，metadata 值转字符串', () => {
  assert.equal(slugify('视频 提示词 Lab!'), 'lab');
  assert.equal(slugify('视频提示词'), 'skill');
  assert.equal(slugify('My Skill'), 'my-skill');
  const r = normalizeFrontmatter({ name: '视频技能', description: '做视频', version: 4.1, metadata: { n: 2 } }, 'video-skill', { strict: true });
  assert.equal(r.data.name, 'video-skill');
  assert.equal(r.data.metadata.version, '4.1');
  assert.equal(r.data.metadata.n, '2');
  assert.equal(typeof r.data.metadata.version, 'string');
  assert.deepEqual(validateSkillMeta(r.data, 'video-skill'), []);
});

test('frontmatter 校验：目录名不一致 / 缺 description 报错', () => {
  assert.ok(validateSkillMeta({ name: 'a', description: 'x' }, 'b').some((e) => e.includes('不一致')));
  assert.ok(validateSkillMeta({ name: 'a' }, 'a').some((e) => e.includes('description')));
});

test('七端目录映射：user / project', () => {
  const home = path.join(os.tmpdir(), 'fake-home', 'u');
  const proj = path.join(os.tmpdir(), 'fake-proj');
  const shared = path.join(home, '.agents', 'skills');
  assert.equal(resolveTargetDirs('codex', { home })[0].dir, shared);
  assert.equal(resolveTargetDirs('dsh', { home })[0].dir, shared);
  assert.equal(resolveTargetDirs('gemini', { home })[0].dir, shared);
  assert.equal(resolveTargetDirs('claude', { home, env: {} })[0].dir, path.join(home, '.claude', 'skills'));
  assert.equal(resolveTargetDirs('claude', { home, env: { CLAUDE_CONFIG_DIR: path.join(home, 'cc') } })[0].dir, path.join(home, 'cc', 'skills'));
  assert.equal(resolveTargetDirs('workbuddy', { home })[0].dir, path.join(home, '.workbuddy', 'skills'));
  // project scope 各自独立
  assert.equal(resolveTargetDirs('codex', { home, projectDir: proj, scope: 'project' })[0].dir, path.join(proj, '.agents', 'skills'));
  assert.equal(resolveTargetDirs('claude', { home, projectDir: proj, scope: 'project' })[0].dir, path.join(proj, '.claude', 'skills'));
  assert.equal(resolveTargetDirs('workbuddy', { home, projectDir: proj, scope: 'project' })[0].dir, path.join(proj, '.workbuddy', 'skills'));
  // chatgpt 不写本地
  const cg = resolveTargetDirs('chatgpt', { home })[0];
  assert.equal(cg.dir, null);
  assert.equal(cg.kind, 'export-only');
  assert.equal(TARGETS.length, 7);
});

test('豆包本地目录探测：只认 Profile 下的 .user_skills，多个 Profile 都探测', () => {
  const home = path.join(os.tmpdir(), `fake-doubao-${Date.now()}`);
  const lad = path.join(home, 'LocalAppData');
  const p1 = path.join(lad, 'Doubao', 'User Data', 'Profile 1', '.doubao', 'agent_mode', 'workspace', '.user_skills');
  const p2 = path.join(lad, 'Doubao', 'User Data', 'Profile 2', '.doubao', 'agent_mode', 'workspace', '.user_skills');
  fs.mkdirSync(p1, { recursive: true });
  fs.mkdirSync(p2, { recursive: true });
  const dirs = detectDoubaoDirs({ home, platform: 'win32', localAppData: lad });
  assert.equal(dirs.length, 2);
  assert.ok(dirs.includes(p1) && dirs.includes(p2));
  fs.rmSync(home, { recursive: true, force: true });
});

test('zip 生成：能解出原内容', async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'zip-test-'));
  const src = path.join(tmp, 'demo');
  fs.mkdirSync(path.join(src, 'sub'), { recursive: true });
  fs.writeFileSync(path.join(src, 'SKILL.md'), '---\nname: demo\ndescription: 测试\n---\n你好\n');
  fs.writeFileSync(path.join(src, 'sub', 'a.txt'), 'abc');
  const z = path.join(tmp, 'demo.zip');
  const r = zipDirectory(src, z, { rootPrefix: 'demo' });
  assert.equal(r.entries, 2);
  const buf = fs.readFileSync(z);
  assert.equal(buf.readUInt32LE(0), 0x04034b50);
  assert.ok(buf.includes(Buffer.from('demo/SKILL.md')));
  assert.ok(buf.includes(Buffer.from('demo/sub/a.txt')));
  fs.rmSync(tmp, { recursive: true, force: true });
});

test('redact 脱敏：常见密钥与隐私都被拦截', async () => {
  const { redact } = await import('../dist/skills/universal-active-learning/scripts/redact.mjs');
  const raw = '调用 sk-proj-abcdefghijklmnop0123456789 和 ghp_abcdefghijklmnopqrstuvwx1234，Bearer abcdef1234567890，Cookie: sid=xyz，邮箱 me@example.com，路径 C:\\Users\\lvz\\proj，内网 192.168.1.20:8080';
  const r = redact(raw);
  assert.ok(r.hits.includes('openai-key'));
  assert.ok(r.hits.includes('github-token'));
  assert.ok(r.hits.includes('bearer'));
  assert.ok(r.hits.includes('cookie'));
  assert.ok(r.hits.includes('email'));
  assert.ok(r.hits.includes('win-user-path'));
  assert.ok(r.hits.includes('private-ip'));
  assert.ok(!r.text.includes('sk-proj-abcdefghijklmnop'));
  assert.ok(!r.text.includes('me@example.com'));
  assert.ok(!r.text.includes('lvz'));
});

test('路由块幂等：写两次不会重复追加', async () => {
  const { buildRouteBlock, applyRouteBlock } = await import('../dist/skills/universal-active-learning/scripts/memory.mjs');
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'route-test-'));
  const f = path.join(tmp, 'AGENTS.md');
  fs.writeFileSync(f, '# 我的 AGENTS\n原有内容\n');
  const block = buildRouteBlock([{ trigger: '任务卡住', skill: 'universal-active-learning' }]);
  const r1 = applyRouteBlock(f, block);
  assert.equal(r1.changed, true);
  const t1 = fs.readFileSync(f, 'utf8');
  const r2 = applyRouteBlock(f, block);
  assert.equal(r2.changed, false);
  const t2 = fs.readFileSync(f, 'utf8');
  assert.equal(t1, t2);
  assert.equal((t2.match(/universal-active-learning:start/g) || []).length, 1);
  fs.rmSync(tmp, { recursive: true, force: true });
});