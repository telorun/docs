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
  assert.equal(editions[1].moved.get("telo:docs/log.md"), "/build/logging");
});

test("a version holding two paths of one address is a problem", () => {
  const { problems } = resolveNavigation(navigation, [holds("docs/build.md", "docs/log.md", "docs/logging.md")], "no release");
  assert.deepEqual(problems, [{ line: 7, address: "/build/logging", message: "/build/logging is listed twice" }]);
});

test("a page one version lacks is not in its menu", () => {
  const { editions, problems } = resolveNavigation(
    navigation,
    [holds("docs/build.md"), holds("docs/build.md", "docs/log.md")],
    "no release",
  );
  assert.deepEqual(problems, []);
  assert.deepEqual(editions[0].tabs[0].groups[0].pages.map((page) => page.address), ["/build"]);
});

test("a page no version has is a warning where a redirect takes its address", () => {
  const { editions, problems } = resolveNavigation(navigation, [holds("docs/build.md")], "no release", new Set(["/build/logging"]));
  const message = (page: string) =>
    `${page} is in no release this site is built from, and redirects.yaml takes /build/logging: drop this line`;
  assert.deepEqual(problems, [
    { line: 6, address: "/build/logging", message: message("telo:docs/log.md"), warning: true },
    { line: 7, address: "/build/logging", message: message("telo:docs/logging.md"), warning: true },
  ]);
  assert.equal(editions[0].byAddress.has("/build/logging"), false);
});

test("a page no release holds is a problem on its line, and keeps its place", () => {
  const { editions, problems } = resolveNavigation(navigation, [holds("docs/log.md")], "no release");
  assert.deepEqual(problems, [{ line: 5, address: "/build", message: "telo:docs/build.md is in no release" }]);
  assert.equal(editions[0].byAddress.get("/build")?.file, "docs/build.md");
});

test("an index at a page's address is a problem, and one without its description is refused", () => {
  const tab = (index: string) =>
    `- tab: Build\n  index: ${index}\n  groups:\n    - pages:\n        - { label: A, page: "telo:docs/a.md", address: /build }\n`;
  const { problems } = resolveNavigation(parseNavigation(tab("{ address: /build, description: All. }")), [holds("docs/a.md")], "no release");
  assert.deepEqual(problems, [{ line: 2, address: "/build", message: "/build is listed twice" }]);
  assert.throws(() => parseNavigation(tab("{ address: /build }")), /navigation\.yaml:2 .*`\{ address, description \}`/);
});

test("an entry that is no page is refused with its line", () => {
  assert.throws(
    () => parseNavigation(`- tab: A\n  groups:\n    - pages:\n        - { label: X, page: docs/x.md, address: /x }\n`),
    /navigation\.yaml:4 .*<source>:<path>\.md/,
  );
});
