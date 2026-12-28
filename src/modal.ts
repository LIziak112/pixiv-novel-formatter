import { App, ButtonComponent, Modal, Notice, TFile } from "obsidian";
import { computePlainCharacterCount } from "./converter";
import { ConversionResult } from "./types";

const PIXIV_CHAR_LIMIT = 300_000;

export class PixivPreviewModal extends Modal {
  constructor(
    app: App,
    private readonly result: ConversionResult,
    private readonly sourceFile: TFile | null,
    private readonly scopeLabel: string,
    private readonly isSelection: boolean,
  ) {
    super(app);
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
      const exportButton = new ButtonComponent(actionsEl).setButtonText("导出为 .pixiv.txt 文件");
      exportButton.onClick(async () => {
        exportButton.setDisabled(true);
        try {
          await this.exportToTxtFile(textarea.value);
        } catch (error) {
          new Notice(`导出失败：${error instanceof Error ? error.message : String(error)}`);
        } finally {
          exportButton.setDisabled(false);
        }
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
    const stem = `${folderPrefix}${this.sourceFile.basename}`;
    const targetPath = `${stem}.pixiv.txt`;
    const { vault } = this.app;
    let savedPath = targetPath;

    if (this.isSelection) {
      savedPath = await this.createUniqueExport(`${stem}.selection`, content, 1);
    } else if (!(await this.tryCreateExport(targetPath, content))) {
      const existing = vault.getAbstractFileByPath(targetPath);
      const original = existing instanceof TFile ? await vault.read(existing) : null;
      const choice = await new Promise<ExportChoice>((resolve) => {
        new PixivExportConflictModal(this.app, targetPath, existing instanceof TFile, resolve).open();
      });
      if (choice === "cancel") {
        return;
      }
      if (choice === "save-as") {
        savedPath = await this.createUniqueExport(stem, content, 2);
      } else if (existing instanceof TFile) {
        await vault.process(existing, (current) => {
          if (
            existing.path !== targetPath ||
            vault.getAbstractFileByPath(targetPath) !== existing ||
            current !== original
          ) {
            throw new Error("目标文件在确认期间已变更，请重新导出。");
          }
          return content;
        });
      }
    }
    new Notice(`已导出至: ${savedPath}`);
  }

  private async createUniqueExport(stem: string, content: string, firstIndex: number): Promise<string> {
    for (let index = firstIndex; ; index++) {
      const suffix = index === 1 ? "" : `-${index}`;
      const path = `${stem}${suffix}.pixiv.txt`;
      if (await this.tryCreateExport(path, content)) {
        return path;
      }
    }
  }

  private async tryCreateExport(path: string, content: string): Promise<boolean> {
    const { vault } = this.app;
    const exists = () => vault.getAbstractFileByPath(path) !== null || vault.adapter.exists(path);
    if (await exists()) {
      return false;
    }
    try {
      await vault.create(path, content);
      return true;
    } catch (error) {
      // Another export may have claimed the path after the availability check.
      if (await exists()) {
        return false;
      }
      throw error;
    }
  }

  override onClose(): void {
    this.contentEl.empty();
  }
}

type ExportChoice = "cancel" | "save-as" | "overwrite";

class PixivExportConflictModal extends Modal {
  private choice: ExportChoice = "cancel";

  constructor(
    app: App,
    private readonly targetPath: string,
    private readonly canOverwrite: boolean,
    private readonly resolve: (choice: ExportChoice) => void,
  ) {
    super(app);
  }

  override onOpen(): void {
    this.titleEl.textContent = "导出路径已存在";
    this.contentEl.createEl("p", { text: this.targetPath });
    const actionsEl = this.contentEl.createDiv({ cls: "pixiv-preview-actions" });

    new ButtonComponent(actionsEl).setButtonText("取消").onClick(() => this.close());
    if (this.canOverwrite) {
      new ButtonComponent(actionsEl)
        .setButtonText("确认覆盖")
        .setWarning()
        .onClick(() => {
          this.choice = "overwrite";
          this.close();
        });
    }
    new ButtonComponent(actionsEl)
      .setButtonText("另存为新文件")
      .setCta()
      .onClick(() => {
        this.choice = "save-as";
        this.close();
      });
  }

  override onClose(): void {
    this.contentEl.empty();
    this.resolve(this.choice);
  }
}
