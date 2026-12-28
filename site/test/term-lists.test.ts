import assert from "node:assert/strict";
import test from "node:test";

import type { ContentNode } from "../app/page-model.ts";
import { renderMarkdown } from "../content/markdown.ts";

const draw = (markdown: string) =>
  renderMarkdown({
    markdown,
    fallbackTitle: "Page",
    versions: new Map(),
    highlight: (source) => source,
    rewrite: () => ({}),
  });
const classes = (body: ContentNode[]) =>
  body.flatMap((node) => (node.type === "element" ? [node.props.className] : []));

test("a two-column table is a list only when every first cell is code", () => {
  const { body } = draw(
    [
      "| Command | Does |\n| --- | --- |\n| `acme run` | Runs. |\n| `-q` \\| `--quiet`, `-s` / `--silent` | Hushes. |",
      "| Name | Does |\n| --- | --- |\n| `acme` | Runs. |\n| the `acme` tool | Builds. |",
      "| Flag | Type | Does |\n| --- | --- | --- |\n| `-q` | `boolean` | Hushes. |",
    ].join("\n\n"),
  );
  assert.deepEqual(classes(body), ["term-list", "table-scroll", "table-scroll"]);
});

test("a list keeps the header labels and leaves what search reads as the table", () => {
  const { body, sections } = draw("| Variable | Meaning |\n| --- | --- |\n| `ACME_HOME` | Where. |");
  const [list] = body;
  assert.ok(list.type === "element");
  assert.equal(
    list.html?.replaceAll("\n", ""),
    '<p class="term-list-labels">Variable, Meaning</p><dl><div><dt><code>ACME_HOME</code></dt><dd>Where.</dd></div></dl>',
  );
  assert.equal(sections[0].text, "Variable Meaning ACME_HOME Where.");
});
