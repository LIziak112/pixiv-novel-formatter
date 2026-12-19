import { App, PluginSettingTab, Setting } from "obsidian";
import type PixivNovelFormatterPlugin from "./main";
import {
  BlankLineMode,
  DeeperHeadingMode,
  HighlightConversionMode,
  HrConversionMode,
  normalizeEmphasisChar,
  StrikethroughConversionMode,
} from "./types";

export class PixivSettingTab extends PluginSettingTab {
  private readonly plugin: PixivNovelFormatterPlugin;

  constructor(app: App, plugin: PixivNovelFormatterPlugin) {
    super(app, plugin);
    this.plugin = plugin;
  }

  override display(): void {
    const { containerEl } = this;
    containerEl.empty();

    new Setting(containerEl).setName("文字样式转换（2026 Pixiv 小说新语法）").setHeading();

    new Setting(containerEl)
      .setName("加粗转换（**文本** / __文本__ → [b:文本]）")
      .setDesc("将 Markdown 粗体与 <b>/<strong> 标签转换为 Pixiv 官方粗体标签 [b:...]。")
      .addToggle((toggle) =>
        toggle.setValue(this.plugin.settings.convertBold).onChange(async (value) => {
          await this.plugin.updateSettings({ convertBold: value });
        }),
      );

    new Setting(containerEl)
      .setName("斜体转换（*文本* / _文本_ → [i:文本]）")
      .setDesc(
        "将 Markdown 斜体与 <i>/<em> 转换为 [i:...]。粗斜体 ***文本*** 会自动嵌套为 [b:[i:文本]]，英文单词内的下划线（如 foo_bar）不会被误转。",
      )
      .addToggle((toggle) =>
        toggle.setValue(this.plugin.settings.convertItalic).onChange(async (value) => {
          await this.plugin.updateSettings({ convertItalic: value });
        }),
      );

    new Setting(containerEl)
      .setName("高亮语法（==文本==）转换方式")
      .setDesc("Obsidian 的 ==高亮== 默认可映射为 Pixiv 着重号 [[emphasismark:文本>・]]。")
      .addDropdown((dropdown) =>
        dropdown
          .addOption("emphasismark", "转为 Pixiv 着重号 [[emphasismark:文本>・]]")
          .addOption("bold", "转为 Pixiv 粗体 [b:文本]")
          .addOption("strip", "仅保留纯文本（去掉 ==）")
          .addOption("keep", "保持原样")
          .setValue(this.plugin.settings.highlightMode)
          .onChange(async (value) => {
            await this.plugin.updateSettings({
              highlightMode: value as HighlightConversionMode,
            });
          }),
      );

    new Setting(containerEl)
      .setName("双书名号（《《文本》》）转为着重号")
      .setDesc("兼容日系/轻小说常见的《《着重文本》》记法，自动转为 [[emphasismark:文本>・]]。")
      .addToggle((toggle) =>
        toggle
          .setValue(this.plugin.settings.convertDoubleAngleToEmphasis)
          .onChange(async (value) => {
            await this.plugin.updateSettings({ convertDoubleAngleToEmphasis: value });
          }),
      );

    new Setting(containerEl)
      .setName("着重号符号字符")
      .setDesc("Pixiv 支持任意单个字符（常用：・、﹅、○）。简体中文横排下着重号显示在文字下方。")
      .addText((text) =>
        text
          .setPlaceholder("・")
          .setValue(this.plugin.settings.emphasisMarkChar)
          .onChange(async (value) => {
            await this.plugin.updateSettings({
              emphasisMarkChar: normalizeEmphasisChar(value),
            });
          }),
      );

    new Setting(containerEl).setName("章节结构与分页").setHeading();

    new Setting(containerEl)
      .setName("Markdown 标题转为章节标签（# 标题 → [chapter:标题]）")
      .setDesc("转换后在 Pixiv 阅读界面左侧会自动生成章节目录。")
      .addToggle((toggle) =>
        toggle.setValue(this.plugin.settings.convertHeadingsToChapter).onChange(async (value) => {
          await this.plugin.updateSettings({ convertHeadingsToChapter: value });
          this.display();
        }),
      );

    if (this.plugin.settings.convertHeadingsToChapter) {
      new Setting(containerEl)
        .setName("转为 [chapter:] 的最大标题层级")
        .setDesc("例如设为 2 时，H1 (#) 和 H2 (##) 会转为 [chapter:标题]。")
        .addSlider((slider) =>
          slider
            .setLimits(1, 6, 1)
            .setValue(this.plugin.settings.maxChapterHeadingLevel)
            .setDynamicTooltip()
            .onChange(async (value) => {
              await this.plugin.updateSettings({ maxChapterHeadingLevel: value });
            }),
        );

      new Setting(containerEl)
        .setName("更深层级子标题（如 ### 小节）处理方式")
        .setDesc("避免小节标题污染左侧大目录时，可将其转为粗体行。")
        .addDropdown((dropdown) =>
          dropdown
            .addOption("bold", "转为粗体 [b:小节标题]")
            .addOption("chapter", "同样转为 [chapter:小节标题]")
            .addOption("plain", "仅保留纯文本（去掉 # 号）")
            .setValue(this.plugin.settings.deeperHeadingMode)
            .onChange(async (value) => {
              await this.plugin.updateSettings({
                deeperHeadingMode: value as DeeperHeadingMode,
              });
            }),
        );
    }

    new Setting(containerEl)
      .setName("分割线（--- / ***）转换方式")
      .setDesc(
        "默认转为场景分隔符（　　＊　　＊　　＊），避免把日常场景切换误切成硬翻页；需要硬翻页时可写 <!-- newpage --> 或 %%newpage%%，也可在此切换为 [newpage]。",
      )
      .addDropdown((dropdown) =>
        dropdown
          .addOption("scene-break", "转为自定义场景分隔符（默认）")
          .addOption("newpage", "转为 Pixiv 分页标签 [newpage]")
          .addOption("keep", "保留原分割线")
          .setValue(this.plugin.settings.hrMode)
          .onChange(async (value) => {
            await this.plugin.updateSettings({ hrMode: value as HrConversionMode });
            this.display();
          }),
      );

    if (this.plugin.settings.hrMode === "scene-break") {
      new Setting(containerEl)
        .setName("自定义场景分隔符")
        .setDesc("当分割线选为“场景分隔符”时输出的文本（你仍可用 <!-- newpage --> 或 %%newpage%% 手动强制分页）。")
        .addText((text) =>
          text
            .setPlaceholder("　　＊　　＊　　＊")
            .setValue(this.plugin.settings.customSceneBreak)
            .onChange(async (value) => {
              await this.plugin.updateSettings({ customSceneBreak: value });
            }),
        );
    }

    new Setting(containerEl).setName("注音、链接、插画与 Obsidian 语法清理").setHeading();

    new Setting(containerEl)
      .setName("注音转换（<ruby> 与 ｜汉字《注音》 → [[rb:汉字 > 注音]]）")
      .setDesc("支持 HTML <ruby>汉<rt>han</rt></ruby> 与轻小说竖线注音 ｜汉字《注音》。")
      .addToggle((toggle) =>
        toggle.setValue(this.plugin.settings.convertRuby).onChange(async (value) => {
          await this.plugin.updateSettings({ convertRuby: value });
        }),
      );

    new Setting(containerEl)
      .setName("超链接与页内跳转（[标题](URL) → [[jumpuri:标题 > URL]]）")
      .setDesc("外部 http(s) 链接转为 [[jumpuri:...]]，[跳转](#page-3) 转为 [jump:3]。")
      .addToggle((toggle) =>
        toggle.setValue(this.plugin.settings.convertLinks).onChange(async (value) => {
          await this.plugin.updateSettings({ convertLinks: value });
        }),
      );

    new Setting(containerEl)
      .setName("Pixiv 插画标签转换（![pixiv](作品ID) → [pixivimage:作品ID]）")
      .setDesc("支持 ![pixiv](12345678-2) 或粘贴 Pixiv 插画网址 ![](https://www.pixiv.net/artworks/12345678)。")
      .addToggle((toggle) =>
        toggle.setValue(this.plugin.settings.convertPixivImages).onChange(async (value) => {
          await this.plugin.updateSettings({ convertPixivImages: value });
        }),
      );

    new Setting(containerEl)
      .setName("移除顶部 YAML Frontmatter 属性区")
      .setDesc("自动剔除笔记开头的 --- 属性元数据，防止误转为分割线或混入正文。")
      .addToggle((toggle) =>
        toggle.setValue(this.plugin.settings.stripFrontmatter).onChange(async (value) => {
          await this.plugin.updateSettings({ stripFrontmatter: value });
        }),
      );

    new Setting(containerEl)
      .setName("移除 Obsidian 批注（%%...%% 与 <!--...-->）")
      .setDesc("自动清理草稿里的大纲备忘与隐藏注释（注：<!-- newpage --> 与 %%newpage%% 会专门识别为 [newpage]）。")
      .addToggle((toggle) =>
        toggle.setValue(this.plugin.settings.stripComments).onChange(async (value) => {
          await this.plugin.updateSettings({ stripComments: value });
        }),
      );

    new Setting(containerEl)
      .setName("剥离 Obsidian 内部双链括号（[[设定|显示名]] → 显示名）")
      .setDesc("保留人物/设定词条文本并去掉 [[ ]]，同时不会误伤 Pixiv 的 [[rb:...]] 等官方标签。")
      .addToggle((toggle) =>
        toggle.setValue(this.plugin.settings.unwrapWikiLinks).onChange(async (value) => {
          await this.plugin.updateSettings({ unwrapWikiLinks: value });
        }),
      );

    new Setting(containerEl)
      .setName("删除线（~~文本~~）处理方式")
      .setDesc("Pixiv 小说暂无官方删除线标签，可选择仅去掉波浪号或整段剔除（常用于废稿句）。")
      .addDropdown((dropdown) =>
        dropdown
          .addOption("strip-markers", "仅去掉 ~~ 符号，保留文字")
          .addOption("remove-text", "连同被划掉的文字一并删除")
          .addOption("keep", "保留 ~~文本~~ 原样")
          .setValue(this.plugin.settings.strikethroughMode)
          .onChange(async (value) => {
            await this.plugin.updateSettings({
              strikethroughMode: value as StrikethroughConversionMode,
            });
          }),
      );

    new Setting(containerEl).setName("段落排版微调").setHeading();

    new Setting(containerEl)
      .setName("段落空行处理")
      .setDesc("Markdown 通常段间空一行；若你喜欢紧凑排版可自动合并段间空行。")
      .addDropdown((dropdown) =>
        dropdown
          .addOption("keep", "保留原有空行（最多保留单空行）")
          .addOption("collapse", "紧凑模式（移除段间多余空行）")
          .setValue(this.plugin.settings.blankLineMode)
          .onChange(async (value) => {
            await this.plugin.updateSettings({ blankLineMode: value as BlankLineMode });
          }),
      );

    new Setting(containerEl)
      .setName("正文段首自动添加全角双空格缩进（　　）")
      .setDesc("开启后会为未缩进的正文自然段补齐两个全角空格，自动跳过 [chapter:]、[newpage] 与场景分隔符。")
      .addToggle((toggle) =>
        toggle
          .setValue(this.plugin.settings.autoIndentChineseParagraphs)
          .onChange(async (value) => {
            await this.plugin.updateSettings({ autoIndentChineseParagraphs: value });
          }),
      );
  }
}
