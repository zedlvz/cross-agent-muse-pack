# X / Twitter 推文

## 中文单推

把 7 个爆火的 Muse Skill 扒了源码，做成一套 7 个 AI 通用的技能包：

19 个技能 · 一条命令安装
Codex / Claude / ChatGPT / 豆包 / DeepSeek Harness / Gemini / WorkBuddy

原版写死的 Muse 专属调用、`/tmp`、`python3` 都改成了跨平台写法；去 AI 味算法原封不动；Remotion 官方 14 个技能整套保留。24 个测试全过。

github.com/zedlvz/cross-agent-muse-pack

（去 AI 味 CC BY-NC，仅限个人非商业）

## English single tweet

I reverse-engineered 7 viral Muse skills and turned them into one cross-agent pack: 19 skills, 7 agents, one command.

Codex · Claude · ChatGPT · Doubao · DeepSeek Harness · Gemini · WorkBuddy

9,000+ lines? No — just clean glue, upstream licenses kept, 24 tests green.

github.com/zedlvz/cross-agent-muse-pack

## 线程版（5 推）

1/ Muse can be as strong as the skills you feed it. 7 repos went viral. But every one of them hardcodes Muse: `media.generate_video`, `/tmp`, `python3`, even a default accent preference. Useless on Doubao / Codex / WorkBuddy.

2/ So I rewired them into a cross-agent pack: 19 skills, 7 targets — Codex, Claude, ChatGPT, Doubao, DeepSeek Harness, Gemini, WorkBuddy. One CLI: `node src/cli.mjs install --all --apply`.

3/ Highlights:
• Active-learning: locked + atomic memory, auto-redacts keys/paths before web search
• Less-AI-tone: detection algorithm untouched, cross-platform launcher fixes Windows UTF-16 bug
• X toolkit: upstream xkit.py untouched, login-free
• Video prompt lab: Muse / Seedance / prompt-only backends, ffmpeg probe + concat + frames

4/ Remotion: all 14 official skills kept intact (no flattening), plus Windows notes. Licenses kept per-skill: less-ai-tone is CC BY-NC 4.0 (personal non-commercial), Remotion Free License, glue code MIT.

5/ 24 tests passing, 0 broken markdown links, concat drift 0.021s. Repo: github.com/zedlvz/cross-agent-muse-pack

## 配图

建议配仓库首页截图 + 终端 `install --dry-run` 截图，首图用 `promo/cover.png`。