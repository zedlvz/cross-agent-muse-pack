# Windows 使用注意（cross-agent-muse-pack 附加）

1. **传参数用 JSON 文件**：PowerShell 里 `--props='{"title": "x"}'` 这种单引号内联 JSON 容易转义翻车，改成写一个 `props.json`，再传 `--props=./props.json`。
2. **渲染写明 composition id**：先跑 `npx remotion compositions` 查出 id，再 `npx remotion render < composition-id > out.mp4`，别让交互式选择器卡住。
3. **渲染参数**：符合 Free License 资格才用 `--license-key=free-license`；开发/测试渲染加 `--is-production=false`；不确定商业许可资格先问用户。
4. **脚手架**：只在用户确认的新子文件夹里跑 `npx create-video@latest`，会装依赖、可能初始化 Git；绝不在非空现有仓库根目录脚手架。只有用户明确说“渲染/导出/给我 MP4”才渲染。
5. **许可证**：Remotion 不是 MIT。Free License 只对个人和 ≤3 人公司免费，更大的团队需要买官方商业许可（见 `remotion-license` 技能）。
