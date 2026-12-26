# cross-agent-muse-pack 交付报告

> 由豆包（MainAgent）在用户 Windows 本机直接完成：拉取核验 7 个上游 → 跨端改造 → 测试 → 真机安装 → 桌面导出包 → 本报告。
> 项目目录：`C:\Users\LVZ\cross-agent-muse-pack`　桌面导出包：`C:\Users\LVZ\Desktop\cross-agent-muse-pack-导出包`

## 1. 交付内容一览

- **自研编排器（Node ESM，零第三方依赖）**：`src/`（`frontmatter.mjs` 规范解析、`targets.mjs` 七端目录映射、`install.mjs` 计划/安装/卸载/校验、`zip.mjs` 零依赖打包、`export.mjs` 桌面导出、`cli.mjs` 命令行）
- **19 个技能（`dist/skills/`）**：
  - 自研跨端版 4 个：`universal-active-learning`、`universal-find-skills`、`universal-video-lab`、`muse-xkit`（上游内核原样 + 跨平台外壳）
  - 保留上游完整包 + 适配 1 个：`lieflat-less-ai-tone`
  - Remotion 官方整套 14 个：`remotion-*`（整目录原样，不扁平化）
  - 第 6 个 Agent Reach：本机没有 `uv`，按红线**未自动全局安装**，只写了官方安装/远程 MCP 说明到桌面导出包
- **测试**：`tests/*.test.mjs`（Node 内置 test runner），24 个测试全部通过
- **日志与声明**：`THIRD_PARTY_NOTICES.md`、本报告

### 常用命令（在 `C:\Users\LVZ\cross-agent-muse-pack` 下）

```powershell
node src/cli.mjs doctor                       # 看工具与七端目录现状
node src/cli.mjs validate                     # 校验 19 个技能的 frontmatter 与相对链接
node src/cli.mjs install --all --dry-run      # 预览安装（不写文件）
node src/cli.mjs install --target codex,workbuddy,doubao --apply
node src/cli.mjs uninstall --skill muse-xkit --apply   # 只删 lock 里且你没改过的文件
node src/cli.mjs export                       # 重建桌面导出包
npm test                                      # 跑全部 24 个测试
```

## 2. 七个技能的许可证与能否商用

| 技能 | 许可证 | 一句话结论 |
| --- | --- | --- |
| `universal-active-learning` | MIT（上游 muse-active-learning MIT） | 可商用，保留署名即可 |
| `universal-find-skills` | MIT（上游 vercel-labs/skills MIT） | 可商用，保留署名即可 |
| `muse-xkit` | MIT | 可商用，保留署名即可 |
| `universal-video-lab` | MIT（上游 muse-video-prompt-skill MIT） | 可商用，保留署名即可 |
| `lieflat-less-ai-tone` | **CC BY-NC 4.0**（© 2026 shiujan） | **仅限个人非商业用途**，不能放进收费资源包/商业交付 |
| `remotion-*`（14 个） | **Remotion Free License（非 MIT）** | 个人或 ≤3 人公司免费；更大团队要买官方商业许可 |
| Agent Reach（仅说明，未安装） | MIT | 官方 `uv tool install` 装；本机待你确认后再装 |

## 3. 真实跑过的测试与数字（全部本机实测）

| 项 | 结果 |
| --- | --- |
| `tests/unit.test.mjs` + `install.test.mjs` + `active-learning.test.mjs` + `python-tools.test.mjs` | **24 / 24 通过** |
| 技能包校验 `validate` | 19 个技能，frontmatter 错误 **0**，Markdown 相对链接断链 **0**（含 Remotion 的 `REFERENCE.md` 子目录、去 AI 味 `references/semantic-criteria.md`） |
| 安装器：`codex/dsh/gemini` 共享 `~/.agents/skills` 去重 | 19 个技能只写 1 份目录，codex/dsh/gemini 三端同时生效（测试断言通过） |
| 非本工具同名目录保护 / 用户改过不覆盖 / 卸载保留用户修改 | 测试通过（`skip-foreign`、`skip-user-modified`、`adopt-same`） |
| 并发写记忆库 | 8 进程 × 3 条 = 24 条，0 丢失，无残留锁/临时文件 |
| 密钥脱敏 | `sk-proj-…`、`ghp_…`、Bearer、Cookie、邮箱、`C:\Users\…`、内网 IP 全部命中并替换 |
| 路由块幂等 | 写两次内容完全一致，标记只出现 1 次 |
| muse-xkit 上游离线单测（隔离 `XKIT_STATE`） | 跑满 141 个；**137 通过，4 个 Windows 环境差异失败**：`test_atomic_write_sets_0600`（POSIX 0600 权限位）、`test_planted_symlink_is_not_followed`、`test_download_media_ignores_planted_part_symlink`（Windows 建 symlink 要特权）、`test_worldwide_falls_back_to_tweets24`（写死 POSIX `/tmp`）。Linux 上基线为 141/141 |
| `py-run.mjs` 调 `xkit.py status --json` | 退出码 0，输出可解析 JSON（公网通道探测受限时如实返回通道状态） |
| lieflat 桥接器 | 短文 → `{"ok":false,"code":"TEXT_TOO_SHORT",...}`，不崩不重试；≥700 汉字长文 → before JSON（UTF-8 无 BOM/UTF-16 复核通过）+ `after` 自动生成 `去AI味报告.md`；全程无 `/tmp`、无 `>` 重定向 |
| `video_tools.py`（本机 ffmpeg） | 320×240@25fps(有音轨) + 640×360@30fps(无音轨) 两段 → `concat` 自动统一规格（检测到本机 ffmpeg 无 libx264，自动选可用编码器）→ 640×360@30fps，时长 3.5s 期望 / 3.521s 实测，误差 0.021s；同规格直接 `copy`；`frames` 4 张 PNG 非空；`last-frame` PNG 非空；数量 21 被拒绝 `BAD_COUNT` |
| universal-find-skills | 实测搜索 `react performance` 返回候选（≤25 上限）；`inspect vercel-labs/agent-skills/react-best-practices`：星数 36,385、真实文件清单 76 个、审计状态 `unknown`（接口失败/格式不认识，不标 safe）、7 端兼容分级齐全、推荐分 60 |

> 没跑过的不写“通过”：没有真实调用任何视频生成模型/付费接口（按红线）；Agent Reach 未安装所以其能力未实测。

## 4. 本机安装结果（copy 模式）

执行：`node src/cli.mjs install --target codex,dsh,gemini,workbuddy,doubao --apply` → **57 条 installed（19 技能 × 3 个目录），0 跳过、0 失败**。lock 在 `C:\Users\LVZ\.cross-agent-muse-pack\lock.json`。

| 平台 | 目录 | 写入情况 |
| --- | --- | --- |
| Codex | `C:\Users\LVZ\.agents\skills` | 19 个技能已装（共享目录） |
| DeepSeek Harness | 同上 `~/.agents/skills` | 与 Codex/Gemini 共用一份，不重复写 `~/.dsh/skills`；DSH 桌面 `customSkillDirs` 已包含 WorkBuddy 与豆包目录，三处内容完全一致，不会互相覆盖 |
| Gemini CLI | 同上 `~/.agents/skills` | 19 个已装（Gemini 里 `.agents/skills` 优先级高于 `.gemini/skills`） |
| WorkBuddy | `C:\Users\LVZ\.workbuddy\skills` | 19 个已装；原有 `find-skills` 等旧技能均未触碰（我们叫 `universal-find-skills`，不撞名） |
| 豆包桌面端 | `C:\Users\LVZ\AppData\Local\Doubao\User Data\Profile 1\.doubao\agent_mode\workspace\.user_skills` | 19 个已装；Profile 2/3 是空 Profile，未写入 |
| Claude | `C:\Users\LVZ\.claude\skills` | **跳过**：`.claude` 目录本机不存在，按任务书不强行新建；需要时执行 `node src/cli.mjs install --target claude --apply` |
| ChatGPT | 无本地目录 | 只在桌面导出包 `ChatGPT\` 里给可上传 zip + 说明，需你手动上传 |
| Agent Reach | — | **未安装**（需你确认全局装 `uv` + `agent-reach`，见第 6 节） |

## 5. 桌面导出包 `cross-agent-muse-pack-导出包`

- `豆包工作云端\`：19 个技能 zip（根目录即 `SKILL.md`）+ `安装步骤与限制.txt`
- `WorkBuddy上传包\`：同样 19 个 zip + 安装说明（界面支持 zip 可直接导入；本机其实已自动装好）
- `ChatGPT\`：19 个 zip + `安装步骤与限制.txt`
- `Gemini网页Gems参考\`：`GEMINI-GEMS使用说明.md`（网页 Gems 没有官方技能上传口，只能把 SKILL.md 贴进 Gem 指令/知识；本地 Gemini CLI 已用 `~/.agents/skills`）
- `MCP与云端连接器配置参考\`：`muse-xkit-mcp.stdio.json`（Python 真实绝对路径 `C:\Users\LVZ\AppData\Local\Programs\Python\Python312\python.exe` + `~/.agents/skills/muse-xkit/mcp/server.py`）、`muse-xkit-MCP-说明.txt`、`Agent-Reach-官方安装与远程MCP.md`、`Remotion-官方MCP.md`
- 根目录：`总说明.txt`、`许可证与来源.txt`

### 手动上传步骤（只有这两个平台需要）

- **ChatGPT**：设置/工作区设置 → Skills → Upload from your computer → 选 `ChatGPT\` 里的同名 zip（根目录就是 SKILL.md）→ 上传后 `@技能名` 或直接说触发词。需要支持 Skills 的套餐且管理员开启上传开关；纯云端跑不了本机 Python/ffmpeg/浏览器登录态（脚本类只能用提示词部分）。
- **豆包工作云端**：工作台 → 技能/插件管理 → 上传技能 → 选 `豆包工作云端\` 里的同名 zip（本地桌面端已自动装好，不用传）。

## 6. 需要你确认后才做的事（我没有擅自做）

1. **Agent Reach 全局安装**（会装 `uv` 和 `agent-reach` 到用户目录）：
   ```powershell
   powershell -ExecutionPolicy ByPass -c "irm https://astral.sh/uv/install.ps1 | iex"
   uv tool install https://github.com/Panniantong/Agent-Reach/releases/latest/download/agent-reach.zip
   agent-reach setup
   agent-reach skill link "C:\Users\LVZ\.workbuddy\skills"
   ```
   装完再跑一次 `agent-reach skill link "<豆包 Profile 1 .user_skills 路径>"` 即可；小红书/Reddit 等需登录渠道我不自动开、不碰浏览器 Cookie。
2. **把 `muse-xkit-mcp.stdio.json` 合并进真实 MCP 配置**（合并前备份、保留其他 server）——本包不会自动改。
3. **Claude 技能目录本机不存在**；要装就新建后跑 `node src/cli.mjs install --target claude --apply`。
4. 去 AI 味若用于商业写作/客户交付，按上游要求去 lieflat.work 买对应授权。

## 7. 七个 AI 里怎么用大白话触发这 7 类技能

| 技能 | 直接说（任一 AI 通用） |
| --- | --- |
| 主动学习 | “这步卡住了/结果不对/又报错了，先查查以前有没有验证过的方法”“这次做成后记下来” |
| 去 AI 味 | “帮我改改这篇稿，去掉 AI 味，先给我看检测报告” |
| X 工具箱 | “这个 x.com 链接帮我读一下”“看看这条推文下面都在评论什么”“X 上现在什么火” |
| 找技能 | “有没有能做 PDF 压缩的技能/插件”“帮我找个合适的 skill 装上” |
| 视频提示词 | “帮我写一段 20 秒竖屏产品短片提示词”“这几段视频帮我拼成一条”“帮我抽几帧看看画面吃进提示词没” |
| 全网搜索（Agent Reach，待装） | “帮我搜一下小红书/B站/YouTube 上关于 XX 的讨论” |
| Remotion 做视频 | “用代码给我做一个带字幕和动画的产品宣传片 / 动态数据图” |

本地桌面六端可直接跑脚本命令；ChatGPT / Gemini 网页端只能用提示词部分（说明里已写明）。