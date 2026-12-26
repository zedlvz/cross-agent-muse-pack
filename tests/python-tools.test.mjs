import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SK = path.join(ROOT, 'dist', 'skills');
const NODE = process.execPath;

function py(args, opts = {}) {
  const r = spawnSync('py', ['-3', '-X', 'utf8', ...args], { encoding: 'utf8', ...opts });
  return { code: r.status, out: r.stdout || '', err: r.stderr || '' };
}

test('muse-xkit：上游离线单测（Windows 上的预期差异：POSIX /tmp、symlink 权限、chmod 0600）', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'xkit-test-'));
  const r = spawnSync('py', ['-3', '-X', 'utf8', '-m', 'unittest', 'discover', '-s', 'tests'], {
    cwd: path.join(SK, 'muse-xkit'), encoding: 'utf8', timeout: 240000,
    env: { ...process.env, XKIT_STATE: path.join(tmp, 'state.json'), PYTHONUTF8: '1' },
  });
  const text = (r.stderr || '') + (r.stdout || '');
  const ran = text.match(/Ran (\d+) tests? in/);
  const fails = [...text.matchAll(/^(?:FAIL|ERROR): (\S+)/gm)].map((m) => m[1]);
  console.log('[xkit]', ran ? `Ran ${ran[1]} tests` : '', 'failed:', fails.length, fails.join(', '));
  assert.ok(ran && Number(ran[1]) === 141, '应跑满上游 141 个测试');
  // Windows 上有的测试假设 POSIX /tmp、symlink 特权、chmod 0600，只允许这几类失败，其余必须通过
  const expected = fails.every((n) => /symlink|atomic_write_sets_0600|worldwide_falls_back_to_tweets24/i.test(n));
  assert.ok(fails.length <= 4 && expected, `出现非预期失败: ${fails.join(', ')}`);
  try { fs.rmSync(tmp, { recursive: true, force: true }); } catch {}
});

test('py-run.mjs：能找到 Python 并解析输出 JSON（status --json 允许公网超时）', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'xkit-pyrun-'));
  const r = spawnSync(NODE, [path.join(SK, 'muse-xkit', 'scripts', 'py-run.mjs'), path.join(SK, 'muse-xkit', 'scripts', 'xkit.py'), 'status', '--json'], {
    encoding: 'utf8', timeout: 120000, cwd: tmp, env: { ...process.env, XKIT_STATE: path.join(tmp, 'state.json'), XKIT_STATUS_PROBE_CAP: '3' },
  });
  console.log('[py-run] exit=', r.status, 'stdout head=', (r.stdout || '').slice(0, 120).replace(/\n/g, ' '));
  assert.equal(r.status, 0, (r.stderr || r.stdout || '').slice(-500));
  const parsed = JSON.parse(r.stdout);
  assert.ok(parsed && typeof parsed === 'object');
  try { fs.rmSync(tmp, { recursive: true, force: true }); } catch {}
});

test('lieflat 桥接器：短文返回 TEXT_TOO_SHORT；长文生成 JSON + 对比报告，无 BOM/UTF-16', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'lieflat-test-'));
  const work = path.join(tmp, 'work');
  fs.mkdirSync(work);
  const short = path.join(tmp, 'short.md');
  fs.writeFileSync(short, '# 短文\n\n这是一段很短的文字，用来测试少于 500 汉字时的行为。\n', 'utf8');
  const bridge = path.join(SK, 'lieflat-less-ai-tone', 'scripts', 'bridge.py');
  const pyrun = path.join(SK, 'lieflat-less-ai-tone', 'scripts', 'py-run.mjs');
  const r1 = spawnSync(NODE, [pyrun, bridge, 'before', short, '--workdir', path.join(tmp, 'wd1')], { encoding: 'utf8', cwd: work, timeout: 60000 });
  const env1 = JSON.parse(r1.stdout);
  assert.equal(env1.ok, false);
  assert.equal(env1.code, 'TEXT_TOO_SHORT');

  // 长文：>=700 汉字，含对举、冒号结论、破折号
  const para = '这不是简单的工具升级，而是一次工作方式的改变。原因有两个：一是文档足够清楚，二是示例足够具体。真正的难点在于——很多人一开始就把问题想复杂了。团队需要的是能马上用的方案，而不是看起来漂亮却落不了地的计划。';
  const long = path.join(tmp, 'long.md');
  const body = Array.from({ length: 14 }, (_, i) => `第${i + 1}段。` + para).join('\n\n') + '\n';
  fs.writeFileSync(long, '# 长文\n\n' + body, 'utf8');
  const r2 = spawnSync(NODE, [pyrun, bridge, 'before', long, '--workdir', path.join(tmp, 'wd2')], { encoding: 'utf8', cwd: work, timeout: 60000 });
  const env2 = JSON.parse(r2.stdout);
  assert.equal(env2.ok, true, r2.stdout);
  const beforeJson = env2.json;
  // 用 Python 严格 UTF-8 读回，确认无 BOM
  const chk = py(['-c', 'import sys,json;b=open(sys.argv[1],"rb").read();assert not b.startswith(b"\\xef\\xbb\\xbf");assert not b.startswith(b"\\xff\\xfe");json.loads(b.decode("utf-8"));print("ok")', beforeJson]);
  assert.equal(chk.out.trim(), 'ok', chk.err);
  // 改后稿 → 对比报告
  const after = path.join(tmp, 'after.md');
  fs.writeFileSync(after, '# 长文\n\n' + body.replace(/这不是简单的工具升级，而是一次工作方式的改变。/g, '这是工作方式的改变。').replace(/——/g, '：'), 'utf8');
  const r3 = spawnSync(NODE, [pyrun, bridge, 'after', long, after, '--workdir', path.join(tmp, 'wd3')], { encoding: 'utf8', cwd: work, timeout: 90000 });
  const env3 = JSON.parse(r3.stdout);
  assert.equal(env3.ok, true, r3.stdout);
  assert.ok(fs.existsSync(env3.out), '对比报告应生成');
  assert.ok(env3.out.endsWith('.md'));
  console.log('[lieflat] before meta=', JSON.stringify(env2.meta), 'report=', env3.out);
  fs.rmSync(tmp, { recursive: true, force: true });
});

test('video_tools.py：ffmpeg 造两段不同规格视频 → concat 自动统一规格、probe 误差合理、抽帧非空', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'video-test-'));
  const seg1 = path.join(tmp, 'seg1.mp4');
  const seg2 = path.join(tmp, 'seg2.mp4');
  // 造测试素材用 mpeg4（各发行版都带），统一转码那步由 video_tools.py 自己挑可用编码器
  let r = spawnSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'lavfi', '-i', 'testsrc=size=320x240:rate=25', '-f', 'lavfi', '-i', 'sine=frequency=440:sample_rate=44100', '-t', '2', '-c:v', 'mpeg4', '-q:v', '3', '-pix_fmt', 'yuv420p', '-c:a', 'aac', seg1], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  r = spawnSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'lavfi', '-i', 'color=c=blue:size=640x360:rate=30', '-t', '1.5', '-c:v', 'mpeg4', '-q:v', '3', '-pix_fmt', 'yuv420p', seg2], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);

  const vt = path.join(SK, 'universal-video-lab', 'scripts', 'video_tools.py');
  const pyrun = path.join(SK, 'universal-video-lab', 'scripts', 'py-run.mjs');
  const call = (args) => {
    const res = spawnSync(NODE, [pyrun, vt, ...args], { encoding: 'utf8', cwd: tmp, timeout: 120000 });
    assert.equal(res.status, 0, res.stderr + res.stdout);
    return JSON.parse(res.stdout);
  };
  const p1 = call(['probe', seg1]);
  assert.equal(p1.ok, true);
  assert.equal(p1.width, 320);
  const out = path.join(tmp, 'full.mp4');
  const c = call(['concat', out, seg1, seg2]);
  console.log('[video concat]', JSON.stringify({ method: c.method, expected: c.expected_duration, got: c.duration, diff: c.duration_diff, w: c.width, h: c.height, fps: c.fps }));
  assert.equal(c.ok, true);
  assert.equal(c.method, 'normalize');
  assert.equal(c.width, 640);
  assert.ok(Math.abs(c.duration_diff) <= 0.6, `时长误差过大: ${c.duration_diff}`);
  const fr = call(['frames', out, '4', path.join(tmp, 'frames'), 'full']);
  assert.equal(fr.frames.length, 4);
  for (const f of fr.frames) assert.ok(f.bytes > 0 && fs.existsSync(f.file));
  const lf = call(['last-frame', out, path.join(tmp, 'last.png')]);
  assert.ok(lf.bytes > 0 && fs.existsSync(lf.file));
  // 边界：抽帧数量 21 应拒绝
  const bad = spawnSync(NODE, [pyrun, vt, 'frames', out, '21'], { encoding: 'utf8', cwd: tmp });
  assert.notEqual(bad.status, 0);
  assert.equal(JSON.parse(bad.stdout).code, 'BAD_COUNT');
  // 相同规格直接 copy
  const same = call(['concat', path.join(tmp, 'same.mp4'), seg1, seg1]);
  assert.equal(same.method, 'copy');
  fs.rmSync(tmp, { recursive: true, force: true });
});

test('universal-find-skills：真实搜索 + 核验（可联网）', () => {
  const find = path.join(SK, 'universal-find-skills', 'scripts', 'find.mjs');
  const s = spawnSync(NODE, [find, 'search', 'react performance', '--json'], { encoding: 'utf8', timeout: 60000 });
  assert.equal(s.status, 0, s.stderr);
  const res = JSON.parse(s.stdout);
  assert.ok(res.count > 0 && res.count <= 25);
  assert.ok(res.results.some((x) => /react/i.test(x.name)));
  const ins = spawnSync(NODE, [find, 'inspect', 'vercel-labs/agent-skills/react-best-practices', '--json'], { encoding: 'utf8', timeout: 90000 });
  assert.equal(ins.status, 0, ins.stderr);
  const info = JSON.parse(ins.stdout);
  console.log('[find-skills inspect]', JSON.stringify({ stars: info.repoInfo.stars, license: info.repoInfo.license, audit: info.audit, files: info.fileCount, score: info.score }));
  assert.ok(info.fileCount > 0, '应真实拉到候选文件清单');
  assert.ok(['unknown', 'safe', 'risky', 'unsafe'].includes(info.audit));
  assert.equal(Object.keys(info.compat).length, 7);
  assert.ok(info.score >= 0 && info.score <= 100);
});