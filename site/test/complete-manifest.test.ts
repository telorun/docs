import assert from "node:assert/strict";
import test from "node:test";

import { isCompleteManifest } from "../content/explore/complete-manifest.ts";

test("a manifest is complete when its first document is an Application or a Library", () => {
  const complete = [
    "# a comment\nkind: Telo.Application\nmetadata: { name: A }",
    "---\nkind: Telo.Library\nmetadata: { name: L }\n---\nkind: Acme.Server",
    // Broken later on, still recognised.
    "kind: Telo.Application\ntargets: [!ref nothing",
  ];
  const partial = ["kind: Acme.Server\n---\nkind: Telo.Application", "- name: step", "imports: {}", "a: ["];
  assert.deepEqual(complete.map((source) => isCompleteManifest("yaml", source)), [true, true, true]);
  assert.deepEqual(partial.map((source) => isCompleteManifest("yaml", source)), [false, false, false, false]);
  assert.equal(isCompleteManifest("bash", complete[0]), false);
});
