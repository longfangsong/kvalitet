/** What a change-scoped run judges: the work since `base`, uncommitted edits included. */

export type ChangedLines = ReadonlyMap<string, ReadonlySet<number>>;

export type Change = {
  base: string;
  lines: ChangedLines;
  added: string[];
  removed: string[];
  /** The earlier text of files that existed at `base`, by their present path. */
  before: ReadonlyMap<string, string>;
};
