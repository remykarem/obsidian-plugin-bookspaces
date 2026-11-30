import type { CoveredBy } from "./databaseFolders";
import type { Entry, StubKind, Target } from "./parser";

export interface Resolved {
  path: string;
  /** true when the file has nothing beyond its title */
  empty: boolean;
  /** Lower-case extension, present only for a file that is not Markdown (a `.base`, a PDF, a canvas...). */
  ext?: string;
}

/** The live page title of a bare-wikilink entry; null when its page isn't resolved/indexed (then the basename shows). */
export type DisplayTitle = (entry: Entry) => string | null;

/** Tells whether a listed Markdown page is also covered by a listed database (null when not). */
export type Covering = (path: string) => CoveredBy | null;

export interface Resolver {
  /** Returns null when the target doesn't exist. */
  resolve(target: Target): Resolved | null;
}

/** Everything expanded or everything collapsed, before individual flips. */
export type CollapseMode = "expanded" | "collapsed";

export interface ViewState {
  /** Collapse mode chosen by "Expand all" / "Collapse all"; the baseline every node starts from. */
  mode: CollapseMode;
  /** Keys whose collapsed state is flipped from the mode (hand toggles, reveal). */
  toggled: Set<string>;
  filter: string;
  activePath: string | null;
  /**
   * When true, ancestors of the active page (and its part) are opened, and
   * `toggled` is updated so they stay open. The user can still collapse them later.
   */
  reveal?: boolean;
}

export type Row =
  | { kind: "part"; key: string; title: string; number: string | null; collapsed: boolean; line: number }
  | { kind: "separator"; key: string; line: number }
  | {
      kind: "entry";
      key: string;
      /** 0-based source line in BOOKSPACE.md, used by edit mode */
      line: number;
      /** the entry's raw parsed title: used for keys and stale-line guards */
      title: string;
      /** what the nav shows: the page's live title for a bare wikilink, else `title` */
      label: string;
      depth: number;
      number: string | null;
      /** vault path to open, when the entry points at a real file */
      path: string | null;
      href: string | null;
      /** extension of the linked file when it is not Markdown (the row then shows a badge); else null */
      ext: string | null;
      stub: StubKind | null;
      /** set when the manifest also lists this page's database: the row shows an info marker */
      coveredBy?: CoveredBy;
      hasChildren: boolean;
      collapsed: boolean;
      active: boolean;
    };
