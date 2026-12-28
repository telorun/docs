import assert from "node:assert/strict";
import test from "node:test";

import type { ContentNode } from "../app/page-model.ts";
import { pairRequests } from "../content/request-pairs.ts";

const code = (lang: string | null, source: string): ContentNode => ({ type: "code", lang, title: null, source, html: source });
const text = (value: string): ContentNode => ({ type: "text", value });
const shape = (nodes: ContentNode[]) =>
  nodes.flatMap<string | string[]>((node) =>
    node.type === "requests" ? [node.pairs.map((pair) => pair.label)] : node.type === "code" ? [node.source] : [],
  );

test("consecutive requests with their answers are one panel; anything between ends it", () => {
  const paired = pairRequests([
    code("bash", "curl 'http://localhost:8080/v1/greet?name=World'"),
    text("\n"),
    code("json", "{}"),
    text("\n"),
    code("sh", "curl http://localhost:8080/v1/items \\\n  -d '{}'"),
    code(null, "created"),
    { type: "element", tag: "p", props: {}, html: "then" },
    code("bash", "acme plan"),
    code("console", "nothing to do"),
  ]);
  assert.deepEqual(shape(paired), [["GET /v1/greet?name=World", "POST /v1/items"], ["acme plan"]]);
});

test("a bash block without a following answer stays a block", () => {
  const blocks = [code("bash", "acme run"), code("yaml", "a: 1"), code("json", "{}"), code("bash", "acme stop")];
  assert.deepEqual(shape(pairRequests(blocks)), ["acme run", "a: 1", "{}", "acme stop"]);
});
