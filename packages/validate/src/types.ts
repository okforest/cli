import type { Concept, OtherMarkdown, ReservedMarkdown, TreeOutline } from "@okforest/okf"
import type { RuleSettings } from "./rule-settings.js"

/** `error` fails validation; `warning` and `info` are reported but never fail. */
export type Severity = "error" | "warning" | "info"

/** One problem, at a file and (when known) a 1-based line and column. */
export interface Finding {
  ruleId: string
  severity: Severity
  message: string
  /** Bundle-relative path. */
  file: string
  line?: number
  column?: number
  /** The tree had it before the change being checked (`markExisting`). */
  existing?: true
}

/** What a rule passes to {@link CheckContext.report}. */
export interface Report {
  message: string
  file: string
  line?: number
  column?: number
}

/** A rule's options as the tree's settings give them, by name. */
export type RuleOptions = Readonly<Record<string, readonly string[]>>

/** A rule the tree's settings (`rules` in `.okforest/settings.yaml`) change. */
export interface AdjustedRule {
  ruleId: string
  /** Its severity without the tree's settings: the caller's, or its own. */
  defaultSeverity: Severity
  /** The severity it ran with, or `off`. */
  severity: Severity | "off"
  /** The options the settings give it, when they give any. */
  options?: RuleOptions
}

/** What a rule's checks are given: the tree's outline (its paths and
 * settings), and the run's means of reporting and sharing. */
export interface CheckContext {
  /** The tree's paths and settings. Rules are given each file, so they
   * never read one themselves. */
  outline: Omit<TreeOutline, "read">
  /** The rule's own options from the tree's settings ({@link Rule.options}),
   * well formed; empty when it has none. */
  options: RuleOptions
  /** The tree's `rules` setting as read, with what's wrong with it. */
  ruleSettings: RuleSettings
  /** The instant staleness and dates are judged against. */
  now: Date
  report(report: Report): void
  /**
   * Create a resource once per validation run and share it between rules
   * (a diagram engine, parsed standards). `dispose` runs when the run ends.
   */
  once<T>(key: string, create: () => Promise<T>, dispose?: (value: T) => unknown): Promise<T>
  /** Where diagram engines come from: {@link ValidateOptions.diagrams}, or the defaults. */
  diagrams: Required<DiagramLoaders>
}

/**
 * A validation rule. IDs are stable and namespaced: `okf/*` for the OKF
 * specification, `okforest/*` for OKForest conventions; organization
 * standards will plug in as another namespace.
 *
 * A rule checks each markdown file on its own ({@link checkFile}) and the
 * tree's paths and settings ({@link checkTree}), never the whole parsed
 * tree, so it also runs on a tree read one file at a time
 * ({@link treeChecker}).
 */
export interface Rule {
  id: string
  /** Default severity; the tree's settings and callers may override it. */
  severity: Severity
  /** The options a tree's settings may give it, by name, and what each
   * holds: a list of globs. */
  options?: Readonly<Record<string, "globs">>
  /** One sentence: what the rule checks. */
  description: string
  /** Checks one of the tree's markdown files: a concept, `index.md`, or
   * `log.md`. Runs once for each, in any order. */
  checkFile?(
    file: Concept | ReservedMarkdown | OtherMarkdown,
    context: CheckContext,
  ): void | Promise<void>
  /** Checks what belongs to the tree as a whole, from its outline: its
   * paths and settings. Runs once, after every file. */
  checkTree?(context: CheckContext): void | Promise<void>
}

export interface ValidateOptions {
  /** Rules to run; defaults to {@link defaultRules}. */
  rules?: readonly Rule[]
  /** Per-rule severity overrides, or `off` to skip a rule. They come before
   * the tree's own (`rules` in its settings), and have none of its limits. */
  severity?: Readonly<Record<string, Severity | "off">>
  /** Defaults to the current time. */
  now?: Date
  /** Where diagram engines come from; defaults import the optional peers. */
  diagrams?: DiagramLoaders
}

/** The parts of D2.js (`@d2lang/d2`) the D2 rule uses. */
export interface D2Module {
  D2: new () => {
    compile(source: string): Promise<unknown>
    dispose(): Promise<void>
  }
}

/** The parts of Mermaid (`mermaid`) the Mermaid rule uses. */
export interface MermaidModule {
  default: {
    initialize(config: Record<string, unknown>): void
    parse(source: string): Promise<unknown>
  }
}

/** A diagram engine that cannot be used here, and why (shown to the user). */
export interface Unavailable {
  unavailable: string
}

/**
 * Where diagram engines come from. Each loader runs at most once per
 * validation run, and only when the tree has diagrams of that language. It
 * returns the module, or {@link Unavailable} to report those diagrams as not
 * checked. The defaults import the optional peers `@d2lang/d2` and `mermaid`;
 * supply your own to load them from elsewhere (a download, a bundle).
 */
export interface DiagramLoaders {
  d2?: () => Promise<D2Module | Unavailable>
  mermaid?: () => Promise<MermaidModule | Unavailable>
}

export interface ValidationResult {
  /** Sorted by file, line, column, then rule ID. */
  findings: Finding[]
  errors: number
  warnings: number
  infos: number
  /** Concepts in the tree. */
  concepts: number
  /** Markdown files checked: concepts plus `index.md` and `log.md` files. */
  files: number
  /** The rules the tree's settings change, by ID: what they turn off or
   * lower isn't in `findings`, or counts for less. */
  adjusted: AdjustedRule[]
  /** True when there are no errors. */
  ok: boolean
}
