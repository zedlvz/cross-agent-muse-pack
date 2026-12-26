import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const MEM = path.join(ROOT, 'dist', 'skills', 'universal-active-learning', 'scripts', 'memory.mjs');

function runNode(args, env) {
  return new Promise((resolve) => {
    const p = spawn(process.execPath, args, { env: { ...process.env, ...env }, stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '', err = '';
    p.stdout.on('data', (d) => (out += d));
    p.stderr.on('data', (d) => (err += d));
    p.on('close', (code) => resolve({ code, out, err }));
  });
}

test('记忆库并发写：8 个进程各写 3 条，36 条一条不丢', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'active-learning-'));
  const env = { UNIVERSAL_LEARNING_DIR: dir };
  const jobs = [];
  for (let i = 0; i < 8; i++) {
    jobs.push((async () => {
      for (let j = 0; j < 3; j++) {
        const r = await runNode([MEM, 'add', '--problem', `并发问题-${i}-${j}`, '--solution', `方案-${i}-${j}`], env);
        assert.equal(r.code, 0, r.err);
      }
    })());
  }
  await Promise.all(jobs);
  const r = await runNode([MEM, 'list'], env);
  assert.equal(r.code, 0, r.err);
  const list = JSON.parse(r.out);
  assert.equal(list.length, 24);
  assert.equal(new Set(list.map((e) => e.id)).size, 24);
  const files = fs.readdirSync(dir);
  assert.ok(!files.some((f) => f.endsWith('.lock')), '锁文件应被清理');
  assert.ok(!files.some((f) => f.endsWith('.tmp')), '临时文件不应残留');
  fs.rmSync(dir, { recursive: true, force: true });
});

test('记忆库：add 自动脱敏、use/improve 计数、达标判定', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'active-learning-'));
  const env = { UNIVERSAL_LEARNING_DIR: dir };
  const add = await runNode([MEM, 'add', '--problem', '部署失败', '--solution', '用 sk-proj-abcdefghijklmnop0123456789 重试，联系 me@example.com'], env);
  assert.equal(add.code, 0, add.err);
  const entry = JSON.parse(add.out);
  assert.ok(!entry.solution.includes('sk-proj-'));
  assert.ok(!entry.solution.includes('me@example.com'));
  for (let i = 0; i < 4; i++) await runNode([MEM, 'use', entry.id], env);
  await runNode([MEM, 'improve', entry.id, '--note', '加了超时'], env);
  await runNode([MEM, 'improve', entry.id, '--note', '换镜像'], env);
  const s = await runNode([MEM, 'search', '部署'], env);
  const found = JSON.parse(s.out);
  assert.equal(found.length, 1);
  assert.equal(found[0].uses, 5);
  assert.equal(found[0].improvements, 2);
  const { shouldProposeUpgrade } = await import('../dist/skills/universal-active-learning/scripts/memory.mjs');
  assert.equal(shouldProposeUpgrade(found[0]), true);
  const up = await runNode([MEM, 'upgrade', entry.id, '--status', 'proposed'], env);
  assert.equal(JSON.parse(up.out).upgrade.status, 'proposed');
  fs.rmSync(dir, { recursive: true, force: true });
});