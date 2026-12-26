# V2EX / 掘金 / 少数派 长文

## 标题

**把 7 个爆火 AI Skill 扒完源码后，我做了一套 7 个 AI 通用的技能包（cross-agent-muse-pack）**

## 正文

前阵子一张图在传：「Muse 到底能有多强，很大程度上取决于你给它装了什么 Skill」，列了 7 个 GitHub 项目：主动学习、去 AI 味、X 工具箱、自动找技能、视频提示词、Agent Reach、Remotion。

看完我第一反应是：这些东西的底层逻辑又不依赖 Muse，为什么只能在 Muse 里用？

于是我把 7 个仓库的源码全下了，逐个核验，最后做成了一个跨 AI 的技能包：

**仓库：https://github.com/zedlvz/cross-agent-muse-pack**

### 19 个技能与七端适配

支持的目标：Codex、Claude、ChatGPT、豆包、DeepSeek Harness、Gemini、WorkBuddy。

- 本机用户级目录：`~/.agents/skills`（Codex / DSH / Gemini 共用，自动去重）
- Claude：`$CLAUDE_CONFIG_DIR/skills`
- WorkBuddy：`~/.workbuddy/skills`
- 豆包：自动探测 `Profile */.../.user_skills`，只写主 Profile
- ChatGPT：无本地目录，导出符合 Upload from your computer 的 zip，并写明「云端沙箱跑不了本地 Python/ffmpeg」的大实话

### 逐个说改了什么

**① 主动学习 → `universal-active-learning`**

上游逻辑是「卡住 → 查记忆 → 查不到脱敏搜 → 确认后试 → 满意才记」。我保留了流程，重写了工程部分：

- 记忆库从随 cwd 漂移的 `memory/` 改成共享库 `~/.universal-active-learning/memory/methods.json`，项目专属用 `--project` 写 `.agent-learning/`
- 读写工具 `memory.mjs` 用 `wx` 文件锁 + 临时文件 rename 原子替换，8 个进程并发写 24 条 0 丢失
- `redact.mjs` 正则脱敏：`sk-*`、`ghp_*`、`github_pat_`、AWS/Google/Slack key、JWT、Bearer、Cookie、密码键值、邮箱、`C:\Users\xxx`、内网 IP、URL 带账号密码
- 升级阈值仍是「用 ≥5 次且验证改进 ≥2 次」才提议，不依赖外部 `skill-creator`

**② 去 AI 味 `lieflat-less-ai-tone`**

上游是 CC BY-NC 4.0（© 2026 shiujan），所以这个目录**一个检测指标、阈值、改写规则都没动**，只加跨平台适配：

- `py-run.mjs` 启动器：Windows 优先 `py -3`，实测失败再试 `python`/`python3`，自动排除微软商店占位程序
- `bridge.py` 桥接器：用 `sys.executable -X utf8` 子进程，结果写 UTF-8 无 BOM JSON，全程不经过 shell `>`
- 少于 500 汉字时上游退出码 1 并打印中文提示，桥接器转成 `{"ok":false,"code":"TEXT_TOO_SHORT"}`
- PowerShell 的 `>` 会写 UTF-16LE 这个坑，SKILL.md 里明确写了不要用，改用 `--out`

**③ X 工具箱 `muse-xkit`**

`xkit.py` 207KB 原样不动，只改 SKILL.md 里的 `python3 ~/workspace/...` 为 `node scripts/py-run.mjs ...`。15 个只读命令、`<untrusted_post>` 不可信边界都在。附可选 stdio MCP 片段（填的是真实 Python 绝对路径）。上游 141 个离线单测：Linux 141/141；Windows 137 过，4 个是 POSIX 权限/symlink/`/tmp` 环境差异。

**④ 找技能 `universal-find-skills`**

原版是交互式 `npx skills find`，不适合 Agent 自动跑。改成直接请求 `skills.sh/api/search`，清洗 ANSI；精确结果 <10 且 2–6 个词时去词补全合并（上限 25）。`inspect` 会真拉 GitHub 仓库信息 + 完整文件树 + SKILL.md，审计接口失败就标 `unknown` 绝不当 `safe`，最后给七端兼容分级和推荐分。搜索/预览阶段绝不执行第三方脚本。

**⑤ 视频提示词 `universal-video-lab`**

去掉 Muse 专属硬编码（`media.generate_video`、`resume_from_snapshot_id`、固定 30s/10s、`{kind:image}`、`/tmp`、ASCII 上传名），改成「后端能力配置」：Muse / 豆包 Seedance / 纯提示词兜底。没有视频工具就明确说本环境没生成视频，不伪造结果。另外删了原作者默认台湾腔对白的个人偏好，改成听用户要求、默认自然普通话。`video_tools.py` 只调本机 ffmpeg/ffprobe，`concat` 会先比编码器/宽高/像素格式/帧率/音频参数，一致就流拷贝，不一致自动统一规格；本机 ffmpeg 没有 libx264 也能自动挑可用编码器（实测拼接误差 0.021 秒）。

**⑥ Agent Reach**

本机没装 `uv`，所以按安全边界**没有自动全局安装**，只把官方命令写进文档，并且强调：PyPI 上 `pip install agent-reach` 是别的项目，要 `uv tool install` 官方 Release zip，再 `agent-reach setup` 渲染技能模板（原模板里有 `{{VERSION}}`/`{{CHANNEL_TABLE}}` 占位符）。

**⑦ Remotion**

`remotion-dev/skills` 14 个官方技能整套复制，嵌套 `REFERENCE.md`、`agents/openai.yaml`、assets 一个没删，没有扁平化。每个技能把 top-level `version` 收进 `metadata.version`，并加 `WINDOWS-NOTES.md`（props 用 `props.json`、渲染写死 composition-id、`--license-key=free-license` 和 `--is-production=false` 的正确用法）。

### 工程细节

- Node ESM 零第三方依赖（没有 npm install 门槛），`node --test` 24 个测试
- lock 文件在 `~/.cross-agent-muse-pack/lock.json`，记录每个文件的 SHA256
- 非本工具安装的同名目录 → 跳过；已安装但你改过 → 不覆盖；卸载只删哈希没变过的文件；覆盖前备份
- 导出 zip 自己写了个零依赖 ZIP 写入器（deflate + UTF-8 文件名）
- 校验器检查所有 Markdown 相对链接：19 个技能、167+ 个 md 文件，断链 0

### 许可证

- 自研胶水：MIT
- 各第三方技能保留自己的 LICENSE；lieflat CC BY-NC 4.0 仅限个人非商业；Remotion 是 Free License（个人或 ≤3 人公司免费）
- 上游 commit SHA 记录在 `THIRD_PARTY_NOTICES.md`

### 最后

项目完全开源，欢迎提 issue 补新的技能源或目标 Agent：
**https://github.com/zedlvz/cross-agent-muse-pack**

## 标签

开源、AI Agent、Skills、MCP、Codex、Claude Code、DeepSeek、豆包、WorkBuddy、Gemini、Node.js