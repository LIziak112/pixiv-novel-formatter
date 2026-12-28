declare module "obsidian" {
  export class App {
    workspace: Workspace;
    vault: Vault;
  }

  export class Vault {
    adapter: DataAdapter;
    create(path: string, data: string): Promise<TFile>;
    modify(file: TFile, data: string): Promise<void>;
    read(file: TFile): Promise<string>;
    process(file: TFile, fn: (data: string) => string): Promise<string>;
    getAbstractFileByPath(path: string): TAbstractFile | null;
  }

  export interface DataAdapter {
    exists(normalizedPath: string): Promise<boolean>;
  }

  export abstract class TAbstractFile {
    path: string;
    name: string;
    parent: TFolder | null;
  }

  export class TFolder extends TAbstractFile {
    children: TAbstractFile[];
  }

  export class TFile extends TAbstractFile {
    basename: string;
    extension: string;
  }

  export class Workspace {
    getActiveViewOfType<T>(type: new (...args: never[]) => T): T | null;
    getActiveFile(): TFile | null;
    on(
      name: "editor-menu",
      callback: (menu: Menu, editor: Editor, info: MarkdownView | MarkdownFileInfo) => unknown,
      ctx?: unknown,
    ): EventRef;
  }

  export interface EventRef {}

  export interface MarkdownFileInfo {
    file: TFile | null;
    editor?: Editor;
  }

  export class MarkdownView implements MarkdownFileInfo {
    editor: Editor;
    file: TFile | null;
    getViewData(): string;
  }

  export interface Editor {
    getSelection(): string;
    replaceSelection(replacement: string): void;
    getValue(): string;
    setValue(content: string): void;
    somethingSelected(): boolean;
  }

  export class Menu {
    addItem(cb: (item: MenuItem) => unknown): this;
    addSeparator(): this;
  }

  export class MenuItem {
    setTitle(title: string): this;
    setIcon(icon: string): this;
    onClick(callback: (evt: MouseEvent | KeyboardEvent) => unknown): this;
  }

  export interface Command {
    id: string;
    name: string;
    icon?: string;
    callback?: () => unknown;
    editorCallback?: (editor: Editor, ctx: MarkdownView | MarkdownFileInfo) => unknown;
    editorCheckCallback?: (
      checking: boolean,
      editor: Editor,
      ctx: MarkdownView | MarkdownFileInfo,
    ) => boolean | void;
  }

  export class Plugin {
    app: App;
    manifest: {
      id: string;
      name: string;
      version: string;
    };
    onload(): Promise<void> | void;
    loadData(): Promise<unknown>;
    saveData(data: unknown): Promise<void>;
    addCommand(command: Command): Command;
    addRibbonIcon(icon: string, title: string, callback: (evt: MouseEvent) => unknown): HTMLElement;
    addSettingTab(settingTab: PluginSettingTab): void;
    registerEvent(eventRef: EventRef): void;
  }

  export class Notice {
    constructor(message: string | DocumentFragment, duration?: number);
  }

  export interface DomElementInfo {
    cls?: string | string[];
    text?: string;
    attr?: Record<string, string | number | boolean | null>;
  }

  export class Modal {
    app: App;
    modalEl: HTMLElement;
    titleEl: HTMLElement;
    contentEl: HTMLElement;
    constructor(app: App);
    open(): void;
    close(): void;
    onOpen(): void;
    onClose(): void;
  }

  export abstract class PluginSettingTab {
    app: App;
    containerEl: HTMLElement;
    constructor(app: App, plugin: Plugin);
    abstract display(): void;
    hide(): void;
  }

  export class Setting {
    settingEl: HTMLElement;
    constructor(containerEl: HTMLElement);
    setName(name: string): this;
    setDesc(desc: string | DocumentFragment): this;
    setHeading(): this;
    addToggle(cb: (component: ToggleComponent) => unknown): this;
    addText(cb: (component: TextComponent) => unknown): this;
    addDropdown(cb: (component: DropdownComponent) => unknown): this;
    addSlider(cb: (component: SliderComponent) => unknown): this;
    addButton(cb: (component: ButtonComponent) => unknown): this;
  }

  export class ToggleComponent {
    setValue(value: boolean): this;
    onChange(callback: (value: boolean) => unknown): this;
  }

  export class TextComponent {
    inputEl: HTMLInputElement;
    setPlaceholder(placeholder: string): this;
    setValue(value: string): this;
    onChange(callback: (value: string) => unknown): this;
  }

  export class DropdownComponent {
    addOption(value: string, display: string): this;
    setValue(value: string): this;
    onChange(callback: (value: string) => unknown): this;
  }

  export class SliderComponent {
    setLimits(min: number, max: number, step: number | "any"): this;
    setValue(value: number): this;
    setDynamicTooltip(): this;
    onChange(callback: (value: number) => unknown): this;
  }

  export class ButtonComponent {
    constructor(containerEl: HTMLElement);
    setButtonText(name: string): this;
    setDisabled(disabled: boolean): this;
    setCta(): this;
    setWarning(): this;
    onClick(callback: (evt: MouseEvent) => unknown): this;
  }
}

interface HTMLElement {
  empty(): void;
  setText(val: string | DocumentFragment): void;
  appendText(val: string): void;
  addClass(...classes: string[]): void;
  createEl<K extends keyof HTMLElementTagNameMap>(
    tag: K,
    o?: import("obsidian").DomElementInfo | string,
  ): HTMLElementTagNameMap[K];
  createDiv(o?: import("obsidian").DomElementInfo | string): HTMLDivElement;
  createSpan(o?: import("obsidian").DomElementInfo | string): HTMLSpanElement;
}
