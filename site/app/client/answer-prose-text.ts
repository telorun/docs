// What of the model's prose is a manifest. A manifest reaches a reader only as a checked one, so
// any shown block that reads as one is left out, however it was written.
import type { Nodes } from "mdast";

const MANIFEST = /^\s*kind:\s*Telo\.(Application|Library)\b/m;

/** The blocks that are judged whole. */
const BLOCKS = new Set(["paragraph", "heading", "code", "html", "tableCell"]);

/** A node's text as a reader sees it, line breaks kept. */
function textOf(node: Nodes): string {
  if (node.type === "break") return "\n";
  if ("value" in node) return node.value;
  return "children" in node ? node.children.map(textOf).join("") : "";
}

export function isUncheckedManifest(node: Nodes): boolean {
  return BLOCKS.has(node.type) && MANIFEST.test(textOf(node));
}
