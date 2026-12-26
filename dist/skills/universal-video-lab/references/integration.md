# 与镜头设计 / 审片技能衔接

```
cinematic-shot-design（可选，生成前）
  场景/情绪 → 导演风格匹配 → 镜头决策 → 可执行 prompt
        │
        ▼
universal-video-lab（生成中）← 本 skill
  六段式模板归位 → 按当前后端生成 → 长片分段接续 → ffmpeg 拼接 → 抽帧验收
        │
        ▼
ai-director-video-review（可选，生成后）
  single / variants / sequence 三模式 → 技术完整性 + 连续性 + 生成痕迹检查
  → 发布结论 + 最小返修方案
```

## 衔接规则
- 装了 `cinematic-shot-design` 才调用；没装就自己完成基础镜头设计与提示词。它的输出按六段式模板字段归位后再交用户定稿。
- 装了 `ai-director-video-review` 才调用；没装就自己写「吃进项 / 偏差项 / 返修建议 / 待用户终验」。
- 审片时把提示词、分镜、参考图和创作意图一起给审片技能，避免把有意的叙事变化误判成连续性错误。
- 观察与推断分离：报告里无法确认的不写成事实，标待确认。