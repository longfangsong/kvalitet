import { directoriesOf, isEntryFile, linesOf, overlaps, type Codebase, type CodeSymbol, type Location } from "./codebase.ts";
import { layerOf, type LayerMap } from "./layer-map.ts";
import type { Topic } from "./rule.ts";

/** One stretch of code looked at for one topic, and the places a candidate from it may point to. */
export type ReviewUnit = {
  topic: Topic;
  scope: "file" | "directory" | "symbol" | "directory-names";
  location: Location;
  /** What is judged here. */
  places: Location[];
  /**
   * Judged in units of their own, but in sight here. A candidate may point to them, so that a
   * problem seen from several units gets one identity.
   */
  inside?: Location[];
};

/** Lines that a change added or edited, by file. */
export type ChangedLines = ReadonlyMap<string, ReadonlySet<number>>;

/** From here on, a count of concepts is worth a look; it is never a problem by itself. */
const MANY_CHILDREN = 7;
const MANY_SYMBOLS = 15;

/** Anything shorter is cheaper to keep than to replace. */
const WORTH_REPLACING_LINES = 5;

const NAMED_KINDS = new Set(["function", "method", "type", "class", "interface"]);

/** Everything there is to review, or only what a change touched. */
export function reviewUnits(codebase: Codebase, map: LayerMap | undefined, changed?: ChangedLines): ReviewUnit[] {
  const named = codebase.symbols.filter((symbol) => NAMED_KINDS.has(symbol.kind));
  const symbolsIn = Map.groupBy(named, (symbol) => symbol.file);
  const units = [
    ...codebase.files.flatMap((file) => {
      const symbols = symbolsIn.get(file.path) ?? [];
      const places = [file.path, ...symbols.map(({ location }) => location)];
      const unit = (topic: Topic): ReviewUnit => ({ topic, scope: "file", location: file.path, places });
      if (file.test) return [unit("naming")];
      const isLayered = map !== undefined && layerOf(map, file.path) !== undefined;
      return [
        ...(isLayered ? [unit("layer")] : []),
        unit("naming"),
        ...(symbols.length > 0 ? [unit("depth")] : []),
        ...(symbols.filter(({ test }) => !test).length >= MANY_SYMBOLS ? [{ ...unit("concepts"), places: [file.path] }] : []),
      ];
    }),
    ...directoryUnits(codebase, named),
    ...named.filter((symbol) => isWorthReplacing(symbol) && !isTestCase(symbol, codebase)).map(
      (symbol): ReviewUnit => ({
        topic: "reinvention",
        scope: "symbol",
        location: symbol.location,
        places: [symbol.location],
      }),
    ),
  ];
  return changed === undefined ? units : units.filter((unit) => isTouched(unit, codebase, changed));
}

function directoryUnits(codebase: Codebase, named: readonly CodeSymbol[]): ReviewUnit[] {
  const directories = [...directoriesOf(codebase.files)];
  if (directories.length === 0) return [];
  const insideOf = (directory: Location, isIncluded: (item: { test: boolean }) => boolean): Location[] =>
    [
      ...codebase.files.filter(isIncluded).map(({ path }) => path),
      ...named.filter(isIncluded).map(({ location }) => location),
    ].filter((location) => directory === "./" || location.startsWith(directory));
  return [
    {
      topic: "naming",
      scope: "directory-names",
      location: "./",
      places: directories.map(([directory]) => directory).filter((directory) => directory !== "./"),
      inside: insideOf("./", () => true),
    },
    ...directories.flatMap(([directory, children]): ReviewUnit[] => {
      const parts = children.filter((child) => !isEntryFile(child));
      if (parts.length < 2) return [];
      const unit = (topic: Topic, places: Location[]): ReviewUnit => ({
        topic,
        scope: "directory",
        location: directory,
        places,
      });
      return [
        unit("layout", [directory, ...children]),
        ...(directory === "./" ? [] : [{ ...unit("depth", [directory]), inside: insideOf(directory, ({ test }) => !test) }]),
        ...(parts.length >= MANY_CHILDREN ? [unit("concepts", [directory])] : []),
      ];
    }),
  ];
}

/** A file with a single symbol is as deep as that symbol: both are one problem, kept at the symbol. */
export function smallestPlace(codebase: Codebase, topic: Topic, location: Location): Location {
  if (topic !== "depth") return location;
  const symbols = codebase.symbols.filter(({ file, test }) => file === location && !test);
  const [only] = symbols;
  return symbols.length === 1 && only !== undefined && NAMED_KINDS.has(only.kind) ? only.location : location;
}

function isWorthReplacing(symbol: CodeSymbol): boolean {
  return symbol.endLine - symbol.startLine + 1 >= WORTH_REPLACING_LINES;
}

/** A test is about this codebase alone; no library has it. */
function isTestCase(symbol: CodeSymbol, codebase: Codebase): boolean {
  if (!symbol.test) return false;
  const text = codebase.files.find(({ path }) => path === symbol.file)?.text ?? "";
  return /#\[(\w+::)*test\b/.test(linesOf(text, symbol.startLine, symbol.endLine));
}

function isTouched(unit: ReviewUnit, codebase: Codebase, changed: ChangedLines): boolean {
  if (unit.scope === "file") return changed.has(unit.location);
  if (unit.scope === "symbol") {
    return codebase.symbols.some(
      (symbol) =>
        symbol.location === unit.location &&
        [...(changed.get(symbol.file) ?? [])].some((line) =>
          overlaps({ file: symbol.file, startLine: line, endLine: line }, symbol),
        ),
    );
  }
  if (unit.scope === "directory-names") return changed.size > 0;
  return [...changed.keys()].some((file) => file.startsWith(unit.location === "./" ? "" : unit.location));
}
