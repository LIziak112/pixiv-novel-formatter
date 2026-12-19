import {
  ConversionResult,
  ConversionStats,
  DEFAULT_SETTINGS,
  normalizeEmphasisChar,
  PixivPluginSettings,
} from "./types";

interface PlaceholderVault {
  readonly tokens: string[];
  stash(rendered: string): string;
  restore(input: string): string;
}

function createPlaceholderVault(tag = "INLINE"): PlaceholderVault {
  const tokens: string[] = [];
  const markerPrefix = `\uE000${tag}_`;
  const markerPattern = new RegExp(`\uE000${tag}_(\\d+)\uE001`, "g");

  return {
    tokens,
    stash(rendered: string): string {
      const id = tokens.length;
      tokens.push(rendered);
      return `${markerPrefix}${id}\uE001`;
    },
    restore(input: string): string {
      let current = input;
      for (let pass = 0; pass < 5; pass++) {
        if (!current.includes(markerPrefix)) {
          break;
        }
        current = current.replace(markerPattern, (_match, rawIdx: string) => {
          const idx = Number.parseInt(rawIdx, 10);
          return tokens[idx] ?? "";
        });
      }
      return current;
    },
  };
}

function createEmptyStats(): ConversionStats {
  return {
    boldCount: 0,
    italicCount: 0,
    emphasisCount: 0,
    chapterCount: 0,
    newpageCount: 0,
    rubyCount: 0,
    linkCount: 0,
    imageCount: 0,
    plainCharCount: 0,
    totalCharCount: 0,
  };
}

function stripYamlFrontmatter(text: string): string {
  if (!text.startsWith("---\n") && !text.startsWith("---\r\n")) {
    return text;
  }
  const match = text.match(/^---\r?\n[\s\S]*?\r?\n---(?:\r?\n|$)/);
  if (!match) {
    return text;
  }
  return text.slice(match[0].length);
}

/**
 * Strips inline formatting markers inside headings because Pixiv `[chapter:...]`
 * already renders large bold headings and does not support nested `[b:...]` tags.
 */
function cleanHeadingTitle(
  rawTitle: string,
  options: PixivPluginSettings,
  stats: ConversionStats,
): string {
  let title = rawTitle.trim().replace(/\s+#+\s*$/, "");
  if (options.unwrapWikiLinks) {
    title = unwrapObsidianWikiLinks(title, options.stripEmbeds);
  }
  title = title
    .replace(/\*\*\*(.+?)\*\*\*/g, "$1")
    .replace(/___(.+?)___/g, "$1")
    .replace(/\*\*(.+?)\*\*/g, "$1")
    .replace(/__(.+?)__/g, "$1")
    .replace(/\*(.+?)\*/g, "$1")
    .replace(/==(.+?)==/g, "$1")
    .replace(/~~(.+?)~~/g, "$1")
    .replace(/`([^`]+)`/g, "$1");

  if (options.convertRuby) {
    title = replaceRubyAnnotations(title, stats);
  }
  return title.trim();
}

function unwrapObsidianWikiLinks(input: string, stripEmbeds: boolean): string {
  let out = input;
  out = out.replace(/!\[\[(?!rb:|jumpuri:|emphasismark:)([^\]]+)\]\]/g, (_m, inner: string) => {
    if (stripEmbeds) {
      return "";
    }
    const pipeIdx = inner.indexOf("|");
    return pipeIdx !== -1 ? inner.slice(pipeIdx + 1) : inner;
  });

  out = out.replace(/\[\[(?!rb:|jumpuri:|emphasismark:)([^\]]+)\]\]/g, (_m, inner: string) => {
    const pipeIdx = inner.indexOf("|");
    if (pipeIdx !== -1) {
      return inner.slice(pipeIdx + 1);
    }
    const hashIdx = inner.indexOf("#");
    if (hashIdx > 0) {
      return inner.slice(0, hashIdx);
    }
    if (hashIdx === 0) {
      return inner.slice(1);
    }
    return inner;
  });

  return out;
}

function replaceRubyAnnotations(input: string, stats: ConversionStats): string {
  let out = input;

  out = out.replace(
    /<ruby>\s*([^<]+?)\s*(?:<rp>[^<]*<\/rp>\s*)?<rt>\s*([^<]+?)\s*<\/rt>\s*(?:<rp>[^<]*<\/rp>\s*)?<\/ruby>/gi,
    (_m, base: string, ruby: string) => {
      stats.rubyCount += 1;
      return `[[rb:${base.trim()} > ${ruby.trim()}]]`;
    },
  );

  out = out.replace(/[｜|]([^｜|《》\r\n]+?)《([^《》\r\n]+?)》/g, (_m, base: string, ruby: string) => {
    stats.rubyCount += 1;
    return `[[rb:${base} > ${ruby}]]`;
  });

  return out;
}

/**
 * Protects existing valid Pixiv tags so running the converter multiple times is 100% idempotent,
 * and nested tags like `[b:[i:text]]` or `[[jumpuri:title > https://example.com/a_b]]` are never mangled.
 */
function protectExistingPixivTags(
  input: string,
  vault: PlaceholderVault,
  options: PixivPluginSettings,
  stats: ConversionStats,
): string {
  let out = input;

  out = out.replace(
    /\[\[(rb|jumpuri|emphasismark):([^\]]+?)\]\]/g,
    (fullMatch) => vault.stash(fullMatch),
  );

  out = out.replace(
    /\[(newpage|chapter:[^\]]+|pixivimage:[^\]]+|uploadedimage:[^\]]+|jump:\d+)\]/g,
    (fullMatch) => vault.stash(fullMatch),
  );

  for (let depth = 0; depth < 3; depth++) {
    const prev = out;
    out = out.replace(/\[([bi]):([^\[\]]+)\]/g, (_m, tag: string, inner: string) => {
      const convertedInner = convertInlineFormatting(inner, options, stats, vault);
      return vault.stash(`[${tag}:${convertedInner}]`);
    });
    if (out === prev) {
      break;
    }
  }

  return out;
}

function protectMarkdownImagesAndLinks(
  input: string,
  vault: PlaceholderVault,
  options: PixivPluginSettings,
  stats: ConversionStats,
): string {
  let out = input;

  out = out.replace(/!\[([^\]]*)\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g, (fullMatch, alt: string, target: string) => {
    if (!options.convertPixivImages) {
      return vault.stash(fullMatch);
    }

    const directIdMatch =
      target.match(/^pixiv:(\d+(?:-\d+)?)$/) ??
      (alt.toLowerCase().startsWith("pixiv") ? target.match(/^(\d+(?:-\d+)?)$/) : null) ??
      target.match(/^(\d{5,}(?:-\d+)?)$/);
    if (directIdMatch?.[1]) {
      stats.imageCount += 1;
      return vault.stash(`[pixivimage:${directIdMatch[1]}]`);
    }

    const urlMatch = target.match(/pixiv\.net\/(?:en\/)?artworks\/(\d+)(?:[#-](\d+))?/i);
    if (urlMatch?.[1]) {
      const pageSuffix = urlMatch[2] ? `-${urlMatch[2]}` : "";
      stats.imageCount += 1;
      return vault.stash(`[pixivimage:${urlMatch[1]}${pageSuffix}]`);
    }

    const uploadedMatch = target.match(/^uploaded(?:image)?:(\d+)$/i);
    if (uploadedMatch?.[1]) {
      stats.imageCount += 1;
      return vault.stash(`[uploadedimage:${uploadedMatch[1]}]`);
    }

    return vault.stash(fullMatch);
  });

  out = out.replace(/\[([^\]]+)\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g, (fullMatch, rawLabel: string, target: string) => {
    if (!options.convertLinks) {
      return vault.stash(fullMatch);
    }

    const jumpMatch = target.match(/^(?:#page-|jump:|#p)(\d+)$/i);
    if (jumpMatch?.[1]) {
      stats.linkCount += 1;
      return vault.stash(`[jump:${jumpMatch[1]}]`);
    }

    if (/^https?:\/\//i.test(target)) {
      const cleanLabel = rawLabel
        .replace(/\*\*(.+?)\*\*/g, "$1")
        .replace(/\*(.+?)\*/g, "$1")
        .trim();
      stats.linkCount += 1;
      return vault.stash(`[[jumpuri:${cleanLabel} > ${target}]]`);
    }

    return vault.stash(rawLabel);
  });

  return out;
}

function convertInlineFormatting(
  input: string,
  options: PixivPluginSettings,
  stats: ConversionStats,
  vault: PlaceholderVault,
): string {
  let out = input;
  const markChar = normalizeEmphasisChar(options.emphasisMarkChar);

  out = out.replace(/\\([\\`*_{}\[\]()#+\-.!~=|<>])/g, (_m, ch: string) => vault.stash(ch));
  out = out.replace(/`([^`\r\n]+)`/g, (_m, code: string) => vault.stash(code));
  out = protectExistingPixivTags(out, vault, options, stats);

  if (options.convertRuby) {
    out = replaceRubyAnnotations(out, stats);
    out = protectExistingPixivTags(out, vault, options, stats);
  }

  if (options.convertDoubleAngleToEmphasis) {
    out = out.replace(/《《([^\r\n《》]+?)》》/g, (_m, inner: string) => {
      stats.emphasisCount += 1;
      return vault.stash(`[[emphasismark:${inner.trim()}>${markChar}]]`);
    });
  }

  out = protectMarkdownImagesAndLinks(out, vault, options, stats);

  if (options.unwrapWikiLinks) {
    out = unwrapObsidianWikiLinks(out, options.stripEmbeds);
  }

  const applyHighlight = (_m: string, inner: string): string => {
    switch (options.highlightMode) {
      case "emphasismark":
        stats.emphasisCount += 1;
        return vault.stash(`[[emphasismark:${inner}>${markChar}]]`);
      case "bold":
        stats.boldCount += 1;
        return vault.stash(`[b:${inner}]`);
      case "strip":
        return inner;
      case "keep":
        return vault.stash(_m);
      default: {
        const _exhaustive: never = options.highlightMode;
        return _exhaustive;
      }
    }
  };
  out = out.replace(/==([^\r\n=]+?)==/g, applyHighlight);
  out = out.replace(/<mark>([\s\S]+?)<\/mark>/gi, applyHighlight);

  if (options.convertBold) {
    out = out.replace(/<(?:b|strong)>([\s\S]+?)<\/(?:b|strong)>/gi, (_m, inner: string) => {
      const parsedInner = convertEmphasisMarkers(inner, options, stats, vault);
      stats.boldCount += 1;
      return vault.stash(`[b:${parsedInner}]`);
    });
  }
  if (options.convertItalic) {
    out = out.replace(/<(?:i|em)>([\s\S]+?)<\/(?:i|em)>/gi, (_m, inner: string) => {
      const parsedInner = convertEmphasisMarkers(inner, options, stats, vault);
      stats.italicCount += 1;
      return vault.stash(`[i:${parsedInner}]`);
    });
  }

  out = out.replace(/~~([^\r\n~]+?)~~/g, (fullMatch, inner: string) => {
    switch (options.strikethroughMode) {
      case "strip-markers":
        return inner;
      case "remove-text":
        return "";
      case "keep":
        return vault.stash(fullMatch);
      default: {
        const _exhaustive: never = options.strikethroughMode;
        return _exhaustive;
      }
    }
  });

  out = convertEmphasisMarkers(out, options, stats, vault);

  return out;
}

function wrapBoldItalic(
  inner: string,
  options: PixivPluginSettings,
  stats: ConversionStats,
  vault: PlaceholderVault,
): string {
  const convertedInner = convertEmphasisMarkers(inner, options, stats, vault);
  if (options.convertBold && options.convertItalic) {
    stats.boldCount += 1;
    stats.italicCount += 1;
    return vault.stash(`[b:[i:${convertedInner}]]`);
  }
  if (options.convertBold) {
    stats.boldCount += 1;
    return vault.stash(`[b:${convertedInner}]`);
  }
  if (options.convertItalic) {
    stats.italicCount += 1;
    return vault.stash(`[i:${convertedInner}]`);
  }
  return inner;
}

function convertEmphasisMarkers(
  input: string,
  options: PixivPluginSettings,
  stats: ConversionStats,
  vault: PlaceholderVault,
): string {
  let out = input;

  if (options.convertBold || options.convertItalic) {
    out = out.replace(/\*\*\*(?=\S)([\s\S]*?\S)\*\*\*/g, (_m, inner: string) =>
      wrapBoldItalic(inner, options, stats, vault),
    );
    out = out.replace(
      /(?<![A-Za-z0-9_])___(?=\S)([\s\S]*?\S)___(?![A-Za-z0-9_])/g,
      (_m, inner: string) => wrapBoldItalic(inner, options, stats, vault),
    );
    out = out.replace(/\*\*_(?=\S)([\s\S]*?\S)_\*\*/g, (_m, inner: string) =>
      wrapBoldItalic(inner, options, stats, vault),
    );
    out = out.replace(
      /(?<![A-Za-z0-9_])__\*(?=\S)([\s\S]*?\S)\*__(?![A-Za-z0-9_])/g,
      (_m, inner: string) => wrapBoldItalic(inner, options, stats, vault),
    );
  }

  if (options.convertBold) {
    out = out.replace(/\*\*(?!\s)([^\r\n]*?\S)\*\*/g, (_m, inner: string) => {
      const convertedInner = convertItalicOnly(inner, options, stats, vault);
      stats.boldCount += 1;
      return vault.stash(`[b:${convertedInner}]`);
    });
    out = out.replace(
      /(?<![A-Za-z0-9_])__(?!\s)([^\r\n]*?\S)__(?![A-Za-z0-9_])/g,
      (_m, inner: string) => {
        const convertedInner = convertItalicOnly(inner, options, stats, vault);
        stats.boldCount += 1;
        return vault.stash(`[b:${convertedInner}]`);
      },
    );
  }

  out = convertItalicOnly(out, options, stats, vault);

  return out;
}

function convertItalicOnly(
  input: string,
  options: PixivPluginSettings,
  stats: ConversionStats,
  vault: PlaceholderVault,
): string {
  if (!options.convertItalic) {
    return input;
  }
  let out = input;

  out = out.replace(/(?<!\*)\*(?!\*|\s)([^\r\n*]*?\S)\*(?!\*)/g, (_m, inner: string) => {
    stats.italicCount += 1;
    return vault.stash(`[i:${inner}]`);
  });

  out = out.replace(
    /(?<![A-Za-z0-9_])_(?!_|\s)([^\r\n_]*?\S)_(?![A-Za-z0-9_])/g,
    (_m, inner: string) => {
      stats.italicCount += 1;
      return vault.stash(`[i:${inner}]`);
    },
  );

  return out;
}

function shouldAutoIndentLine(line: string): boolean {
  const trimmed = line.trim();
  if (trimmed.length === 0) {
    return false;
  }
  if (line.startsWith("　") || line.startsWith("  ") || line.startsWith("\t")) {
    return false;
  }
  if (
    /^\[(chapter:[^\]]+|newpage|pixivimage:[^\]]+|uploadedimage:[^\]]+)\]$/i.test(trimmed) ||
    /^[＊*─—\-=~～・\s]+$/.test(trimmed)
  ) {
    return false;
  }
  return true;
}

export function computePlainCharacterCount(pixivText: string): number {
  let plain = pixivText;
  plain = plain.replace(/\[newpage\]/g, "");
  plain = plain.replace(/\[(?:pixivimage|uploadedimage|jump):[^\]]+\]/g, "");
  plain = plain.replace(/\[chapter:([^\]]+)\]/g, "$1");
  plain = plain.replace(/\[\[rb:([^>\]]+?)\s*>\s*[^\]]+?\]\]/g, "$1");
  plain = plain.replace(/\[\[emphasismark:([^>\]]+?)\s*>\s*[^\]]+?\]\]/g, "$1");
  plain = plain.replace(/\[\[jumpuri:([^>\]]+?)\s*>\s*[^\]]+?\]\]/g, "$1");
  for (let depth = 0; depth < 4; depth++) {
    const prev = plain;
    plain = plain.replace(/\[[bi]:([^\[\]]*)\]/g, "$1");
    if (plain === prev) {
      break;
    }
  }
  return Array.from(plain.replace(/\r?\n/g, "")).length;
}

export function convertMarkdownToPixiv(
  markdown: string,
  partialOptions: Partial<PixivPluginSettings> = {},
): ConversionResult {
  const options: PixivPluginSettings = {
    ...DEFAULT_SETTINGS,
    ...partialOptions,
  };
  const stats = createEmptyStats();
  const vault = createPlaceholderVault("INLINE");
  const codeBlockVault = createPlaceholderVault("CODEBLOCK");

  let working = markdown.replace(/\r\n/g, "\n");

  if (options.stripFrontmatter) {
    working = stripYamlFrontmatter(working);
  }

  working = working.replace(/^```[^\n]*\n([\s\S]*?)^```[ \t]*$/gm, (_m, codeBody: string) =>
    codeBlockVault.stash(codeBody.replace(/\n$/, "")),
  );

  working = working.replace(/<!--\s*newpage\s*-->/gi, () => {
    stats.newpageCount += 1;
    return vault.stash("[newpage]");
  });
  working = working.replace(/%%\s*newpage\s*%%/gi, () => {
    stats.newpageCount += 1;
    return vault.stash("[newpage]");
  });

  if (options.stripComments) {
    working = working.replace(/^[ \t]*%%[\s\S]*?%%[ \t]*\n?/gm, "");
    working = working.replace(/%%[\s\S]*?%%/g, "");
    working = working.replace(/^[ \t]*<!--[\s\S]*?-->[ \t]*\n?/gm, "");
    working = working.replace(/<!--[\s\S]*?-->/g, "");
  }

  const rawLines = working.split("\n");
  const processedLines: string[] = [];

  for (const rawLine of rawLines) {
    if (/^\uE000CODEBLOCK_\d+\uE001$/.test(rawLine.trim())) {
      processedLines.push(codeBlockVault.restore(rawLine));
      continue;
    }

    let line = rawLine;

    if (options.stripBlockquoteMarkers && /^\s*>+\s?/.test(line)) {
      line = line.replace(/^\s*>+\s?/, "");
    }

    if (/^[ \t]*(?:-\s*-\s*-[-\s]*|\*\s*\*\s*\*[\*\s]*|_\s*_\s*_[_\s]*)$/.test(line)) {
      switch (options.hrMode) {
        case "newpage":
          stats.newpageCount += 1;
          processedLines.push("[newpage]");
          continue;
        case "scene-break":
          processedLines.push(options.customSceneBreak);
          continue;
        case "keep":
          processedLines.push(line);
          continue;
        default: {
          const _exhaustive: never = options.hrMode;
          processedLines.push(_exhaustive);
          continue;
        }
      }
    }

    const headingMatch = line.match(/^[ \t]*(#{1,6})[ \t]+(.+?)[ \t]*$/);
    if (headingMatch && headingMatch[1] && headingMatch[2]) {
      const level = headingMatch[1].length;
      const rawTitle = headingMatch[2];

      if (options.convertHeadingsToChapter && level <= options.maxChapterHeadingLevel) {
        const cleanTitle = cleanHeadingTitle(rawTitle, options, stats);
        stats.chapterCount += 1;
        processedLines.push(`[chapter:${cleanTitle}]`);
        continue;
      }

      if (options.convertHeadingsToChapter && level > options.maxChapterHeadingLevel) {
        const cleanTitle = cleanHeadingTitle(rawTitle, options, stats);
        switch (options.deeperHeadingMode) {
          case "chapter":
            stats.chapterCount += 1;
            processedLines.push(`[chapter:${cleanTitle}]`);
            break;
          case "bold":
            stats.boldCount += 1;
            processedLines.push(`[b:${cleanTitle}]`);
            break;
          case "plain":
            processedLines.push(cleanTitle);
            break;
          default: {
            const _exhaustive: never = options.deeperHeadingMode;
            processedLines.push(_exhaustive);
          }
        }
        continue;
      }
    }

    const hadPreStashedTag = line.includes("\uE000INLINE_");
    const inlineConverted = vault.restore(convertInlineFormatting(line, options, stats, vault));

    if (!hadPreStashedTag && inlineConverted.trim() === "[newpage]") {
      stats.newpageCount += 1;
    } else if (!hadPreStashedTag && /^\[chapter:[^\]]+\]$/.test(inlineConverted.trim())) {
      stats.chapterCount += 1;
    }

    const restoredLine = codeBlockVault.restore(inlineConverted);
    if (options.autoIndentChineseParagraphs && shouldAutoIndentLine(restoredLine)) {
      processedLines.push(`　　${restoredLine}`);
    } else {
      processedLines.push(restoredLine);
    }
  }

  let output = processedLines.join("\n");

  if (options.blankLineMode === "collapse") {
    output = output.replace(/\n{2,}/g, "\n");
  } else {
    output = output.replace(/\n{3,}/g, "\n\n");
  }

  output = output.trim();

  stats.totalCharCount = Array.from(output).length;
  stats.plainCharCount = computePlainCharacterCount(output);

  return {
    text: output,
    stats,
  };
}
