import { Editor, MarkdownFileInfo, MarkdownView, Menu, Notice, Plugin, TFile } from "obsidian";
import { convertMarkdownToPixiv } from "./converter";
import { PixivPreviewModal } from "./modal";
import { PixivSettingTab } from "./settings";
import { ConversionResult, DEFAULT_SETTINGS, parseSettings, PixivPluginSettings } from "./types";

export default class PixivNovelFormatterPlugin extends Plugin {
  settings: PixivPluginSettings = { ...DEFAULT_SETTINGS };

  override async onload(): Promise<void> {
    await this.loadSettings();

    this.addRibbonIcon("book-open", "转换为 Pixiv 小说格式（预览与复制）", () => {
      const view = this.app.workspace.getActiveViewOfType(MarkdownView);
      if (!view) {
        new Notice("请先打开一篇 Markdown 小说笔记。");
        return;
      }
      this.openPreviewForEditor(view.editor, view.file);
    });

    this.addCommand({
      id: "copy-note-as-pixiv",
      name: "复制全文为 Pixiv 小说格式（不修改原稿）",
      icon: "copy",
      editorCallback: async (editor: Editor) => {
        const result = convertMarkdownToPixiv(editor.getValue(), this.settings);
        await this.copyWithNotice(result, "全文");
      },
    });

    this.addCommand({
      id: "copy-selection-as-pixiv",
      name: "复制选中内容为 Pixiv 小说格式（不修改原稿）",
      icon: "clipboard-copy",
      editorCheckCallback: (checking: boolean, editor: Editor) => {
        const hasSelection = editor.somethingSelected();
        if (!hasSelection) {
          return false;
        }
        if (!checking) {
          const result = convertMarkdownToPixiv(editor.getSelection(), this.settings);
          void this.copyWithNotice(result, "选中片段");
        }
        return true;
      },
    });

    this.addCommand({
      id: "preview-pixiv-output",
      name: "预览并导出 Pixiv 小说格式（含字数与标签统计）",
      icon: "book-open",
      editorCallback: (editor: Editor, ctx: MarkdownView | MarkdownFileInfo) => {
        this.openPreviewForEditor(editor, ctx.file);
      },
    });

    this.addCommand({
      id: "replace-selection-with-pixiv",
      name: "将选中文本原地转换为 Pixiv 小说语法",
      icon: "replace",
      editorCheckCallback: (checking: boolean, editor: Editor) => {
        const hasSelection = editor.somethingSelected();
        if (!hasSelection) {
          return false;
        }
        if (!checking) {
          const result = convertMarkdownToPixiv(editor.getSelection(), this.settings);
          editor.replaceSelection(result.text);
          new Notice(this.buildSummaryMessage(result, "已原地转换选中文本"));
        }
        return true;
      },
    });

    this.addCommand({
      id: "replace-note-with-pixiv",
      name: "将当前笔记全文原地转换为 Pixiv 小说语法",
      icon: "file-edit",
      editorCallback: (editor: Editor) => {
        const result = convertMarkdownToPixiv(editor.getValue(), this.settings);
        editor.setValue(result.text);
        new Notice(this.buildSummaryMessage(result, "已原地转换当前笔记（可按 Ctrl/Cmd+Z 撤销）"));
      },
    });

    this.registerEvent(
      this.app.workspace.on(
        "editor-menu",
        (menu: Menu, editor: Editor, info: MarkdownView | MarkdownFileInfo) => {
          menu.addSeparator();
          if (editor.somethingSelected()) {
            menu.addItem((item) =>
              item
                .setTitle("Pixiv 小说：复制选中内容为 Pixiv 格式")
                .setIcon("clipboard-copy")
                .onClick(async () => {
                  const result = convertMarkdownToPixiv(editor.getSelection(), this.settings);
                  await this.copyWithNotice(result, "选中片段");
                }),
            );
            menu.addItem((item) =>
              item
                .setTitle("Pixiv 小说：原地转换选中内容")
                .setIcon("replace")
                .onClick(() => {
                  const result = convertMarkdownToPixiv(editor.getSelection(), this.settings);
                  editor.replaceSelection(result.text);
                  new Notice(this.buildSummaryMessage(result, "已原地转换选中文本"));
                }),
            );
          } else {
            menu.addItem((item) =>
              item
                .setTitle("Pixiv 小说：复制全文为 Pixiv 格式")
                .setIcon("copy")
                .onClick(async () => {
                  const result = convertMarkdownToPixiv(editor.getValue(), this.settings);
                  await this.copyWithNotice(result, "全文");
                }),
            );
          }

          menu.addItem((item) =>
            item
              .setTitle("Pixiv 小说：打开预览与导出面板")
              .setIcon("book-open")
              .onClick(() => {
                this.openPreviewForEditor(editor, info.file);
              }),
          );
        },
      ),
    );

    this.addSettingTab(new PixivSettingTab(this.app, this));
  }

  private openPreviewForEditor(editor: Editor, file: TFile | null): void {
    const hasSelection = editor.somethingSelected();
    const sourceText = hasSelection ? editor.getSelection() : editor.getValue();
    const scopeLabel = hasSelection ? "当前选中内容" : file ? file.basename : "全文";
    const result = convertMarkdownToPixiv(sourceText, this.settings);
    new PixivPreviewModal(this.app, result, file, scopeLabel, hasSelection).open();
  }

  private async copyWithNotice(result: ConversionResult, scopeLabel: string): Promise<void> {
    await navigator.clipboard.writeText(result.text);
    new Notice(this.buildSummaryMessage(result, `已复制${scopeLabel}为 Pixiv 小说格式`));
  }

  private buildSummaryMessage(result: ConversionResult, actionPrefix: string): string {
    const { stats } = result;
    const tagTotal =
      stats.boldCount +
      stats.italicCount +
      stats.emphasisCount +
      stats.chapterCount +
      stats.newpageCount +
      stats.rubyCount +
      stats.linkCount +
      stats.imageCount;
    return `${actionPrefix}（纯正文 ${stats.plainCharCount.toLocaleString()} 字，共转换 ${tagTotal} 处标签）`;
  }

  async loadSettings(): Promise<void> {
    const raw = await this.loadData();
    this.settings = parseSettings(raw);
  }

  async updateSettings(patch: Partial<PixivPluginSettings>): Promise<void> {
    this.settings = parseSettings({
      ...this.settings,
      ...patch,
    });
    await this.saveData(this.settings);
  }
}
