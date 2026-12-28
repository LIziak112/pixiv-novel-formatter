# Pixiv Novel Formatter（Obsidian → Pixiv 小说语法转换插件）

将你在 Obsidian 中用 Markdown 撰写的小说稿一键转换为 **Pixiv 小说官方特殊标签语法**（全面适配 2026 年 4 月 Pixiv 小说新增的 `[b:粗体]`、`[i:斜体]`、`[[emphasismark:着重号>・]]` 以及章节、分页、注音、插画与跳转标签）。

## 支持的语法映射一览

| Obsidian Markdown 写法 | 转换后的 Pixiv 小说输出 | 说明 |
| :--- | :--- | :--- |
| `**加粗**` / `__加粗__` / `<b>加粗</b>` | `[b:加粗]` | 官方粗体标签 |
| `*斜体*` / `_斜体_` / `<i>斜体</i>` | `[i:斜体]` | 官方斜体标签（自动保护英文 `snake_case` 与网址内的 `_`） |
| `***粗斜体***` / `**_粗斜体_**` | `[b:[i:粗斜体]]` | 粗体与斜体嵌套（同样支持 `**粗体含*斜体*嵌套**`） |
| `==高亮==` / `《《着重》》` | `[[emphasismark:着重>・]]` | 官方着重号（可在设置中改为 `﹅`、`○` 或映射为粗体） |
| `# 第一章 标题` / `## 标题` | `[chapter:第一章 标题]` | 生成 Pixiv 左侧章节目录；更深小节 `###` 默认转为 `[b:小节]` |
| `---` / `***` | `　　＊　　＊　　＊` | 默认转为视觉场景分隔符（避免把场景切换切成硬翻页；可在设置中改为 `[newpage]`） |
| `<!-- newpage -->` / `%%newpage%%` | `[newpage]` | 显式硬翻页标签（在需要切分 Pixiv 独立页码处使用） |
| `｜汉字《注音》` / `<ruby>汉<rt>han</rt></ruby>` | `[[rb:汉字 > 注音]]` | 官方注音（Ruby / 振假名）标签 |
| `[标题](https://...)` | `[[jumpuri:标题 > https://...]]` | 外部网页或站内作品链接 |
| `[跳至第3页](#page-3)` | `[jump:3]` | 小说内指定页码跳转 |
| `![pixiv](12345678)` / `![pixiv](12345678-2)` | `[pixivimage:12345678-2]` | 引用 Pixiv 插画 ID（支持直接粘贴 `pixiv.net/artworks/ID` 网址） |
| 顶部 YAML `--- ... ---`、`%%批注%%`、`[[双链|别名]]` | 自动剔除元数据与批注，双链保留纯文本 `别名` | 避免 Obsidian 设定集双链与大纲备忘泄露到发布正文中 |

> **幂等安全保护**：如果你的稿件中已经混写了 `[b:...]`、`[i:...]`、`[[rb:...]]`、`[newpage]` 等原生 Pixiv 标签，多次运行转换不会重复套壳或破坏已有标签。

## 安装方法（开箱即用，无需编译）

1. 将本仓库（或压缩包中的 `pixiv-novel-formatter` 文件夹，内含 `main.js`、`manifest.json`、`styles.css`）复制到你的 Obsidian 仓库插件目录：
   `<你的Obsidian库>/.obsidian/plugins/pixiv-novel-formatter/`
2. 打开 Obsidian → **设置（Settings）** → **第三方插件（Community plugins）** → 刷新并开启 **Pixiv Novel Formatter**。

## 使用方式

插件默认优先保护你的 Markdown 原稿，提供 3 种顺手的工作流：

1. **左侧边栏图标 / 右键菜单 → 预览并导出面板**：打开实时预览弹窗，查看**纯正文字符数**与**含标签总字符数（上限 300,000 字告警）**、各标签统计，支持在框内微调后**一键复制到剪贴板**或**导出为文本文件**。全文默认保存为 `<笔记名>.pixiv.txt`，路径已占用时可另存或取消，已有文件也可明确确认覆盖。选区默认保存为 `<笔记名>.selection.pixiv.txt`，路径已占用时自动编号。
2. **命令面板（`Ctrl/Cmd + P`）或编辑器右键一键复制**：
   - `Pixiv Novel Formatter: 复制全文为 Pixiv 小说格式（不修改原稿）`
   - `Pixiv Novel Formatter: 复制选中内容为 Pixiv 小说格式（不修改原稿）`
3. **原地替换（支持 `Ctrl/Cmd + Z` 撤销）**：
   - `Pixiv Novel Formatter: 将选中文本原地转换为 Pixiv 小说语法`
   - `Pixiv Novel Formatter: 将当前笔记全文原地转换为 Pixiv 小说语法`

## 二次开发与本地构建

```bash
npm install
npm run build   # 使用 esbuild 打包生成 main.js
npm test        # 运行 Node 单元测试与运行时加载测试
```
