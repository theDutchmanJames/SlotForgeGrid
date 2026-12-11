// The types of set t1 (the project's tools: build and check scripts, the QA scripts that drive the app in Electron, the firmware-host runner,
// the refactor helpers). The QA scripts name Electron's own types (Electron.BrowserWindow, Electron.WebContents, ...), so its declarations are
// part of the tools project.
/// <reference types="electron" />

// electron.d.ts names a few page types the tools project leaves out (it has no DOM): they are only declared here, empty, so the file checks.
// The tools never use these members of Electron (the <webview> tag, video frames, the page's message ports).
// HTMLElement, MessagePort, VideoFrame and HTMLElementEventMap are empty stand-ins, not the real page types: never use them to type a value
// (an empty interface accepts almost anything, so a value typed with one is checked against nothing).
/** A page's video frame (Electron's offscreen paint and shared textures). */
interface VideoFrame {}
/** A page element (Electron's <webview> tag extends it). */
interface HTMLElement {}
/** A page element's events (Electron's <webview> tag listens to them). */
interface HTMLElementEventMap {}
/** A page's event listener (Electron's <webview> tag takes one). */
type EventListenerOrEventListenerObject = unknown;
/** A page's message port (Node declares only the value; Electron's renderer-side postMessage transfers them). */
interface MessagePort {}

declare namespace SF {
  /** A node of the syntax tree espree.parse builds (tools/ts-diff.cts, tools/types-from-preload.cts, the refactor helpers of tools/refactor). */
  interface EspreeNode {
    type: string;
    [field: string]: any; // any: the node's own fields (ESTree, a set for each type), read by name
  }
  /** An EspreeNode of a tree built with range on (tools/types-from-preload.cts, tools/refactor). */
  interface EspreeRangeNode extends EspreeNode {
    range: [number, number];
  }
  /** An EspreeNode of a tree built with range and loc on (the refactor helpers of tools/refactor). */
  interface EspreeLocNode extends EspreeRangeNode {
    loc: { start: { line: number; column: number }; end: { line: number; column: number } };
  }
  /** A local name of a function's scope, as eslint-scope's analysis gives it (tools/refactor/extract-fn.cts, closure-deps.cts). */
  interface ScopeVariable {
    name: string;
    references: ScopeReference[];
    defs: ScopeDefinition[];
  }
  /** One place a ScopeVariable is read or written (eslint-scope). */
  interface ScopeReference {
    identifier: EspreeRangeNode;
    /** set on the write of a declaration's initialiser */
    init?: boolean;
    isWrite(): boolean;
  }
  /** Where a ScopeVariable is declared (eslint-scope): type is 'Variable', 'FunctionName', 'Parameter', ... */
  interface ScopeDefinition {
    type: string;
    name: EspreeRangeNode;
    node: EspreeRangeNode;
    parent?: EspreeRangeNode | null;
  }
  /** A field of a kind of record in schema.ts, as tools/types-from-schema.cts reads it (only these parts: the editors read more). */
  interface SchemaFieldDef {
    key: string;
    /** 'text', 'number', 'select', ...; text when missing */
    type?: string;
    label?: string;
    /** a select's options: a value, or [value, label] */
    options?: unknown[];
    /** the group of the form it is in (one of its kind's groups) */
    group?: string;
    /** the line under it in the form */
    hint?: string;
    /** the kind of record a reference points to */
    ref?: string;
    /** its value in a new record */
    default?: unknown;
    /** asked only when one of these matches the form: [{ key: [values] }] */
    showIf?: Record<string, unknown[]>[];
    /** a reference's empty choice ('No weather', ...) */
    blank?: string;
    /** a number's lowest and highest value */
    min?: number;
    max?: number;
  }
  /** A SchemaFieldDef of a pick-list as the tests read it: its options are [value, label, the line under a card] (only the scale's are numbers). */
  interface SchemaPickFieldDef extends SchemaFieldDef {
    options?: string[][];
  }
  /** A kind of record in schema.ts (tracks, slotcars, ...), as tools/types-from-schema.cts and the tests read it. */
  interface SchemaKindDef {
    label?: string;
    fields?: SchemaFieldDef[];
    /** the fields that make a record's title */
    title?: string[];
    /** the collapsible groups of its form, in order */
    groups?: SchemaGroupDef[];
    /** the sections of its form's rail (a form drawn as a sheet) */
    rail?: SchemaRailDef[];
  }
  /** A collapsible group of a form in schema.ts (SchemaKindDef.groups). */
  interface SchemaGroupDef {
    id: string;
    title: string;
    /** the line under its title */
    note: string;
    /** open when the form opens */
    open?: boolean;
  }
  /** A section of a form's rail in schema.ts (SchemaKindDef.rail): the groups it holds. */
  interface SchemaRailDef {
    id: string;
    title: string;
    /** the question under its title */
    ask: string;
    groups: string[];
    /** the name of its icon (renderer/icons.ts) */
    icon?: string;
    open?: boolean;
    /** it shows a live note */
    live?: boolean;
    optional?: boolean;
    /** settings on a row */
    cols?: number;
  }
  /** One entry of the settings search (renderer/settingsindex.js), made by tools/settings-index/generate.cts from the harvest of the App Settings pages. */
  interface SettingsIndexEntry {
    /** the words on the page */
    t: string;
    /** 'page', 's' (a section or a setting) or 'a' (a button) */
    k: string;
    /** the App Settings page */
    s: string;
    /** the Timing Hardware page it is on */
    hw?: string;
    /** the Connections tab it is on */
    ct?: string;
  }
  /** The report tools/qa/sqlite-volume.cts fills in as it runs and writes to result.json. */
  interface SqliteVolumeReport {
    platform: string;
    arch: string;
    node: string;
    sqlite: string | undefined;
    large: boolean;
    laps: number;
    assetPairs: number;
    dir: string;
    measuredSources: Record<string, string>;
    timings: { name: string; ms: number }[];
    reads: { name: string; ms: number; bytes: number }[];
    peakRss: number;
    maxMainTimerGapMs: number;
    /** the fields below are set as the run gets to them */
    assetBytes?: number;
    databaseBytes?: number;
    sourceUnchanged?: boolean;
    status?: string;
    error?: string;
  }
  /** How one test file of tests/suite.cts ran in its own process (run() in tools/run-tests.cts). */
  interface TestRun {
    file: string;
    /** 'plain' or 'node-test' */
    mode: string;
    /** the exit code: null when the process was killed, -1 when it did not start */
    code: number | null;
    /** what it printed (stdout and stderr, the last 2-4 MB) */
    out: string;
    ms: number;
  }
  /** A group of statements that can move out (plan() in tools/refactor/extract-fn.cts, with the spec's comment); every field is there once error is empty. */
  interface ExtractFnPlan {
    name: string;
    part: EspreeLocNode[];
    range: [number, number];
    /** the locals it is handed */
    uses: string[];
    /** the names it declares that are used after it */
    gives: string[];
    async: boolean;
    error: string;
    comment: string;
  }
}
