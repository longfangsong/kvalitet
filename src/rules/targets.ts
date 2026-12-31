import { directoriesOf, fileOf, isEntryFile, linesOf, type Codebase, type CodeSymbol, type Location } from "../domain/codebase.ts";
import type { InputRef, Target } from "./types.ts";

export const NAMED_KINDS = new Set(["function", "method", "type", "class", "interface"]);

export function allFiles(codebase: Codebase, options: { test?: boolean } = {}): Target[] {
  return codebase.files
    .filter((file) => options.test === true || !file.test)
    .map((file) => ({ location: file.path }));
}

export function namedSymbols(
  codebase: Codebase,
  options: { exported?: boolean; test?: boolean; kinds?: ReadonlySet<string> } = {},
): Target[] {
  return codebase.symbols
    .filter((symbol) => NAMED_KINDS.has(symbol.kind))
    .filter((symbol) => options.kinds === undefined || options.kinds.has(symbol.kind))
    .filter((symbol) => options.exported === undefined || symbol.exported === options.exported)
    .filter((symbol) => options.test === undefined || symbol.test === options.test)
    .map((symbol) => ({ location: symbol.location }));
}

/** Asks about the symbols of one file together: far fewer questions than one for each symbol. */
export function byFile(symbols: readonly Target[]): Target[] {
  return [...Map.groupBy(symbols, ({ location }) => fileOf(location))].map(([file, group]) => ({
    location: file,
    symbols: [...new Set(group.map(({ location }) => location))],
  }));
}

/** Directories that have at least `minParts` non-entry children. */
export function directories(codebase: Codebase, minParts = 2): Target[] {
  return [...directoriesOf(codebase.files)]
    .filter(([, children]) => children.filter((child) => !isEntryFile(child)).length >= minParts)
    .map(([directory]) => ({ location: directory }));
}

export function directoriesWithFiles(codebase: Codebase, minFiles: number): Target[] {
  const directories = directoriesOf(codebase.files);
  return [...directories]
    .filter(([directory]) => {
      const files = codebase.files.filter(({ path, test }) => !test && (directory === "./" || path.startsWith(directory)));
      return files.length >= minFiles;
    })
    .map(([directory]) => ({ location: directory }));
}

/** Anything shorter is cheaper to keep than to replace. */
const WORTH_REPLACING_LINES = 5;

export function worthReplacing(codebase: Codebase): Target[] {
  return codebase.symbols
    .filter((symbol) => NAMED_KINDS.has(symbol.kind))
    .filter((symbol) => symbol.endLine - symbol.startLine + 1 >= WORTH_REPLACING_LINES)
    .filter((symbol) => !isTestCase(symbol, codebase))
    .map((symbol) => ({ location: symbol.location }));
}

/** A test is about this codebase alone; no library has it. */
export function isTestCase(symbol: CodeSymbol, codebase: Codebase): boolean {
  if (!symbol.test) return false;
  const text = codebase.files.find(({ path }) => path === symbol.file)?.text ?? "";
  return /#\[(\w+::)*test\b/.test(linesOf(text, symbol.startLine, symbol.endLine));
}

export function rootTarget(): Target {
  return { location: "./" };
}

/** One target for the names of all directories, when there are any. */
export function directoryNames(codebase: Codebase): Target[] {
  return [...directoriesOf(codebase.files).keys()].some((directory) => directory !== "./") ? [rootTarget()] : [];
}

/** Whether anything could say how this codebase is layered; without that, rules about layers do not apply. */
export function isDocumented({ conventions, decisions }: Codebase): boolean {
  return conventions.length > 0 || decisions.length > 0;
}

export function documentInputs(codebase: Codebase): InputRef[] {
  const documents = [
    ...codebase.conventions,
    ...codebase.glossaries,
    ...codebase.decisions,
  ];
  return documents.map(({ path }) => ({ kind: "document", path }));
}

export function filesUnder(codebase: Codebase, directory: Location): string[] {
  return codebase.files
    .filter(({ path, test }) => !test && (directory === "./" || path.startsWith(directory)))
    .map(({ path }) => path);
}

export function fileInputsFor(paths: readonly string[]): InputRef[] {
  return paths.map((path) => ({ kind: "file", path }));
}

/** One symbol with everything its evidence shows: the file around it and who uses it. */
export function symbolInputs({ location }: Target): InputRef[] {
  return [...fileInputsFor([fileOf(location)]), { kind: "symbol", location }, { kind: "references", location }];
}

/** Symbols asked about together: their file, who uses it, and each symbol as its own question for a vote shows it. */
export function groupedSymbolInputs({ location, symbols = [] }: Target): InputRef[] {
  return [
    ...fileInputsFor([location]),
    { kind: "references", location },
    ...symbols.map((symbol): InputRef => ({ kind: "symbol", location: symbol })),
  ];
}

export function filesWithSymbols(codebase: Codebase): Target[] {
  const files = new Set(codebase.symbols.filter(({ kind }) => kind !== "constant").map(({ file }) => file));
  return codebase.files
    .filter(({ path, test }) => !test && files.has(path))
    .map(({ path }) => ({ location: path }));
}

export function depthTargets(codebase: Codebase): Target[] {
  const directoriesTargets = directories(codebase, 2).filter(({ location }) => location !== "./");
  return [...filesWithSymbols(codebase), ...directoriesTargets];
}

const MANY_CHILDREN = 7;
const MANY_SYMBOLS = 15;

export function conceptTargets(codebase: Codebase): Target[] {
  const directoriesTargets = [...directoriesOf(codebase.files)]
    .filter(([, children]) => children.filter((child) => !isEntryFile(child)).length >= MANY_CHILDREN)
    .map(([directory]) => ({ location: directory }));
  const fileTargets = codebase.files
    .filter(({ path, test }) => !test && codebase.symbols.filter(({ file, test: isTest }) => file === path && !isTest).length >= MANY_SYMBOLS)
    .map(({ path }) => ({ location: path }));
  return [...directoriesTargets, ...fileTargets];
}
