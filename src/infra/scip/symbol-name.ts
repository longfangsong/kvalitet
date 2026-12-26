/** A SCIP symbol string, taken apart. Local symbols have no name outside their file and are not parsed. */
export type SymbolName = { package: string; descriptors: Descriptor[] };

export type Descriptor = { name: string; kind: "namespace" | "type" | "term" | "method" | "type-parameter" | "parameter" | "macro" };

const DESCRIPTOR =
  /(?:`((?:[^`]|``)*)`|([\w+\-$]+))(\((?:[\w+\-$]*)\)\.|[/#.:!])|\[(?:`((?:[^`]|``)*)`|([\w+\-$]+))\]|\((?:`((?:[^`]|``)*)`|([\w+\-$]+))\)/y;

const KINDS: Record<string, Descriptor["kind"]> = { "/": "namespace", "#": "type", ".": "term", ":": "term", "!": "macro" };

export function parseSymbolName(symbol: string): SymbolName | undefined {
  // scheme, manager, package and version, each ended by one space; a space inside one is doubled
  const header = /^((?:[^ ]|  )*) ((?:[^ ]|  )*) ((?:[^ ]|  )*) ((?:[^ ]|  )*) /.exec(symbol);
  if (symbol.startsWith("local ") || header === null) return undefined;

  const text = symbol.slice(header[0].length);
  const descriptors: Descriptor[] = [];
  DESCRIPTOR.lastIndex = 0;
  while (DESCRIPTOR.lastIndex < text.length) {
    const match = DESCRIPTOR.exec(text);
    if (match === null) return undefined;
    const [, quoted, plain, suffix, quotedType, plainType, quotedParameter, plainParameter] = match;
    if (suffix !== undefined) {
      descriptors.push({ name: unquote(quoted, plain), kind: KINDS[suffix] ?? "method" });
    } else if (quotedType !== undefined || plainType !== undefined) {
      descriptors.push({ name: unquote(quotedType, plainType), kind: "type-parameter" });
    } else {
      descriptors.push({ name: unquote(quotedParameter, plainParameter), kind: "parameter" });
    }
  }
  return { package: header[3] ?? "", descriptors };
}

function unquote(quoted: string | undefined, plain: string | undefined): string {
  return quoted?.replaceAll("``", "`") ?? plain ?? "";
}
