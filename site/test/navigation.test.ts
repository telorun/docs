import assert from "node:assert/strict";
import test from "node:test";

import { parseNavigation, resolveNavigation } from "../content/navigation.ts";

const navigation = parseNavigation(`
- tab: Build
  groups:
    - pages:
        - { label: Overview, page: "telo:docs/build.md", address: /build }
        - { label: Logging, page: "telo:docs/log.md", address: /build/logging }
        - { label: Logging, page: "telo:docs/logging.md", address: /build/logging }
`);
const holds = (...files: string[]) => (_source: string, file: string) => files.includes(file);

test("an address listed twice shows in each edition the path that edition has", () => {
  const { editions, problems } = resolveNavigation(
    navigation,
    [holds("docs/build.md", "docs/log.md"), holds("docs/build.md", "docs/logging.md")],
    "no release",
  );
  assert.deepEqual(problems, []);
  assert.equal(editions[0].byPage.get("telo:docs/log.md"), "/build/logging");
  assert.equal(editions[1].byPage.get("telo:docs/logging.md"), "/build/logging");
  assert.equal(editions[1].byPage.has("telo:docs/log.md"), false);
});

test("a page no release holds is a problem on its line, and keeps its place", () => {
  const { editions, problems } = resolveNavigation(navigation, [holds("docs/log.md")], "no release");
  assert.deepEqual(problems, [{ line: 5, address: "/build", message: "telo:docs/build.md is in no release" }]);
  assert.equal(editions[0].byAddress.get("/build")?.file, "docs/build.md");
});

test("an entry that is no page is refused with its line", () => {
  assert.throws(
    () => parseNavigation(`- tab: A\n  groups:\n    - pages:\n        - { label: X, page: docs/x.md, address: /x }\n`),
    /navigation\.yaml:4 .*<source>:<path>\.md/,
  );
});
