import assert from "node:assert/strict";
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

test("bundled main.js loads cleanly in a simulated Obsidian CJS runtime and uses scene-break by default", async () => {
  const registeredCommands = [];
  let ribbonRegistered = false;
  let settingTabRegistered = false;
  let editorMenuRegistered = false;
  let clipboardContent = "";

  globalThis.navigator = {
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

  class MockModal {
    constructor(app) {
      this.app = app;
    }
  }

  class MockNotice {
    constructor(msg) {
      this.msg = msg;
    }
  }

  const mockObsidian = {
    Plugin: MockPlugin,
    PluginSettingTab: MockPluginSettingTab,
    Modal: MockModal,
    Notice: MockNotice,
    MarkdownView: class {},
    TFile: class {},
    Setting: class {},
    ButtonComponent: class {},
  };

  const mainJsPath = path.join(projectRoot, "main.js");
  const fs = require("node:fs");
  const code = fs.readFileSync(mainJsPath, "utf8");

  const mod = { exports: {} };
  const customRequire = (id) => {
    if (id === "obsidian") return mockObsidian;
    throw new Error(`Unexpected external dependency: ${id}`);
  };
  const fn = new Function("require", "module", "exports", code);
  fn(customRequire, mod, mod.exports);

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
    vault: {},
  };

  const instance = new PluginClass(mockApp, {
    id: "pixiv-novel-formatter",
    name: "Pixiv Novel Formatter",
    version: "1.0.1",
  });
  await instance.onload();

  assert.equal(ribbonRegistered, true);
  assert.equal(settingTabRegistered, true);
  assert.equal(editorMenuRegistered, true);
  assert.equal(registeredCommands.length, 5);
  assert.equal(instance.settings.hrMode, "scene-break");

  const copyCmd = registeredCommands.find((c) => c.id === "copy-note-as-pixiv");
  await copyCmd.editorCallback({
    getValue: () => "**粗体** 与 *斜体* 与 ==着重==\n\n---\n\n下一幕",
  });
  assert.equal(
    clipboardContent,
    "[b:粗体] 与 [i:斜体] 与 [[emphasismark:着重>﹅]]\n\n　　＊　　＊　　＊\n\n下一幕",
  );
});
