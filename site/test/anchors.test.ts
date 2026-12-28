import assert from "node:assert/strict";
import test from "node:test";

import type { KindCatalog } from "../content/explore/kind-catalog.ts";
import { renderMarkdown } from "../content/markdown.ts";
import { codeAnchors, libraryAnchors, type TableAnchors } from "../content/search/anchors.ts";

const draw = (markdown: string, anchors?: TableAnchors) =>
  renderMarkdown({
    markdown,
    fallbackTitle: "Page",
    versions: new Map(),
    highlight: (source) => source,
    decorate: anchors?.decorate,
    rewrite: (href) => (href.startsWith("#") ? { anchor: { address: "/page", id: href.slice(1) } } : {}),
  });

test("every code of a row has an address of its own, in a table drawn as a list too", () => {
  const found: string[] = [];
  const { body, ids } = draw(
    "| Code | Meaning |\n| --- | --- |\n| `ERR_ONE` / `ERR_TWO` | Broke. |",
    codeAnchors((code, text) => found.push(`${code}: ${text}`)),
  );
  assert.deepEqual(found, ["ERR_ONE: Broke.", "ERR_TWO: Broke."]);
  assert.deepEqual([...ids], ["ERR_ONE", "ERR_TWO"]);
  const [list] = body;
  assert.ok(list.type === "element");
  assert.match(list.html!, /<div id="ERR_ONE">/);
  assert.match(list.html!, /<code id="ERR_TWO">ERR_TWO<\/code>/);
});

test("a module's row does not take the id of a heading of its name", () => {
  const catalog = {
    modules: new Map([["AI", { directory: "ai", name: "Ai" }]]),
    kinds: new Map(),
  } as unknown as KindCatalog;
  const { ids } = draw("## AI\n\n| Module | Kinds | About |\n| --- | --- | --- |\n| AI | `Text` | Models. |", libraryAnchors(catalog));
  assert.deepEqual([...ids], ["ai", "module-ai"]);
});

test("a link to a heading is checked once", () => {
  assert.equal(draw("See [there](#part).").anchors.length, 1);
});
