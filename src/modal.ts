import { App, ButtonComponent, Modal, Notice, TFile } from "obsidian";
import { computePlainCharacterCount } from "./converter";
import { ConversionResult } from "./types";

const PIXIV_CHAR_LIMIT = 300_000;

export class PixivPreviewModal extends Modal {
  private readonly result: ConversionResult;
  private readonly sourceFile: TFile | null;
  private readonly scopeLabel: string;

  constructor(app: App, result: ConversionResult, sourceFile: TFile | null, scopeLabel: string) {
    super(app);
    this.result = result;
    this.sourceFile = sourceFile;
    this.scopeLabel = scopeLabel;
  }

  override onOpen(): void {
    const { contentEl, modalEl, titleEl } = this;
    modalEl.addClass("pixiv-preview-modal");
    titleEl.textContent = `Pixiv 小说格式预览（${this.scopeLabel}）`;
    contentEl.empty();

    const headerEl = contentEl.createDiv({ cls: "pixiv-preview-header" });
    const statsEl = headerEl.createDiv({ cls: "pixiv-preview-stats" });

    const charBadge = statsEl.createSpan({ cls: "pixiv-stat-badge" });
    const plainBadge = statsEl.createSpan({ cls: "pixiv-stat-badge" });
    const tagSummaryBadge = statsEl.createSpan({ cls: "pixiv-stat-badge" });

    const updateCharBadges = (currentText: string): void => {
      const totalChars = Array.from(currentText).length;
      const plainChars = computePlainCharacterCount(currentText);
      charBadge.textContent = `含标签总字数: ${totalChars.toLocaleString()} / 300,000`;
      if (totalChars > PIXIV_CHAR_LIMIT) {
        charBadge.addClass("is-warning");
      } else {
        charBadge.classList.remove("is-warning");
      }
      plainBadge.textContent = `纯正文字符: ${plainChars.toLocaleString()}`;
    };

    const { stats } = this.result;
    updateCharBadges(this.result.text);
    tagSummaryBadge.textContent =
      `粗体 ${stats.boldCount} · 斜体 ${stats.italicCount} · 着重号 ${stats.emphasisCount} · 章节 ${stats.chapterCount} · 分页 ${stats.newpageCount} · 注音 ${stats.rubyCount}`;

    const textarea = contentEl.createEl("textarea", {
      cls: "pixiv-preview-textarea",
      attr: {
        spellcheck: "false",
      },
    });
    textarea.value = this.result.text;
    textarea.addEventListener("input", () => {
      updateCharBadges(textarea.value);
    });

    const cheatSheet = contentEl.createDiv({ cls: "pixiv-cheat-sheet" });
    cheatSheet.appendText("Pixiv 官方小说标签速查：");
    const sampleTags = [
      "[b:粗体]",
      "[i:斜体]",
      "[[emphasismark:着重>・]]",
      "[chapter:章节]",
      "[newpage]",
      "[[rb:汉字 > 注音]]",
      "[[jumpuri:标题 > URL]]",
      "[pixivimage:作品ID]",
    ];
    sampleTags.forEach((tag, idx) => {
      if (idx > 0) {
        cheatSheet.appendText(" · ");
      }
      cheatSheet.createEl("code", { text: tag });
    });

    const actionsEl = contentEl.createDiv({ cls: "pixiv-preview-actions" });

    if (this.sourceFile !== null) {
      new ButtonComponent(actionsEl)
        .setButtonText("导出为 .pixiv.txt 文件")
        .onClick(async () => {
          await this.exportToTxtFile(textarea.value);
        });
    }

    new ButtonComponent(actionsEl)
      .setButtonText("复制到剪贴板")
      .setCta()
      .onClick(async () => {
        await navigator.clipboard.writeText(textarea.value);
        new Notice("已复制 Pixiv 小说格式文本，可直接粘贴至 Pixiv 投稿页！");
        this.close();
      });
  }

  private async exportToTxtFile(content: string): Promise<void> {
    if (!this.sourceFile) {
      return;
    }
    const folderPrefix =
      this.sourceFile.parent && this.sourceFile.parent.path !== "/"
        ? `${this.sourceFile.parent.path}/`
        : "";
    const targetPath = `${folderPrefix}${this.sourceFile.basename}.pixiv.txt`;
    const existing = this.app.vault.getAbstractFileByPath(targetPath);

    if (existing instanceof TFile) {
      await this.app.vault.modify(existing, content);
    } else {
      await this.app.vault.create(targetPath, content);
    }
    new Notice(`已导出至: ${targetPath}`);
  }

  override onClose(): void {
    this.contentEl.empty();
  }
}
