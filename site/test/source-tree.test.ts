import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";

import { atTeloRelease, openSourceTree } from "../content/source-tree.ts";

test("outside git, `build` is skipped beside a package.json and read anywhere else", (t) => {
  const directory = mkdtempSync(path.join(tmpdir(), "docs-source-"));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  for (const file of ["docs/build/overview.md", "acme/package.json", "acme/build/out.md"]) {
    mkdirSync(path.dirname(path.join(directory, file)), { recursive: true });
    writeFileSync(path.join(directory, file), "");
  }
  assert.deepEqual([...openSourceTree(directory).files].sort(), ["acme/package.json", "docs/build/overview.md"]);
});

test("a page's command on telo's stable branch names the release; other files are read as they are", (t) => {
  const directory = mkdtempSync(path.join(tmpdir(), "docs-source-"));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const command = (ref: string) => `telo run https://raw.githubusercontent.com/telorun/telo/${ref}/examples/a/telo.yaml\n`;
  for (const file of ["a.md", "a.yaml"]) writeFileSync(path.join(directory, file), command("stable"));
  const tree = atTeloRelease(openSourceTree(directory), "1.2.0");
  assert.equal(tree.read("a.md"), command("refs/tags/v1.2.0"));
  assert.equal(tree.read("a.yaml"), command("stable"));
});
