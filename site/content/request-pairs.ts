// A `bash` block followed directly by its answer is one panel; consecutive pairs are one panel with
// a choice of requests.
import type { CodeBlockData, ContentNode, RequestPair } from "../app/page-model.ts";

const REQUEST = new Set(["bash", "sh", "shell"]);
const ANSWER = new Set(["json", "text", "console", null]);
const LABEL_LENGTH = 48;

/** A short name for a request: the method and path of a `curl`, else its first line. */
export function requestLabel(source: string): string {
  const command = source.replace(/\\\n\s*/g, " ").trim();
  const line = command.split("\n").find((l) => l.trim() && !l.trim().startsWith("#")) ?? command;
  const url = /^\$?\s*curl\b.*?https?:\/\/[^/\s'"]+([^\s'"]*)/.exec(line)?.[1];
  let label = line.replace(/^\$\s*/, "").trim();
  if (url !== undefined) {
    const method = /(?:\s-X|--request)\s*([A-Z]+)/.exec(line)?.[1] ?? (/\s(-d|--data[a-z-]*|--json|-F)\b/.test(line) ? "POST" : "GET");
    label = `${method} ${url || "/"}`;
  }
  return label.length > LABEL_LENGTH ? `${label.slice(0, LABEL_LENGTH - 1)}…` : label;
}

const blank = (node: ContentNode) => node.type === "text" && node.value.trim() === "";

export function pairRequests(nodes: ContentNode[]): ContentNode[] {
  const out: ContentNode[] = [];
  let pairs: RequestPair[] = [];
  const flush = () => {
    if (pairs.length > 0) out.push({ type: "requests", pairs }, { type: "text", value: "\n" });
    pairs = [];
  };
  const code = (node: ContentNode | undefined): CodeBlockData | null => (node?.type === "code" ? node : null);
  for (let i = 0; i < nodes.length; i++) {
    const node = nodes[i];
    const request = code(node);
    let next = i + 1;
    while (next < nodes.length && blank(nodes[next])) next++;
    const response = code(nodes[next]);
    if (request && response && REQUEST.has(request.lang ?? "") && ANSWER.has(response.lang)) {
      pairs.push({ label: requestLabel(request.source), request, response });
      i = next;
      continue;
    }
    if (pairs.length > 0 && blank(node)) continue;
    flush();
    out.push(node);
  }
  flush();
  return out;
}
