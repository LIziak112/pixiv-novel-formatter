export type HrConversionMode = "newpage" | "scene-break" | "keep";
export type HighlightConversionMode = "emphasismark" | "bold" | "strip" | "keep";
export type StrikethroughConversionMode = "strip-markers" | "remove-text" | "keep";
export type BlankLineMode = "keep" | "collapse";
export type DeeperHeadingMode = "bold" | "chapter" | "plain";

export interface PixivPluginSettings {
  readonly convertBold: boolean;
  readonly convertItalic: boolean;
  readonly highlightMode: HighlightConversionMode;
  readonly convertDoubleAngleToEmphasis: boolean;
  readonly emphasisMarkChar: string;
  readonly convertHeadingsToChapter: boolean;
  readonly maxChapterHeadingLevel: number;
  readonly deeperHeadingMode: DeeperHeadingMode;
  readonly hrMode: HrConversionMode;
  readonly customSceneBreak: string;
  readonly convertRuby: boolean;
  readonly convertLinks: boolean;
  readonly convertPixivImages: boolean;
  readonly stripFrontmatter: boolean;
  readonly stripComments: boolean;
  readonly unwrapWikiLinks: boolean;
  readonly stripEmbeds: boolean;
  readonly stripBlockquoteMarkers: boolean;
  readonly strikethroughMode: StrikethroughConversionMode;
  readonly blankLineMode: BlankLineMode;
  readonly autoIndentChineseParagraphs: boolean;
}

export const DEFAULT_SETTINGS = {
  convertBold: true,
  convertItalic: true,
  highlightMode: "emphasismark",
  convertDoubleAngleToEmphasis: true,
  emphasisMarkChar: "・",
  convertHeadingsToChapter: true,
  maxChapterHeadingLevel: 2,
  deeperHeadingMode: "bold",
  hrMode: "scene-break",
  customSceneBreak: "　　＊　　＊　　＊",
  convertRuby: true,
  convertLinks: true,
  convertPixivImages: true,
  stripFrontmatter: true,
  stripComments: true,
  unwrapWikiLinks: true,
  stripEmbeds: true,
  stripBlockquoteMarkers: true,
  strikethroughMode: "strip-markers",
  blankLineMode: "keep",
  autoIndentChineseParagraphs: false,
} satisfies PixivPluginSettings;

export interface ConversionStats {
  boldCount: number;
  italicCount: number;
  emphasisCount: number;
  chapterCount: number;
  newpageCount: number;
  rubyCount: number;
  linkCount: number;
  imageCount: number;
  plainCharCount: number;
  totalCharCount: number;
}

export interface ConversionResult {
  readonly text: string;
  readonly stats: ConversionStats;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function readBool(obj: Record<string, unknown>, key: string, fallback: boolean): boolean {
  const val = obj[key];
  return typeof val === "boolean" ? val : fallback;
}

function readString(obj: Record<string, unknown>, key: string, fallback: string): string {
  const val = obj[key];
  return typeof val === "string" ? val : fallback;
}

function isHrMode(val: unknown): val is HrConversionMode {
  return val === "newpage" || val === "scene-break" || val === "keep";
}

function isHighlightMode(val: unknown): val is HighlightConversionMode {
  return val === "emphasismark" || val === "bold" || val === "strip" || val === "keep";
}

function isStrikethroughMode(val: unknown): val is StrikethroughConversionMode {
  return val === "strip-markers" || val === "remove-text" || val === "keep";
}

function isBlankLineMode(val: unknown): val is BlankLineMode {
  return val === "keep" || val === "collapse";
}

function isDeeperHeadingMode(val: unknown): val is DeeperHeadingMode {
  return val === "bold" || val === "chapter" || val === "plain";
}

export function normalizeEmphasisChar(raw: string): string {
  const trimmed = Array.from(raw.trim());
  const first = trimmed[0];
  return first !== undefined && first.length > 0 ? first : DEFAULT_SETTINGS.emphasisMarkChar;
}

export function parseSettings(raw: unknown): PixivPluginSettings {
  if (!isRecord(raw)) {
    return { ...DEFAULT_SETTINGS };
  }

  const rawLevel = raw["maxChapterHeadingLevel"];
  const maxChapterHeadingLevel =
    typeof rawLevel === "number" && Number.isInteger(rawLevel) && rawLevel >= 1 && rawLevel <= 6
      ? rawLevel
      : DEFAULT_SETTINGS.maxChapterHeadingLevel;

  return {
    convertBold: readBool(raw, "convertBold", DEFAULT_SETTINGS.convertBold),
    convertItalic: readBool(raw, "convertItalic", DEFAULT_SETTINGS.convertItalic),
    highlightMode: isHighlightMode(raw["highlightMode"])
      ? raw["highlightMode"]
      : DEFAULT_SETTINGS.highlightMode,
    convertDoubleAngleToEmphasis: readBool(
      raw,
      "convertDoubleAngleToEmphasis",
      DEFAULT_SETTINGS.convertDoubleAngleToEmphasis,
    ),
    emphasisMarkChar: normalizeEmphasisChar(
      readString(raw, "emphasisMarkChar", DEFAULT_SETTINGS.emphasisMarkChar),
    ),
    convertHeadingsToChapter: readBool(
      raw,
      "convertHeadingsToChapter",
      DEFAULT_SETTINGS.convertHeadingsToChapter,
    ),
    maxChapterHeadingLevel,
    deeperHeadingMode: isDeeperHeadingMode(raw["deeperHeadingMode"])
      ? raw["deeperHeadingMode"]
      : DEFAULT_SETTINGS.deeperHeadingMode,
    hrMode: isHrMode(raw["hrMode"]) ? raw["hrMode"] : DEFAULT_SETTINGS.hrMode,
    customSceneBreak: readString(raw, "customSceneBreak", DEFAULT_SETTINGS.customSceneBreak),
    convertRuby: readBool(raw, "convertRuby", DEFAULT_SETTINGS.convertRuby),
    convertLinks: readBool(raw, "convertLinks", DEFAULT_SETTINGS.convertLinks),
    convertPixivImages: readBool(raw, "convertPixivImages", DEFAULT_SETTINGS.convertPixivImages),
    stripFrontmatter: readBool(raw, "stripFrontmatter", DEFAULT_SETTINGS.stripFrontmatter),
    stripComments: readBool(raw, "stripComments", DEFAULT_SETTINGS.stripComments),
    unwrapWikiLinks: readBool(raw, "unwrapWikiLinks", DEFAULT_SETTINGS.unwrapWikiLinks),
    stripEmbeds: readBool(raw, "stripEmbeds", DEFAULT_SETTINGS.stripEmbeds),
    stripBlockquoteMarkers: readBool(
      raw,
      "stripBlockquoteMarkers",
      DEFAULT_SETTINGS.stripBlockquoteMarkers,
    ),
    strikethroughMode: isStrikethroughMode(raw["strikethroughMode"])
      ? raw["strikethroughMode"]
      : DEFAULT_SETTINGS.strikethroughMode,
    blankLineMode: isBlankLineMode(raw["blankLineMode"])
      ? raw["blankLineMode"]
      : DEFAULT_SETTINGS.blankLineMode,
    autoIndentChineseParagraphs: readBool(
      raw,
      "autoIndentChineseParagraphs",
      DEFAULT_SETTINGS.autoIndentChineseParagraphs,
    ),
  };
}
