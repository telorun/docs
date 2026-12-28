import assert from "node:assert/strict";
import test from "node:test";

import { withDerivedPages } from "../content/derived-pages/derived-pages.ts";
import type { SourceTree } from "../content/source-tree.ts";

const INDEX = [
  "telo https://raw.githubusercontent.com/telorun/telo/refs/heads/main/examples/a/telo.yaml",
  "[Studio](https://studio.telo.run/?open=https%3A%2F%2Fraw.githubusercontent.com%2Ftelorun%2Ftelo%2Frefs%2Fheads%2Fmain%2Fexamples%2Fa%2Ftelo.yaml)",
].join("\n");

const tree: SourceTree = {
  directory: "/telo",
  files: new Set(["examples/INDEX.md"]),
  directories: new Set(["", "examples"]),
  read: () => INDEX,
  lastChanged: () => "2026-01-01",
};

test("a release's committed examples index runs its own tag; a checkout's runs main", async () => {
  const read = async (released: boolean) =>
    (
      await withDerivedPages(tree, {
        tag: "kernel@1.2.0",
        released,
        warn: assert.fail,
        engine: () => assert.fail("a committed page needs no engine"),
      })
    ).read("examples/INDEX.md");
  assert.equal(
    await read(true),
    INDEX.replace("/refs/heads/main/", "/refs/tags/kernel@1.2.0/").replace(
      "%2Frefs%2Fheads%2Fmain%2F",
      "%2Frefs%2Ftags%2Fkernel%401.2.0%2F",
    ),
  );
  assert.equal(await read(false), INDEX);
});
