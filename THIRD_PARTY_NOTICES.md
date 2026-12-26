# 第三方来源与许可证声明（THIRD_PARTY_NOTICES）

本包 `cross-agent-muse-pack` 的自研胶水代码（编排器 `src/`、测试 `tests/`、自研脚本 `memory.mjs` / `redact.mjs` / `find.mjs` / `video_tools.py` / `bridge.py` / `py-run.mjs` 等）采用 **MIT**。
**每个第三方技能目录都保留了自己的 LICENSE 与版权署名，没有用一个根 MIT 覆盖子目录。**

| 技能目录 | 上游仓库（commit SHA 固定版本） | 许可证 | 本包做了什么 |
| --- | --- | --- | --- |
| `universal-active-learning` | shuo4476-ship-it/muse-active-learning `368da72afaf21b1b34bb2b603318d2a4eac06626` | MIT | 按上游流程逻辑重写为跨 AI 版；新增记忆库工具 `memory.mjs`（文件锁+原子写）、`redact.mjs`（外搜脱敏）、模板沿用上游；原 MIT 许可证存为 `LICENSE-upstream-muse-active-learning.txt` |
| `lieflat-less-ai-tone` | larashero3-dotcom/lieflat-less-ai-tone `fe77df00a27cf94428632ad449a4aecdcb83db41` | **CC BY-NC 4.0**（Copyright (c) 2026 shiujan） | **仅限个人非商业用途，不要用于商业交付/收费资源包。** 跨平台非商业适配修改版：只改了命令调用方式（`scripts/py-run.mjs`）、编码与临时路径（`--out` + `.less-ai-tone/`），**未改检测指标、阈值和改写规则**；新增 `scripts/bridge.py`；`SKILL.md` 里两处省略的文档链接改为上游 GitHub 地址；`assets/`、`examples/`、`README*`、`RESEARCH*` 未随技能目录分发 |
| `muse-xkit` | Jonnyhlkw/muse-xkit `72602c6dbecf3ae7927119e6e5e00788a8701705` | MIT | 保留上游 `xkit.py`、`mcp/server.py`、`tests/`、`README.md`、`pyproject.toml`、LICENSE 原样；只改写 `SKILL.md` 的命令与触发描述（加 `py-run.mjs`、去硬编码克隆路径） |
| `universal-find-skills` | vercel-labs/skills `cf40f6eb937e8ec9212250622e95d59b276f6802`（`skills/find-skills`） | MIT | 保留 MIT 署名；把交互式 `npx skills find` 思路改成非交互式 `scripts/find.mjs`（直接调 skills.sh API + GitHub 只读核验 + 审计 fail-open 标 unknown） |
| `universal-video-lab` | masonmosen/muse-video-prompt-skill `fa972597fb282f396078c84d54709ec4e88291e5` | MIT | 重写去掉 Muse 专属硬编码（`media.generate_video`、`resume_from_snapshot_id`、固定 30s/10s、`{kind:image}`、`/tmp`、ASCII 上传名）；删除原作者的“默认台湾腔国语对白”个人偏好；新增 `scripts/video_tools.py` 与 `references/backends/`；原 MIT 许可证存为 `LICENSE-upstream-muse-video-prompt-skill.txt` |
| （未安装，仅导出说明）Agent Reach | Panniantong/Agent-Reach `af15a76c4a1debb6246e5d99cef1af0535bd56e3` | MIT | 本机没有 `uv`；按任务书要求**未自动全局安装**。仓库里的 `agent_reach/skill/SKILL.md` 是含 `{{VERSION}}`/`{{CHANNEL_TABLE}}` 占位符的模板，**未直接复制**；官方安装命令写在桌面导出包 `MCP与云端连接器配置参考/Agent-Reach-官方安装与远程MCP.md`，等你确认后再装。**切勿 `pip install agent-reach`（PyPI 同名是别的项目）** |
| `remotion-*`（14 个官方技能目录） | remotion-dev/skills `2d814248b8204fd4ee081ec67a8d334f020a3b88` | **Remotion Free License（非 MIT）**：个人及 ≤3 人公司免费，更大团队需购买官方商业许可（详见技能 `remotion-license` 与 https://www.remotion.dev/docs/license ） | 整套 14 个技能原样保留（含嵌套 `REFERENCE.md`、`agents/openai.yaml`、assets，未删减/未扁平化）；把 frontmatter 顶层 `version: 4.0.551` 收进 `metadata.version`；给每个技能加 `WINDOWS-NOTES.md` 并在 `SKILL.md` 引用一句 |

## 下载缓存（`.cache/`）

`.cache/` 里是以上 7 个仓库的原始 tar.gz 与解压副本，仅用于复现构建，不参与技能安装；重新生成 `dist/` 可运行 `python scripts/build_dist.py`（需要 `.cache/` 里的源文件）。