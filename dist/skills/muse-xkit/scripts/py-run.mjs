#!/usr/bin/env node
// 跨平台 Python 启动器：node py-run.mjs <script.py> [参数...]
// Windows 优先实测 py -3（会排除微软商店占位程序），再试 python / python3。
// 不做 shell 拼串，全部用参数数组传给子进程，路径带空格或中文也安全。
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

function tryPython(cmd, prefix, probe) {
  try {
    const r = spawnSync(cmd, [...prefix, '-c', probe], { encoding: 'utf8', timeout: 8000, stdio: ['ignore', 'pipe', 'pipe'] });
    if (r.error || r.status !== 0) return null;
    const exe = (r.stdout || '').trim().split(/\r?\n/).pop();
    if (!exe) return null;
    if (/windowsapps/i.test(exe) || /Windows Store/i.test(r.stderr || '')) return null; // 微软商店占位程序
    return { cmd, prefix, exe };
  } catch {
    return null;
  }
}

export function findPython() {
  const probe = 'import sys;print(sys.executable);sys.stderr.write("ok:%d.%d"%(sys.version_info[0],sys.version_info[1]))';
  const cands = [];
  if (process.env.MUSE_PYTHON) cands.push([process.env.MUSE_PYTHON, []]);
  if (process.platform === 'win32') {
    cands.push(['py', ['-3']]);
    cands.push(['python', []]);
    cands.push(['python3', []]);
  } else {
    cands.push(['python3', []]);
    cands.push(['python', []]);
  }
  for (const [cmd, prefix] of cands) {
    const r = tryPython(cmd, prefix, probe);
    if (r) return r;
  }
  return null;
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'));
if (isMain) {
  const [, , script, ...rest] = process.argv;
  if (!script) {
    console.error('用法: node py-run.mjs <script.py> [参数...]');
    process.exit(2);
  }
  const py = findPython();
  if (!py) {
    console.error('找不到可用的 Python 3（已试 py -3 / python / python3）。请装 Python 3.9+ 或设置环境变量 MUSE_PYTHON 指向 python.exe。');
    process.exit(2);
  }
  const scriptPath = path.resolve(process.cwd(), script);
  if (!fs.existsSync(scriptPath)) {
    console.error(`脚本不存在: ${scriptPath}`);
    process.exit(2);
  }
  const r = spawnSync(py.cmd, [...py.prefix, '-X', 'utf8', scriptPath, ...rest], {
    stdio: 'inherit',
    env: { ...process.env, PYTHONUTF8: '1', PYTHONIOENCODING: 'utf-8', PYTHONLEGACYWINDOWSSTDIO: '0' },
  });
  if (r.error) {
    console.error('启动 Python 失败:', r.error.message);
    process.exit(1);
  }
  process.exit(r.status ?? 1);
}