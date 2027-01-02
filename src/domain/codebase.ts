/** What we know about the code under evaluation, as plain facts. Paths are relative to its root. */

export type SymbolKind = "function" | "method" | "type" | "class" | "interface" | "constant";

/**
 * Where something is: a file (`src/a.ts`), a symbol in it (`src/a.ts#Work.start`), or a directory (`src/infra/`).
 * It never contains a line number, so it survives unrelated edits.
 */
export type Location = string;

export type CodeSymbol = {
  location: Location;
  name: string;
  kind: SymbolKind;
  file: string;
  /** 1-based and inclusive. */
  startLine: number;
  endLine: number;
  signature: string;
  /** Public to other modules: `pub` in Rust, `export` in TypeScript. */
  exported: boolean;
  test: boolean;
};

export type Reference = {
  file: string;
  line: number;
  /** A symbol, or a file when a whole module is named. */
  target: Location;
  /** In TypeScript, whether this is an import, and whether it only imports a type. */
  imported?: "type" | "value";
  test: boolean;
};

export type PackageImport = { file: string; line: number; package: string };

export type SourceFile = { path: string; language: "rust" | "typescript"; text: string; test: boolean };

export type LineRange = { file: string; startLine: number; endLine: number };

/** Two stretches of code that look alike. */
export type Clone = { first: LineRange; second: LineRange };

/** A document or manifest that says how this codebase is meant to be, such as CONTRIBUTING.md or Cargo.toml. */
export type Document = { path: string; text: string };

export type Codebase = {
  files: SourceFile[];
  symbols: CodeSymbol[];
  references: Reference[];
  packageImports: PackageImport[];
  clones: Clone[];
  conventions: Document[];
  glossaries: Document[];
  decisions: Document[];
  manifests: Document[];
};

export function fileOf(location: Location): string {
  const hash = location.indexOf("#");
  return hash === -1 ? location : location.slice(0, hash);
}

/**
 * The symbol a loosely written location means: a model may leave out the type of a method (`a.rs#run` for `a.rs#Client.run`).
 * Anything that is not exactly one symbol stays as it was written.
 */
export function resolveLocation({ symbols }: Codebase, location: Location): Location {
  const written = location.trim();
  const file = fileOf(written);
  if (file === written || symbols.some((symbol) => symbol.location === written)) return written;
  const name = written.slice(file.length + 1).replaceAll("::", ".");
  const meant = new Set(
    symbols
      .filter((symbol) => symbol.file === file && (symbol.location === `${file}#${name}` || symbol.location.endsWith(`.${name}`)))
      .map((symbol) => symbol.location),
  );
  return meant.size === 1 ? ([...meant][0] ?? written) : written;
}

export function isDirectory(location: Location): boolean {
  return location.endsWith("/");
}

/** The directory a file or directory sits in; the root is `./`. */
export function parentOf(path: string): Location {
  const slash = path.replace(/\/$/, "").lastIndexOf("/");
  return slash === -1 ? "./" : path.slice(0, slash + 1);
}

export function isTestPath(path: string): boolean {
  return /(^|\/)(tests?|__tests__)\//.test(path) || /\.(test|spec)\.tsx?$/.test(path) || /(^|\/)tests?\.rs$/.test(path);
}

/** Every directory that holds production code, directly or below, with its direct children. */
export function directoriesOf(files: readonly SourceFile[]): Map<Location, Location[]> {
  const children = new Map<Location, Set<Location>>();
  for (const file of files) {
    if (file.test) continue;
    for (let path = file.path; path !== "./"; path = parentOf(path)) {
      const parent = parentOf(path);
      children.set(parent, (children.get(parent) ?? new Set()).add(path));
    }
  }
  return new Map([...children].sort().map(([directory, items]) => [directory, [...items].sort()]));
}

/** The file that says what its directory is about. */
export function isEntryFile(path: string): boolean {
  return /(^|\/)(mod|lib|main)\.rs$/.test(path) || /(^|\/)(index|main)\.tsx?$/.test(path);
}

export function overlaps(a: LineRange, b: LineRange): boolean {
  return a.file === b.file && a.startLine <= b.endLine && b.startLine <= a.endLine;
}

export function linesOf(text: string, startLine: number, endLine: number): string {
  return text.split("\n").slice(startLine - 1, endLine).join("\n");
}
