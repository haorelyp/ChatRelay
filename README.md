# ChatRelay · 对话接力

ChatRelay 是一个面向 Microsoft Edge 的扩展，支持 Gemini、ChatGPT 和豆包网页版。它可以把常用语、图片和文件带到另一个 AI 对话的草稿里，由用户确认后手动发送。

## 功能

- **常用语**：搜索、排序、配色和 JSON 备份，可插到光标处、开头或结尾。
- **MD 卡片**：将本地 Markdown 文件拖入面板，之后可以一键作为附件添加。网页原件无法读取时，匹配的本地副本可自动补齐。
- **跨站暂存**：从历史消息选择文字、图片和可读取的附件，勾选后追加到当前草稿。一次暂存的附件总量可达 50 MB，实际上传仍受目标网站限制。
- **本地保存**：扩展使用浏览器本地存储和 IndexedDB 保存数据。添加附件时，文件交给当前网站的上传入口。

## 在 Edge 安装

1. 解压 ZIP，将 ChatRelay 文件夹放到长期保留的位置。
2. 打开 `edge://extensions`，启用「开发人员模式」。
3. 选择「加载解压缩的扩展」，选中包含 `manifest.json` 的 ChatRelay 文件夹。
4. 刷新 Gemini、ChatGPT 或豆包网页，打开悬浮入口。

原名 GeminiQuickInsert。原扩展的常用语 JSON 备份可以导入 ChatRelay，MD 卡片需要从本地原文件重新导入。

## 开发

本项目在 Codex 协助下开发，使用 JavaScript 和 Manifest V3，加载解压目录即可试用。
