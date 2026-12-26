import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { execFileSync } from 'node:child_process';
import { zipDirectory } from './zip.mjs';
import { scanDist } from './install.mjs';

function write(file, text) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text, 'utf8');
}

export function detectPythonExe() {
  const tries = [['py', ['-3', '-c', 'import sys;print(sys.executable)']], ['python', ['-c', 'import sys;print(sys.executable)']]];
  for (const [cmd, args] of tries) {
    try {
      const out = execFileSync(cmd, args, { encoding: 'utf8', timeout: 8000, stdio: ['ignore', 'pipe', 'ignore'] }).trim();
      if (out && fs.existsSync(out) && !/WindowsApps/i.test(out)) return out;
    } catch {}
  }
  return '';
}

const SKILL_KIND = {
  'universal-active-learning': { upload: 'chatgpt', label: '主动学习' },
  'lieflat-less-ai-tone': { upload: 'chatgpt', label: '去 AI 味' },
  'muse-xkit': { upload: 'chatgpt', label: 'X 工具箱' },
  'universal-find-skills': { upload: 'chatgpt', label: '找技能' },
  'universal-video-lab': { upload: 'chatgpt', label: '视频提示词实验室' },
};

export function buildExport({ distDir, desktopDir = path.join(os.homedir(), 'Desktop'), projectDir, noticesFile, home = os.homedir() }) {
  const skills = scanDist(distDir);
  const root = path.join(desktopDir, 'cross-agent-muse-pack-导出包');
  fs.rmSync(root, { recursive: true, force: true });
  fs.mkdirSync(root, { recursive: true });
  const pyExe = detectPythonExe();
  const zipped = {};
  const makeZips = (folder) => {
    const dir = path.join(root, folder);
    fs.mkdirSync(dir, { recursive: true });
    for (const s of skills) {
      const zpath = path.join(dir, `${s.name}.zip`);
      if (!zipped[s.name]) zipped[s.name] = zipDirectory(s.dir, zpath, { rootPrefix: s.name });
      else fs.copyFileSync(zipped[s.name].file, zpath);
    }
    return dir;
  };
  makeZips('豆包工作云端');
  makeZips('WorkBuddy上传包');
  makeZips('ChatGPT');

  const skillList = skills.map((s) => `- ${s.name}`).join('\n');

  write(path.join(root, '豆包工作云端', '安装步骤与限制.txt'), `豆包工作云端 / 豆包桌面端 技能安装说明
========================================

一、豆包电脑桌面端（本机已自动装好，不用手动上传）
   安装位置：%LOCALAPPDATA%\\Doubao\\User Data\\Profile 1\\.doubao\\agent_mode\\workspace\\.user_skills
   重启/新开对话即可在技能列表里看到下面这些技能：
${skillList}

二、豆包工作云端（网页/云端工作台）手动上传
   1. 打开豆包工作台 → 技能/插件管理 → 上传技能（若界面支持 zip 就直接选本文件夹里的同名 .zip）。
   2. 每个 .zip 根目录里就是 SKILL.md 和脚本，符合 Agent Skills 目录规范。
   3. 上传后在对话里直接说中文触发词即可，不用点名技能名。

三、云端限制（说清楚，不忽悠）
   - 带 Python 脚本的技能（去 AI 味 lieflat-less-ai-tone、X 工具箱 muse-xkit、视频实验室 universal-video-lab）在云端需要能跑 Python 的沙箱；纯云端环境如果禁止执行本地命令，脚本部分用不了，只能靠提示词部分。
   - 本机 ffmpeg（D:\\Tools\\ffmpeg\\bin）、本地浏览器、本机 curl 代理在云端都不存在。
   - 去 AI 味（lieflat-less-ai-tone）是 CC BY-NC 4.0：仅限个人非商业用途，不要放进收费资源包或商业交付。
   - Remotion 系列技能（remotion-*）不是 MIT：按 Remotion Free License，个人或 ≤3 人公司免费，更大的团队需要买官方商业许可；云端只加载说明文档，不等于云端免费提供渲染算力。
   - X 工具箱（muse-xkit）不登录、不导 Cookie；小红书/Reddit 等需要登录的渠道本包不自动开启。
`);

  write(path.join(root, 'WorkBuddy上传包', '安装步骤与限制.txt'), `WorkBuddy 技能安装说明
=====================

一、本机已自动安装（推荐）
   已复制到：%USERPROFILE%\\.workbuddy\\skills\\
   重开 WorkBuddy 即可看到下列技能：
${skillList}

二、如果要用 WorkBuddy 界面“上传技能/导入技能”
   本文件夹里每个 .zip 的根目录就是 SKILL.md + 脚本 + 许可证，直接用界面导入即可。
   遇到同名技能（比如 WorkBuddy 自带的 find-skills）不要覆盖：我们的版本叫 universal-find-skills，不会撞名。
   注意：覆盖前先备份原来的同名目录。

三、限制
   去 AI 味（lieflat-less-ai-tone）：CC BY-NC 4.0，仅限个人非商业用途。
   Remotion 系列：不是 MIT，遵循 Remotion Free License（个人或 ≤3 人公司免费）。
   云端/网页版无本地 ffmpeg、Python、浏览器登录态；本地 WorkBuddy 可正常跑脚本。
`);

  write(path.join(root, 'ChatGPT', '安装步骤与限制.txt'), `ChatGPT（网页版 / App）技能上传说明
=================================

先说结论：本地写文件不会自动同步到 ChatGPT 网页/App，必须手动上传（Upload from your computer）。

一、上传步骤
   1. 打开 ChatGPT → 设置 / 工作区设置 → Skills（技能）→ Create / Upload from your computer。
   2. 上传本文件夹里的同名 .zip（zip 根目录就是 SKILL.md，符合官方 Agent Skills 目录规范）。
   3. 上传会做安全扫描；上传后在对话里用 @技能名 或直接说中文触发词调用。
   4. 上传限制：需要在支持 Skills 的付费套餐里，且工作区管理员开了“允许成员上传技能”的开关；普通免费账号可能看不到入口（以你界面实际显示为准）。

二、云端限制
   - ChatGPT 云端沙箱不能直接连你本机的 Python / ffmpeg / git / 浏览器登录态；带脚本的技能只能用到提示词部分。
   - 去 AI 味（lieflat-less-ai-tone）CC BY-NC 4.0：仅限个人非商业用途。
   - Remotion 系列遵循 Remotion Free License（个人或 ≤3 人公司免费），更大的团队需官方商业许可；官方实验性 Skills over MCP：https://remotion.dev/mcp （只是加载技能说明，不是云端免费渲染）。
   - X 工具箱：云端版 ChatGPT 不能用本地 stdio MCP；要连网就用“MCP与云端连接器配置参考”文件夹里的说明。

三、技能清单
${skillList}
`);

  write(path.join(root, 'Gemini网页Gems参考', 'GEMINI-GEMS使用说明.md'), `# Gemini 网页版 Gems 参考

Gemini 网页版没有像 Claude Code / Codex 那样的本地 \`skills\` 目录，也没有官方“上传 SKILL.md 就变技能”的入口。
本地 Gemini CLI 读的是 \`~/.agents/skills\`（本工具已经装好），这里只说明“网页版 Gems 怎么凑合借鉴”。

## 做法
1. 打开 Gemini → Gems → 新建 Gem。
2. Gem 的“指令/Instructions”里粘贴对应技能的 \`SKILL.md\` 正文（不含 --- frontmatter 那段）。
3. 把 \`references/\` 里用到的内容贴在同一个 Gem 的“知识/Knowledge”文件里（Gem 支持上传文件当知识库）。
4. 一个技能建一个 Gem，名字用技能名，提示词里用“@Gem 名称”调用。

## 注意
- Gem 只能在网页云端跑，没有你本机的 Python、ffmpeg、浏览器登录态；脚本类技能只能用提示词部分。
- 需要本地脚本能力的场景，请用 Gemini CLI（本机 \`~/.agents/skills\` 已装好）或用“MCP与云端连接器配置参考”里的远程 MCP。
- 本包不提供 \`gemini-extension.json\` 之类未核实的清单文件，不编造格式。

## 技能清单
${skillList}
`);

  const mcpDir = path.join(root, 'MCP与云端连接器配置参考');
  fs.mkdirSync(mcpDir, { recursive: true });
  const xkitServer = path.join(pyExe ? path.dirname(pyExe) : '', 'Lib', 'site-packages');
  void xkitServer;
  const xkitDir = path.join(home, '.agents', 'skills', 'muse-xkit', 'mcp', 'server.py');
  const mcpConfig = {
    mcpServers: {
      'muse-xkit': {
        command: pyExe || 'C:\\\\Users\\\\LVZ\\\\AppData\\\\Local\\\\Programs\\\\Python\\\\Python312\\\\python.exe',
        args: [xkitDir || 'C:\\\\Users\\\\LVZ\\\\.agents\\\\skills\\\\muse-xkit\\\\mcp\\\\server.py'],
        env: { PYTHONUTF8: '1', PYTHONIOENCODING: 'utf-8' },
      },
    },
  };
  write(path.join(mcpDir, 'muse-xkit-mcp.stdio.json'), JSON.stringify(mcpConfig, null, 2) + '\n');
  write(path.join(mcpDir, 'muse-xkit-MCP-说明.txt'), `muse-xkit 的 stdio MCP 配置（可选）
================================
探测到的 Python 可执行文件：${pyExe || '未探测到（请手动填 python.exe 全路径）'}
mcp/server.py 路径：${xkitDir}

用法：把 muse-xkit-mcp.stdio.json 里的 mcpServers 条目合并进你自己 Agent 的 MCP 配置文件
（Claude Code 的 ~/.claude.json 或 .mcp.json、Claude Desktop 的 claude_desktop_config.json 等），
合并前请先备份原文件，保留其他 server 不要删。
本工具不会自动改你的真实 MCP 配置——要改请自己确认后再动手。
ChatGPT 网页端不支持本地 stdio MCP，用不了这一项。
`);
  write(path.join(mcpDir, 'Agent-Reach-官方安装与远程MCP.md'), `# Agent Reach（全网信息搜索）

## 一、本地免费开源版（本机还没装，需要你确认后才能装）
PyPI 上同名的 \`agent-reach\` 是别的项目，**千万不要 pip install agent-reach**。
官方的装法是 \`uv tool install\` 从 GitHub Release 的 zip 安装：

\`\`\`powershell
# 1) 先装 uv（Rust 写的 Python 包管理器，装到用户目录）
powershell -ExecutionPolicy ByPass -c "irm https://astral.sh/uv/install.ps1 | iex"
# 2) 用官方 Release 的 zip 安装 agent-reach（不要走 PyPI）
uv tool install https://github.com/Panniantong/Agent-Reach/releases/latest/download/agent-reach.zip
# 3) 生成渲染好版本的技能（canonical 在 ~/.agents/skills/agent-reach）
agent-reach setup
# 4) 给需要补链的目录补链接（例：WorkBuddy、豆包本地技能目录）
agent-reach skill link "C:\\Users\\LVZ\\.workbuddy\\skills"
\`\`\`

注意：
- 上面第 1、2 步是全局装工具，本工具**没有自动执行**，等你本人同意再跑。
- \`agent-reach setup\` 生成的才是正规技能；仓库里的 \`agent_reach/skill/SKILL.md\` 是带 \`{{VERSION}}\`、\`{{CHANNEL_TABLE}}\` 占位符的模板，不能直接复制用。
- 默认只用免费公开渠道；小红书、Reddit、X、雪球、Boss 等要登录的渠道不自动开启，也不复制你的浏览器 Cookie。
- DSH 桌面已经通过 customSkillDirs 读到 WorkBuddy 和豆包目录，不需要重复 link。

## 二、云端 / ChatGPT / Claude 网页端
官方远程 MCP：\`https://agent-reach.ai/mcp/\`
1. 在 ChatGPT 或 Claude 的“连接器 / MCP”里添加该地址；
2. 用你本人账号 OAuth 授权（不要让别人替你登录，不要给密码）；
3. 连接检查免费；云端正式查询按量计费，会产生费用。
云端版要按量付费，和上面本地免费开源版是两套东西。
`);
  write(path.join(mcpDir, 'Remotion-官方MCP.md'), `# Remotion 官方 Skills over MCP

- 地址：\`https://remotion.dev/mcp\`（官方实验性，按官方当前文档为准）
- 作用：把 Remotion 官方技能说明交给云端 Agent 加载。
- 注意：它不等于云端免费提供视频渲染算力；真正渲染还是在你本机/你自己的 Remotion 环境里跑。
- 本机已把 14 个 remotion-* 技能装到 ~/.agents/skills，本地 CLI 直接可用，不需要配这个 MCP。
`);

  write(path.join(root, '总说明.txt'), `cross-agent-muse-pack 导出包
============================

文件夹说明：
- 豆包工作云端/            每个技能一个 zip + 安装步骤与限制.txt
- WorkBuddy上传包/         每个技能一个 zip + 安装步骤与限制.txt（本机其实已自动装好）
- ChatGPT/                每个技能一个 zip + 安装步骤与限制.txt（必须手动上传）
- Gemini网页Gems参考/     网页版 Gems 的凑合用法说明
- MCP与云端连接器配置参考/ muse-xkit stdio MCP、Agent Reach 安装/远程 MCP、Remotion MCP

本机已自动装到（copy 模式）：
- %USERPROFILE%\\.agents\\skills          （Codex / DeepSeek Harness / Gemini CLI 共用）
- %USERPROFILE%\\.workbuddy\\skills         （WorkBuddy）
- %LOCALAPPDATA%\\Doubao\\User Data\\Profile 1\\.doubao\\agent_mode\\workspace\\.user_skills （豆包桌面端）
- ~/.claude/skills、~/.gemini/skills 若原来不存在，本工具不强行新建（想装可以再跑 --target claude --apply）

许可证提醒：
- lieflat-less-ai-tone：CC BY-NC 4.0，仅限个人非商业用途。
- remotion-*：Remotion Free License（个人或 ≤3 人公司免费），不是 MIT。
- 其余自研胶水代码：MIT。详见项目根 THIRD_PARTY_NOTICES.md。
`);
  if (noticesFile && fs.existsSync(noticesFile)) {
    fs.copyFileSync(noticesFile, path.join(root, '许可证与来源.txt'));
  }
  return { root, zips: Object.keys(zipped).length, python: pyExe };
}