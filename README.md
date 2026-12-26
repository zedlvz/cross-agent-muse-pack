# cross-agent-muse-pack

![cover](./promo/cover.jpg)

### 19 个技能，7 个 AI 通用 —— 装一次，Codex / Claude / ChatGPT / 豆包 / DeepSeek Harness / Gemini / WorkBuddy 全都能用

[![License: MIT](https://img.shields.io/badge/code-MIT-blue.svg)](./LICENSE)
[![Skills: 19](https://img.shields.io/badge/skills-19-2ea44f.svg)](#里面有什么)
[![Targets: 7](https://img.shields.io/badge/agents-7-ff6f00.svg)](#七端支持矩阵)
[![Tests: 24/24](https://img.shields.io/badge/tests-24%2F24-2ea44f.svg)](#实测结果)

把网上最火的 7 个 Muse / Agent 开源技能，**扒清底层逻辑后做成跨 AI 通用的技能包**：一条命令装到本机 7 个 AI 的技能目录，纯云端用不了的给出可直接上传的 zip。

> 不是把 7 个仓库原样打包。原版写死 Muse 的地方（`media.generate_video`、`/tmp`、`python3`、`~/.workspace/...`、默认台湾腔……）都改成了跨平台写法；能保留上游文件的一个没动，许可证逐个保留。

---

## 里面有什么

| # | 原项目 | 这个仓库里叫什么 | 我们做了什么 | 许可证 |
|---|---|---|---|---|
| ① | [shuo4476-ship-it/muse-active-learning](https://github.com/shuo4476-ship-it/muse-active-learning) | `universal-active-learning` | 按上游流程重写为跨 AI 版：记忆库带文件锁+原子写、外搜前自动脱敏（Key / Cookie / 邮箱 / 本机路径）、用满 5 次且改好 2 次才提议升级成独立技能 | MIT |
| ② | [larashero3-dotcom/lieflat-less-ai-tone](https://github.com/larashero3-dotcom/lieflat-less-ai-tone) | `lieflat-less-ai-tone` | 检测算法原样保留；新增 `py-run.mjs` 启动器 + `bridge.py` 桥接，解决 Windows 没有 `python3`、`/tmp`、PowerShell `>` 写成 UTF-16 的坑；短文返回 `TEXT_TOO_SHORT` 不崩 | **CC BY-NC 4.0（仅限个人非商业）** |
| ③ | [Jonnyhlkw/muse-xkit](https://github.com/Jonnyhlkw/muse-xkit) | `muse-xkit` | 上游 `xkit.py` 不改，只改 SKILL.md 命令；附可选 stdio MCP 配置；免登录、不导 Cookie | MIT |
| ④ | [vercel-labs/skills](https://github.com/vercel-labs/skills) | `universal-find-skills` | 改成非交互式：直接搜 skills.sh API，真实拉 GitHub 文件树/星数/许可证/审计（查不到标 `unknown` 绝不当 `safe`），给七端兼容分级 | MIT |
| ⑤ | [masonmosen/muse-video-prompt-skill](https://github.com/masonmosen/muse-video-prompt-skill) | `universal-video-lab` | 去掉 Muse 硬编码，支持 Muse / 豆包 Seedance / 纯提示词兜底三种后端；删掉作者私人“默认台湾腔”；`video_tools.py` 做 probe / 抽帧 / 尾帧 / 自适应拼接 | MIT |
| ⑥ | [Panniantong/Agent-Reach](https://github.com/Panniantong/Agent-Reach) | （仅文档） | 模板含占位符不能直接抄；官方 `uv tool install` 命令与远程 MCP 说明写在文档里，**不替你自动全局安装** | MIT |
| ⑦ | [remotion-dev/skills](https://github.com/remotion-dev/skills) | `remotion-*`（14 个） | 官方整套原样保留不扁平化；`version` 收进 `metadata.version`；每个技能附 `WINDOWS-NOTES.md`（props 用 JSON 文件、渲染写死 composition id） | **Remotion Free License（非 MIT）** |

## 七端支持矩阵

| 目标 | 本机安装目录（`--scope user`） | 项目级（`--scope project`） | 状态 |
|---|---|---|---|
| Codex | `~/.agents/skills` | `<repo>/.agents/skills` | ✅ 直接装 |
| DeepSeek Harness | 共享 `~/.agents/skills` | `<repo>/.agents/skills` | ✅ 与 Codex/Gemini 共用一份，不重复 |
| Gemini CLI | 共享 `~/.agents/skills`（优先级高于 `.gemini/skills`） | `<repo>/.agents/skills` | ✅ 直接装 |
| Claude | `$CLAUDE_CONFIG_DIR/skills`（默认 `~/.claude/skills`） | `<repo>/.claude/skills` | ✅ 目录存在即装，不存在不强行新建 |
| WorkBuddy | `~/.workbuddy/skills` | `<repo>/.workbuddy/skills` | ✅ 直接装 + 导出上传 zip |
| 豆包（桌面） | 自动探测 `Profile */.../.user_skills`（只装主 Profile 1） | `<repo>/.doubao/skills` | ✅ 直接装 + 导出云端上传 zip |
| ChatGPT | 无本地目录 | — | 📦 导出符合 Upload from your computer 的 zip，手动上传 |

安全设计：非本工具安装的同名目录默认**跳过不覆盖**；你改过的已安装文件不覆盖、卸载也不删；覆盖前自动备份到 `~/.cross-agent-muse-pack/backups/`。

## 快速开始

需要 Node.js ≥ 20.11（Windows / macOS / Linux 都行，零 npm 依赖）。

```powershell
git clone https://github.com/zedlvz/cross-agent-muse-pack.git
cd cross-agent-muse-pack

node src/cli.mjs doctor                      # 看本机工具与七端目录
node src/cli.mjs validate                    # 校验 19 个技能的 frontmatter 与相对链接
node src/cli.mjs install --all --dry-run     # 先预览，不写任何文件
node src/cli.mjs install --all --apply       # 真装
node src/cli.mjs install --target workbuddy,doubao --apply
node src/cli.mjs export                      # 生成桌面导出包（zip + 上传说明 + MCP 配置）
```

其他命令：

```powershell
node src/cli.mjs install --scope project --project D:\my-app --apply   # 装到项目里
node src/cli.mjs uninstall --skill muse-xkit --apply                   # 只删 lock 里且你没改过的文件
npm test                                                               # 24 个测试
```

Python 类技能（去 AI 味、X 工具箱、视频工具）统一走自带的 `scripts/py-run.mjs`：自动找可用 Python（Windows 优先 `py -3`，排除微软商店占位程序），不需要改 PATH。

## 实测结果

- **24 / 24** 测试通过：七端目录映射、安装去重、同名目录保护、卸载保用户修改、8 进程并发写记忆不丢数、脱敏、路由块幂等、Markdown 相对链接 **0 断链**
- **muse-xkit** 上游 141 个离线单测：Linux 141/141；Windows 137 通过（4 个差异：POSIX 0600 权限位、symlink 需特权、测试写死 `/tmp`）
- **去 AI 味** 桥接：短文 → `TEXT_TOO_SHORT`；长文生成检测 JSON + 前后对比报告，严格 UTF-8 无 BOM
- **video_tools.py**：320×240@25fps + 640×360@30fps 两段自动统一规格拼成一条，时长误差 **0.021s**；ffmpeg 没有 libx264 也能自动换可用编码器
- 全程未调用任何付费视频/搜索接口

## 大白话触发示例

| 技能 | 直接说 |
|---|---|
| 主动学习 | “这步卡住了/结果不对，先查查以前有没有验证过的方法”“这次做成后记下来” |
| 去 AI 味 | “帮我改改这篇稿，去掉 AI 味，先给我看检测报告” |
| X 工具箱 | “这个 x.com 链接帮我读一下”“X 上现在什么火” |
| 找技能 | “有没有能做 PDF 压缩的技能/插件” |
| 视频提示词 | “帮我写 20 秒竖屏短片提示词”“这几段视频帮我拼成一条” |
| Remotion | “用代码做一个带字幕和动画的产品宣传片” |

## 许可证（务必看）

- 本仓库**自研胶水代码**（`src/`、`tests/`、`scripts/`、`universal-*` 内核、`bridge.py`、`py-run.mjs`、`video_tools.py`）：**MIT**，见 [LICENSE](./LICENSE)
- 每个第三方技能目录**保留自己的 LICENSE 与署名**，详见 [THIRD_PARTY_NOTICES.md](./THIRD_PARTY_NOTICES.md)
- `lieflat-less-ai-tone` = **CC BY-NC 4.0**，仅限个人非商业用途，别放进收费资源包
- `remotion-*` = **Remotion Free License**（个人或 ≤3 人公司免费），更大团队需要官方商业许可
- 上游 commit SHA 已固定记录在 `THIRD_PARTY_NOTICES.md`

## 致谢

感谢 7 个上游作者把好东西开源：shuo4476-ship-it、shiujan（lieflat）、Jonnyhlkw、vercel-labs、masonmosen、Panniantong、Remotion 团队。

## 免责声明

本项目与上述上游作者、Anthropic、OpenAI、Google、豆包、DeepSeek、WorkBuddy、Remotion 均无关联；技能效果取决于你所用 AI 的模型与套餐能力，纯云端环境通常无法运行本机脚本。