// Where things are written in a manifest's text: documents, concrete paths, and the names a reader
// can select.
import { LineCounter, isMap, isScalar, isSeq, parseAllDocuments, type Node, type Pair } from "yaml";

export interface Token {
  /** Offsets into the manifest, and the position the engine is asked at. */
  start: number;
  end: number;
  line: number;
  character: number;
  role: "key" | "kind" | "reference" | "expression" | "import";
  text: string;
  document: number;
  /** Concrete path of the value or key within its document. */
  path: string;
}

export interface ManifestDocument {
  root: Node;
  kind: string | null;
  name: string | null;
  lines: [number, number];
}

export interface ManifestText {
  documents: ManifestDocument[];
  tokens: Token[];
  lineOf(offset: number): number;
  /** 1-based first and last line of a node. */
  linesOf(node: Node): [number, number];
}

export function childPath(parent: string, key: string | number): string {
  if (typeof key === "number") return `${parent}[${key}]`;
  if (/^[A-Za-z_][A-Za-z0-9_-]*$/.test(key)) return parent ? `${parent}.${key}` : key;
  return `${parent}[${JSON.stringify(key)}]`;
}

export function pathSegments(path: string): (string | number)[] {
  const segments: (string | number)[] = [];
  for (const [, index, quoted, name] of path.matchAll(/\[(\d+)\]|\[("(?:[^"\\]|\\.)*")\]|\.?([^.[\]]+)/g)) {
    if (index !== undefined) segments.push(Number(index));
    else segments.push(quoted !== undefined ? (JSON.parse(quoted) as string) : name);
  }
  return segments;
}

export function nodeAt(root: Node, path: string): Node | null {
  let node: unknown = root;
  for (const segment of pathSegments(path)) {
    if (isMap(node)) node = node.get(segment, true);
    else if (isSeq(node) && typeof segment === "number") node = node.items[segment];
    else return null;
  }
  return (node as Node | undefined) ?? null;
}

/** The first mapping under `root` (itself included) declaring `metadata.name`. */
export function declarationNamed(root: Node, name: string): Node | null {
  if (isMap(root)) {
    const metadata = root.get("metadata", true);
    if (isMap(metadata) && metadata.get("name") === name) return root;
    for (const pair of root.items) {
      const found = declarationNamed(pair.value as Node, name);
      if (found) return found;
    }
  } else if (isSeq(root)) {
    for (const item of root.items) {
      const found = declarationNamed(item as Node, name);
      if (found) return found;
    }
  }
  return null;
}

const IDENTIFIER = /[A-Za-z_][A-Za-z0-9_]*/g;
const CEL_STRING = /'(?:[^'\\]|\\.)*'|"(?:[^"\\]|\\.)*"/g;
const CEL_WORDS = new Set(["true", "false", "null", "in"]);
const HOLE = /\$\{\{([\s\S]*?)\}\}/g;

/** Offsets and texts of the identifiers of the CEL in `raw`, string literals left out. */
function identifiers(raw: string, from: number): { at: number; text: string }[] {
  const blanked = raw.replace(CEL_STRING, (literal) => " ".repeat(literal.length));
  return [...blanked.matchAll(IDENTIFIER)]
    .filter((match) => !CEL_WORDS.has(match[0]) && !/\d/.test(blanked[match.index - 1] ?? ""))
    .map((match) => ({ at: from + match.index, text: match[0] }));
}

export function readManifestText(source: string): ManifestText {
  const counter = new LineCounter();
  const parsed = parseAllDocuments(source, { logLevel: "silent", lineCounter: counter });
  const lineOf = (offset: number) => counter.linePos(offset).line;
  const linesOf = (node: Node): [number, number] => {
    const [start, end] = node.range!;
    let last = Math.max(start, end - 1);
    while (last > start && /\s/.test(source[last])) last--;
    return [lineOf(start), lineOf(last)];
  };
  const documents: ManifestDocument[] = [];
  const tokens: Token[] = [];

  for (const document of Array.isArray(parsed) ? parsed : []) {
    const root = document.contents as Node | null;
    if (!root) continue;
    const index = documents.length;
    const metadata = isMap(root) ? root.get("metadata", true) : null;
    const text = (value: unknown) => (typeof value === "string" ? value : null);
    documents.push({
      root,
      kind: isMap(root) ? text(root.get("kind")) : null,
      name: isMap(metadata) ? text(metadata.get("name")) : null,
      lines: linesOf(root),
    });

    const add = (start: number, end: number, role: Token["role"], path: string) => {
      const { line, col } = counter.linePos(start);
      tokens.push({
        start, end, role, path, document: index,
        line: line - 1,
        // Inside the token: a position at its first character can read as what precedes it.
        character: col - 1 + (end - start > 1 ? 1 : 0),
        text: source.slice(start, end),
      });
    };

    const value = (node: Node | null, path: string, key: string | null) => {
      if (isMap(node)) {
        for (const pair of node.items as Pair[]) {
          if (!isScalar(pair.key) || !pair.key.range) continue;
          const name = String(pair.key.value);
          const at = childPath(path, name);
          const [start, end] = pair.key.range;
          add(start, end, path === "imports" ? "import" : "key", at);
          value(pair.value as Node | null, at, name);
        }
        return;
      }
      if (isSeq(node)) {
        node.items.forEach((item, position) => value(item as Node, childPath(path, position), key));
        return;
      }
      if (!isScalar(node) || !node.range) return;
      const [start, end] = node.range;
      if (node.tag === "!ref") {
        add(start, end, "reference", path);
      } else if (node.tag === "!cel" || node.tag === "!interpolate" || node.tag === "!sql") {
        const raw = source.slice(start, end);
        const quoted = raw.startsWith('"') || raw.startsWith("'");
        const body = quoted ? raw.slice(1, -1) : raw;
        const offset = start + (quoted ? 1 : 0);
        const parts =
          node.tag === "!cel"
            ? identifiers(body, offset)
            : [...body.matchAll(HOLE)].flatMap((hole) => identifiers(hole[1], offset + hole.index + 3));
        for (const part of parts) add(part.at, part.at + part.text.length, "expression", path);
      } else if (key === "kind" && typeof node.value === "string") {
        add(start, end, "kind", path);
      }
    };
    value(root, "", null);
  }
  return { documents, tokens, lineOf, linesOf };
}
