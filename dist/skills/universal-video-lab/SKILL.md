---
name: universal-video-lab
description: 中文触发：用户要写视频提示词、做 AI 短视频/产品短片/长片分段、生成视频后抽帧验收、把几段视频拼成一条、或者问“这段视频画面吃进提示词了吗”时使用。六段式提示词模板 → 按当前环境真实可用的视频后端生成（Muse / 豆包 Seedance / 纯提示词兜底）→ 多段拼接 → ffmpeg 抽帧验收 → 写案例卡。不承诺锁脸，本环境没有视频工具时只交付提示词、绝不伪造生成结果。跨 7 端通用。
license: MIT
---

# 通用视频提示词实验室（universal-video-lab）

从提示词到成片验收的完整闭环，适配多个视频后端；换一个 AI 也能用。

## 工作流程

1. **发现当前后端（必须先做）**：看这次会话里真正存在哪些视频生成工具，按 `references/backends/` 选：
   - `references/backends/muse.md`：Muse 且 `media.generate_video` 存在时；
   - `references/backends/doubao-seedance.md`：豆包 / Seedance 视频工具存在时；
   - `references/backends/prompt-only.md`：没有可用视频工具时——只交付提示词、分镜时间表、接续参考图方案与验收清单，**明确告诉用户“本环境没生成视频”**，绝不编造生成结果。
   - 把选定的后端和参数先告诉用户，再动手。

2. **镜头设计（可选）**：装了 `cinematic-shot-design` 就用它做导演风格/镜头决策，没装就自己按基础镜头语言（景别、机位、运镜、光线、时长）写清楚，不卡死。

3. **写提示词**：按 `references/prompt-template.md` 的六段式模板；用户定稿后**原样传入**，不擅自改写扩写。对白规则见 `references/dialogue.md`：台词语言和口音听用户本次要求；用户没指定时用自然普通话，不强行加地方口音。

4. **生成**：
   - 可用时长、画幅、分辨率以**当前工具的真实参数说明**为准（不要硬编码 30 秒/10 秒）。
   - 参考图先确认文件存在；中文文件名在某些后端会上传失败，先复制成 ASCII 文件名再传。
   - 超过当前单条上限才拆段；每段一个独立提示词，段首声明本段位置与延续的人物/场景/光线。
   - 真实生成前把最终提示词和参数给用户看并等确认；本技能开发/测试阶段不调用付费生成。

5. **一致性**：见 `references/consistency.md`。通用做法：人物描述逐字复用 + 参考图/角色设定图 + 用上一段清晰尾帧（避开模糊转场帧）当下一段首帧或参考图；不夸大锁脸能力。

6. **拼接与验收**（只调本机 ffmpeg/ffprobe）：
   ```
   node <本技能目录>/scripts/py-run.mjs scripts/video_tools.py probe <视频>
   node <本技能目录>/scripts/py-run.mjs scripts/video_tools.py frames <视频> 6 ./frames <前缀>
   node <本技能目录>/scripts/py-run.mjs scripts/video_tools.py last-frame <视频> ./last.png
   node <本技能目录>/scripts/py-run.mjs scripts/video_tools.py concat <成片.mp4> <段1> <段2> ...
   ```
   - `concat` 会先比对编码器/宽高/像素格式/帧率/音频参数：一致直接流拷贝；不一致自动先统一规格转码再拼，拼完用 ffprobe 核时长并报告误差。
   - 每段和全片都要抽帧看过再交付；**看不见画面听不见声音的事必须明说**，音频/口型/动态连贯性交用户终验。

7. **审片（可选）**：装了 `ai-director-video-review` 就用它按 single/variants/sequence 模式审片；没装就自己按「吃进项 / 偏差项 / 原因推测 / 返修建议」写结论。

8. **沉淀案例卡**：写到当前工作区的 `video-lab/cases/<日期>-<主题>.md`（不要写进技能安装目录，防升级冲掉或云端只读）。格式：提示词要点、生成参数、结果、偏差、教训。

## 硬规则

1. 所有回复用简体中文。
2. 提示词以用户定稿为准；我写的版本先给用户看，确认后再生成。
3. 不承诺锁脸、不保证参考图一定像；动手前先说清楚。
4. 成片后用 `probe` 核真实时长/分辨率再下结论；提示词写了 20 秒不等于成片是 20 秒。
5. 每次生成后必须抽帧看过再交付；没看过的片子不说“没问题”。
6. 任何情况下不编造画面/声音细节——没验过就说没验过。
7. 本环境没有视频工具时只交付提示词与验收清单，不伪造视频文件或“已生成”的截图。

## 目录

- `references/prompt-template.md` 六段式模板
- `references/dialogue.md` 对白规范
- `references/consistency.md` 人物一致性
- `references/stitch-workflow.md` 分段 → 拼接 → 验证
- `references/model-notes.md` 通用能力边界
- `references/integration.md` 与镜头设计 / 审片技能衔接
- `references/backends/` 后端配置（muse / doubao-seedance / prompt-only）

## 来源与许可

MIT。基于 `masonmosen/muse-video-prompt-skill`（MIT）重写去除了 Muse 专属硬编码，原作者署名见 `LICENSE-upstream-muse-video-prompt-skill.txt`。