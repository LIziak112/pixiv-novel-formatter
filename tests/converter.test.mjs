import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(__dirname, "..");

let esbuild;
try {
  esbuild = require("esbuild");
} catch {
  esbuild = require("/app/node_modules/esbuild");
}

const converterBundle = esbuild.buildSync({
  entryPoints: [path.join(projectRoot, "src/converter.ts")],
  bundle: true,
  format: "cjs",
  platform: "node",
  write: false,
});

const converterModule = { exports: {} };
const loadConverter = new Function("module", "exports", converterBundle.outputFiles[0].text);
loadConverter(converterModule, converterModule.exports);
const { convertMarkdownToPixiv, computePlainCharacterCount } = converterModule.exports;

test("converts bold (**text**, __text__, <b>, <strong>) to [b:text]", () => {
  const md = "她低声说：**绝对不要回头**，还有 __这是命令__ 以及 <strong>立刻离开</strong>。";
  const res = convertMarkdownToPixiv(md);
  assert.equal(
    res.text,
    "她低声说：[b:绝对不要回头]，还有 [b:这是命令] 以及 [b:立刻离开]。",
  );
  assert.equal(res.stats.boldCount, 3);
});

test("converts italic (*text*, _text_, <i>, <em>) to [i:text] without breaking snake_case or URLs", () => {
  const md =
    "（*……这真的是正确的选择吗？*）_微凉的风_ 吹过 `user_name_id` 和 foo_bar_baz，详见 [主页](https://www.pixiv.net/my_novel_1)。";
  const res = convertMarkdownToPixiv(md);
  assert.equal(
    res.text,
    "（[i:……这真的是正确的选择吗？]）[i:微凉的风] 吹过 user_name_id 和 foo_bar_baz，详见 [[jumpuri:主页 > https://www.pixiv.net/my_novel_1]]。",
  );
  assert.equal(res.stats.italicCount, 2);
  assert.equal(res.stats.linkCount, 1);
});

test("converts bold+italic (***text***, **_text_**) and nested bold/italic cleanly", () => {
  const md = "一声 ***轰隆巨响***，接着是 **外层加粗与*内层斜体*的组合**！";
  const res = convertMarkdownToPixiv(md);
  assert.equal(
    res.text,
    "一声 [b:[i:轰隆巨响]]，接着是 [b:外层加粗与[i:内层斜体]的组合]！",
  );
});

test("converts Obsidian highlights (==text==) and 《《text》》 to Pixiv emphasis marks", () => {
  const md = "那句话宛如 ==诅咒== 一般，刻下了《《无法磨灭》》的痕迹。";
  const res = convertMarkdownToPixiv(md, { emphasisMarkChar: "・" });
  assert.equal(
    res.text,
    "那句话宛如 [[emphasismark:诅咒>・]] 一般，刻下了[[emphasismark:无法磨灭>・]]的痕迹。",
  );
  assert.equal(res.stats.emphasisCount, 2);
});

test("defaults horizontal rules (---) to scene break 　　＊　　＊　　＊ while converting <!-- newpage --> to [newpage]", () => {
  const md = `---
title: 星海迷航
tags: [pixiv, novel]
---
%% 这里是大纲备忘，不应出现在正文中 %%
# 第一章 **黎明之前**

第一段正文内容。

### 小节一：启程

---

<!-- newpage -->
第二页正文。`;

  const res = convertMarkdownToPixiv(md);
  assert.equal(
    res.text,
    `[chapter:第一章 黎明之前]

第一段正文内容。

[b:小节一：启程]

　　＊　　＊　　＊

[newpage]
第二页正文。`,
  );
  assert.equal(res.stats.chapterCount, 1);
  assert.equal(res.stats.newpageCount, 1);
});

test("supports opt-in hrMode='newpage' when user explicitly wants --- converted to [newpage]", () => {
  const md = "上页结尾。\n\n---\n\n下页开头。";
  const res = convertMarkdownToPixiv(md, { hrMode: "newpage" });
  assert.equal(res.text, "上页结尾。\n\n[newpage]\n\n下页开头。");
  assert.equal(res.stats.newpageCount, 1);
});

test("converts ruby annotations (<ruby> and ｜漢字《かんじ》), Pixiv images, page jumps, and unwraps Obsidian WikiLinks", () => {
  const md = [
    "少年望向｜星海《ほしうみ》与 <ruby>運命<rp>(</rp><rt>さだめ</rt><rp>)</rp></ruby>。",
    "参见人物设定 [[角色卡/艾莉丝|艾莉丝]] 与 [[王都阿卡迪亚#历史]]，去掉嵌入 ![[草图.png]]。",
    "![pixiv](12345678-2)",
    "![](https://www.pixiv.net/artworks/98765432)",
    "分支选项：[前往第3页](#page-3)",
  ].join("\n");

  const res = convertMarkdownToPixiv(md);
  assert.equal(
    res.text,
    [
      "少年望向[[rb:星海 > ほしうみ]]与 [[rb:運命 > さだめ]]。",
      "参见人物设定 艾莉丝 与 王都阿卡迪亚，去掉嵌入 。",
      "[pixivimage:12345678-2]",
      "[pixivimage:98765432]",
      "分支选项：[jump:3]",
    ].join("\n"),
  );
  assert.equal(res.stats.rubyCount, 2);
  assert.equal(res.stats.imageCount, 2);
  assert.equal(res.stats.linkCount, 1);
});

test("conversion is strictly idempotent when run multiple times on already-converted Pixiv text", () => {
  const md = `# 序章
她轻声说：*对不起*，我 **绝不** 后悔，这是 ==约定==。
[[rb:pixiv > ピクシブ]] [[jumpuri:作品页 > https://www.pixiv.net/novel/show.php?id=1_2_3]]
---
%%newpage%%
![pixiv](11223344)`;

  const once = convertMarkdownToPixiv(md);
  const twice = convertMarkdownToPixiv(once.text);
  assert.equal(twice.text, once.text);
});

test("supports Chinese paragraph full-width indentation while skipping scene breaks and Pixiv structural tags", () => {
  const md = `# 第一章\n第一段话。\n　　已经缩进的第二段。\n---\n%%newpage%%\n![pixiv](123456)`;
  const res = convertMarkdownToPixiv(md, {
    autoIndentChineseParagraphs: true,
    blankLineMode: "collapse",
  });
  assert.equal(
    res.text,
    `[chapter:第一章]\n　　第一段话。\n　　已经缩进的第二段。\n　　＊　　＊　　＊\n[newpage]\n[pixivimage:123456]`,
  );
  assert.equal(computePlainCharacterCount("[b:你好][i:世界][newpage]"), 4);
});

async function loadPlugin(vault = {}) {
  const registeredCommands = [];
  let ribbonRegistered = false;
  let settingTabRegistered = false;
  let editorMenuRegistered = false;
  let clipboardContent = "";

  const modals = [];
  const notices = [];
  const navigator = {
    clipboard: {
      async writeText(text) {
        clipboardContent = text;
      },
    },
  };

  class MockPlugin {
    constructor(app, manifest) {
      this.app = app;
      this.manifest = manifest;
    }
    async loadData() {
      return { emphasisMarkChar: "﹅" };
    }
    async saveData() {}
    addCommand(cmd) {
      registeredCommands.push(cmd);
      return cmd;
    }
    addRibbonIcon() {
      ribbonRegistered = true;
      return {};
    }
    addSettingTab() {
      settingTabRegistered = true;
    }
    registerEvent(ev) {
      return ev;
    }
  }

  class MockPluginSettingTab {
    constructor(app, plugin) {
      this.app = app;
      this.plugin = plugin;
    }
  }

  class MockElement {
    classList = { remove() {} };

    constructor(modal) {
      this.modal = modal;
    }

    empty() {}
    addClass() {}
    appendText() {}
    addEventListener() {}

    createDiv() {
      return new MockElement(this.modal);
    }

    createSpan() {
      return new MockElement(this.modal);
    }

    createEl(tag) {
      const element = new MockElement(this.modal);
      if (tag === "textarea") this.modal.textarea = element;
      return element;
    }
  }

  class MockModal {
    buttons = new Map();

    constructor(app) {
      this.app = app;
      this.contentEl = new MockElement(this);
      this.modalEl = new MockElement(this);
      this.titleEl = new MockElement(this);
    }

    open() {
      modals.push(this);
      this.onOpen();
    }

    close() {
      assert.equal(modals.pop(), this);
      this.onClose();
    }
  }

  class MockButton {
    constructor(element) {
      this.modal = element.modal;
    }

    setButtonText(label) {
      this.modal.buttons.set(label, this);
      return this;
    }

    setCta() { return this; }
    setWarning() { return this; }

    setDisabled(disabled) {
      this.disabled = disabled;
      return this;
    }

    onClick(callback) {
      this.click = () => {
        assert.equal(Boolean(this.disabled), false);
        return callback();
      };
      return this;
    }
  }

  class MockNotice {
    constructor(msg) {
      notices.push(msg);
    }
  }

  const mockObsidian = {
    Plugin: MockPlugin,
    PluginSettingTab: MockPluginSettingTab,
    Modal: MockModal,
    Notice: MockNotice,
    MarkdownView: class {},
    TFile: MockFile,
    Setting: class {},
    ButtonComponent: MockButton,
  };

  const mainJsPath = path.join(projectRoot, "main.js");
  const code = readFileSync(mainJsPath, "utf8");

  const mod = { exports: {} };
  const customRequire = (id) => {
    if (id === "obsidian") return mockObsidian;
    throw new Error(`Unexpected external dependency: ${id}`);
  };
  const fn = new Function("require", "module", "exports", "navigator", code);
  fn(customRequire, mod, mod.exports, navigator);

  const PluginClass = mod.exports.default ?? mod.exports;
  const mockApp = {
    workspace: {
      on(eventName) {
        if (eventName === "editor-menu") editorMenuRegistered = true;
        return {};
      },
      getActiveViewOfType() {
        return null;
      },
    },
    vault,
  };

  const instance = new PluginClass(mockApp, {
    id: "pixiv-novel-formatter",
    name: "Pixiv Novel Formatter",
    version: "1.0.1",
  });
  await instance.onload();

  return {
    command: (id) => registeredCommands.find((command) => command.id === id),
    registeredCommands,
    modals,
    notices,
    clipboard: () => clipboardContent,
    instance,
    ribbonRegistered,
    settingTabRegistered,
    editorMenuRegistered,
  };
}

test("bundled main.js loads cleanly in a simulated Obsidian CJS runtime and uses scene-break by default", async () => {
  const runtime = await loadPlugin();
  const { ribbonRegistered, settingTabRegistered, editorMenuRegistered, registeredCommands, instance } = runtime;
  assert.equal(ribbonRegistered, true);
  assert.equal(settingTabRegistered, true);
  assert.equal(editorMenuRegistered, true);
  assert.equal(registeredCommands.length, 5);
  assert.equal(instance.settings.hrMode, "scene-break");

  const copyCmd = runtime.command("copy-note-as-pixiv");
  await copyCmd.editorCallback({
    getValue: () => "**粗体** 与 *斜体* 与 ==着重==\n\n---\n\n下一幕",
  });
  assert.equal(
    runtime.clipboard(),
    "[b:粗体] 与 [i:斜体] 与 [[emphasismark:着重>﹅]]\n\n　　＊　　＊　　＊\n\n下一幕",
  );
});

class MockFile {
  constructor(filePath) {
    this.path = filePath;
    this.basename = path.posix.parse(filePath).name;
    const folder = path.posix.dirname(filePath);
    this.parent = { path: folder === "." ? "/" : folder };
  }
}

class MockVault {
  entries = new Map();
  adapter = { exists: async (filePath) => this.entries.has(filePath) };

  getAbstractFileByPath(filePath) {
    return this.entries.get(filePath)?.file ?? null;
  }

  bytes(filePath) {
    return this.entries.get(filePath)?.bytes;
  }

  async create(filePath, text) {
    assert.equal(this.entries.has(filePath), false, filePath);
    const file = new MockFile(filePath);
    this.entries.set(filePath, { file, bytes: Buffer.from(text) });
    return file;
  }

  async read(file) {
    return this.bytes(file.path).toString("utf8");
  }

  async modify(file, text) {
    this.entries.get(file.path).bytes = Buffer.from(text);
  }

  async process(file, transform) {
    await this.modify(file, transform(await this.read(file)));
  }
}

const clickExport = (modal) => modal.buttons.get("导出为 .pixiv.txt 文件").click();
const clickChoice = (modal, label) => modal.buttons.get(label).click();

test("the preview command isolates selection exports and protects hand-edited full exports", async () => {
  const vault = new MockVault();
  const selected = "**灯亮了。**";
  const markdown = "# 第一章\n\n" + selected + "\n\n---\n\n<!-- newpage -->\n下一页。\n";
  const source = await vault.create("小说/第一章.md", markdown);
  const fullPath = "小说/第一章.pixiv.txt";
  const runtime = await loadPlugin(vault);
  const preview = (selection = "") => {
    runtime.command("preview-pixiv-output").editorCallback({
      somethingSelected: () => selection.length > 0,
      getSelection: () => selection,
      getValue: () => markdown,
    }, { file: source });
    return runtime.modals.at(-1);
  };

  const full = preview();
  await clickExport(full);
  assert.deepEqual(vault.bytes(fullPath), Buffer.from(
    "[chapter:第一章]\n\n[b:灯亮了。]\n\n　　＊　　＊　　＊\n\n[newpage]\n下一页。",
  ));
  full.close();
  const handEdited = Buffer.from(vault.bytes(fullPath).toString("utf8") + "\n手动修改 SENTINEL\n");
  await vault.modify(vault.getAbstractFileByPath(fullPath), handEdited.toString("utf8"));

  let excerpt = preview(selected);
  assert.equal(excerpt.textarea.value, "[b:灯亮了。]");
  const excerptText = "  [b:灯亮了。] 🐈\n\n";
  excerpt.textarea.value = excerptText;
  await clickExport(excerpt);
  assert.deepEqual(vault.bytes(fullPath), handEdited, "selection export must preserve the complete draft");
  assert.deepEqual(vault.bytes("小说/第一章.selection.pixiv.txt"), Buffer.from(excerptText));

  excerpt.textarea.value = "  第二次导出\n";
  await clickExport(excerpt);
  assert.deepEqual(vault.bytes("小说/第一章.selection-2.pixiv.txt"), Buffer.from(excerpt.textarea.value));
  assert.deepEqual(vault.bytes("小说/第一章.selection.pixiv.txt"), Buffer.from(excerptText));
  await clickChoice(excerpt, "复制到剪贴板");
  assert.equal(runtime.clipboard(), "  第二次导出\n");
  assert.deepEqual(vault.bytes(fullPath), handEdited);
  assert.deepEqual(vault.bytes(source.path), Buffer.from(markdown));

  const editedFull = preview();
  editedFull.textarea.value = "  预览里的全文编辑 🐈\n\n";
  let pending = clickExport(editedFull);
  await new Promise(setImmediate);
  assert.deepEqual(vault.bytes(fullPath), handEdited, "prompting must leave the existing file intact");
  clickChoice(runtime.modals.at(-1), "取消");
  await pending;
  assert.equal(runtime.modals.at(-1), editedFull);
  assert.equal(editedFull.textarea.value, "  预览里的全文编辑 🐈\n\n");
  assert.equal(vault.bytes("小说/第一章-2.pixiv.txt"), undefined);

  pending = clickExport(editedFull);
  await new Promise(setImmediate);
  clickChoice(runtime.modals.at(-1), "另存为新文件");
  await pending;
  assert.deepEqual(vault.bytes("小说/第一章-2.pixiv.txt"), Buffer.from(editedFull.textarea.value));
  assert.deepEqual(vault.bytes(fullPath), handEdited);

  pending = clickExport(editedFull);
  await new Promise(setImmediate);
  const externalEdit = "确认期间保存的修改\n";
  await vault.modify(vault.getAbstractFileByPath(fullPath), externalEdit);
  clickChoice(runtime.modals.at(-1), "确认覆盖");
  await pending;
  assert.deepEqual(vault.bytes(fullPath), Buffer.from(externalEdit));
  assert.match(runtime.notices.at(-1), /已变更/);

  editedFull.textarea.value = "  明确确认覆盖的文字\n\n";
  pending = clickExport(editedFull);
  await new Promise(setImmediate);
  clickChoice(runtime.modals.at(-1), "确认覆盖");
  await pending;
  assert.deepEqual(vault.bytes(fullPath), Buffer.from(editedFull.textarea.value));
  assert.deepEqual(vault.bytes("小说/第一章-2.pixiv.txt"), Buffer.from("  预览里的全文编辑 🐈\n\n"));
  assert.deepEqual(vault.bytes(source.path), Buffer.from(markdown));

  excerpt = preview(selected);
  assert.equal(runtime.command("copy-selection-as-pixiv").editorCheckCallback(false, {
    somethingSelected: () => true,
    getSelection: () => selected,
  }), true);
  assert.equal(runtime.clipboard(), excerpt.textarea.value);
  assert.deepEqual(vault.bytes(fullPath), Buffer.from(editedFull.textarea.value));
  assert.deepEqual(vault.bytes(source.path), Buffer.from(markdown));
});
