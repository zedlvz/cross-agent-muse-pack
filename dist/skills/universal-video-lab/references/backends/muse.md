# 后端：Muse（内置视频）

仅当用户在 Muse 里，且当前会话确实存在 `media.generate_video` 工具时才选这条。

## 调用要点
- 传参按工具真实 schema：`{kind: image}` + `{kind: text}` 有序传，图在前、文在后。
- 单条最长、默认时长、画幅按工具当前说明；提示词开头写明目标时长。
- 多段长片：如果工具返回 `snapshot_id`，第 N+1 段传 `resume_from_snapshot_id = 第 N 段的 snapshot_id`，不重传参考图。
- 参考图文件名用 ASCII；`/tmp` 是临时的，传图前确认文件还在。
- 403 `video_not_available` 是该账号/地区不可用，不要换参数反复重试；`model_overloaded` 稍后再试。

## 核查清单
- [ ] 工具存在且参数 schema 已核
- [ ] 提示词已让用户定稿
- [ ] 参考图存在且文件名为 ASCII
- [ ] 抽帧验收后再交付