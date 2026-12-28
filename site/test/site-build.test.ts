import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test, { type TestContext } from "node:test";

import { viewFileName } from "../app/view-file.ts";
import { buildSite } from "../content/site-build.ts";
import { git } from "../content/source-tree.ts";

/** A repository with its two sources as directories; telo's gains a page after its first commit. */
function workspace(t: TestContext) {
  const root = mkdtempSync(path.join(tmpdir(), "docs-build-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const write = (file: string, text: string) => {
    mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
    writeFileSync(path.join(root, file), text);
  };
  write("sources.yaml", 'telo: { current: 1.2.0 }\nplatform: { studio-server: 0.3.0 }\n');
  write(
    "navigation.yaml",
    `- tab: Build
  groups:
    - pages:
        - { label: A, page: "telo:docs/a.md", address: /a }
        - { label: B, page: "telo:docs/b.md", address: /b }
`,
  );
  write("redirects.yaml", "/b#moved: /a#here\n");
  write("telo/kernel/nodejs/package.json", '{ "version": "1.2.0" }');
  write("telo/ide/vscode/syntaxes/telo.tmLanguage.json", '{ "scopeName": "source.telo", "patterns": [] }');
  write("telo/packages/language-server/package.json", '{ "teloEditorProtocol": 3 }');
  write("telo/packages/language-server/dist/language-server.mjs", "export function serve() {}\n");
  write("telo/docs/a.md", "# A\n\n## Here\n\n[new](./new.md) and [moved](./b.md#moved).\n");
  write("telo/docs/b.md", "# B\n");
  write("platform/README.md", "# Platform\n");
  const telo = path.join(root, "telo");
  git(telo, ["init", "--quiet", "--initial-branch=main"]);
  git(telo, ["add", "."]);
  git(telo, ["-c", "user.name=acme", "-c", "user.email=acme@example.test", "commit", "--quiet", "-m", "first"]);
  git(telo, ["checkout", "--quiet", "-b", "feature"]);
  write("telo/docs/new.md", "# New\n");
  return root;
}

async function linksOfA(root: string, mode: "dev" | "build") {
  const dataDirectory = path.join(root, `data-${mode}`);
  const site = await buildSite({
    repositoryRoot: root,
    choices: {
      telo: { kind: "directory", directory: path.join(root, "telo") },
      platform: { kind: "directory", directory: path.join(root, "platform") },
    },
    dataDirectory,
    mode,
    benchmarks: () => null,
  });
  const view = readFileSync(path.join(dataDirectory, "views", viewFileName("/a")), "utf8");
  const body = (JSON.parse(view) as { body: { html?: string }[] }).body.map((node) => node.html ?? "").join("");
  return {
    // A heading's own `#` link aside.
    links: [...body.matchAll(/href="([^"#][^"]*)"/g)].map((match) => match[1]),
    headings: site.problems.filter((problem) => problem.message.includes("has no such heading")),
  };
}

test("a checkout's unlisted page is linked on main by a build and under /preview/ by dev", async (t) => {
  const root = workspace(t);
  const build = await linksOfA(root, "build");
  assert.deepEqual(build.links, ["https://github.com/telorun/telo/blob/main/docs/new.md", "/a#here"]);
  assert.deepEqual(build.headings, []);
  assert.deepEqual((await linksOfA(root, "dev")).links, ["/preview/telo/docs/new", "/a#here"]);
});

test("a tab's index is a page of cards, in the menu, the companion and the search records", async (t) => {
  const root = workspace(t);
  // The first tab leads home, so the index is on the second.
  writeFileSync(
    path.join(root, "navigation.yaml"),
    `- tab: Learn
  groups:
    - pages:
        - { label: B, page: "telo:docs/b.md", address: /b }
- tab: Guides
  index: { address: /guides, description: All the guides. }
  groups:
    - label: Start
      pages:
        - { label: A, page: "telo:docs/a.md", address: /a }
`,
  );
  writeFileSync(path.join(root, "telo/docs/a.md"), "# I want an A\n\nOne [link](./b.md) and `a_b`.\n");
  const dataDirectory = path.join(root, "data-index");
  const site = await buildSite({
    repositoryRoot: root,
    choices: {
      telo: { kind: "directory", directory: path.join(root, "telo") },
      platform: { kind: "directory", directory: path.join(root, "platform") },
    },
    dataDirectory,
    mode: "build",
    benchmarks: () => null,
  });
  const view = JSON.parse(readFileSync(path.join(dataDirectory, "views", viewFileName("/guides")), "utf8"));
  assert.equal(view.heading, "Guides");
  assert.equal(view.lede, "All the guides.");
  assert.deepEqual(view.chrome.tabs[1], { label: "Guides", href: "/guides" });
  assert.deepEqual(view.chrome.sidebar[0].pages, [{ label: "Overview", href: "/guides" }]);
  const [group, cards] = view.body;
  assert.equal(group.tag, "h2");
  const [title, description] = cards.children[0].children;
  assert.equal(title.props.id, "i-want-an-a");
  assert.match(title.html, /^<a href="\/a">I want an A<\/a>/);
  assert.equal(description.html, "One link and a_b.");
  const companion = readFileSync(path.join(dataDirectory, "static", "guides.md"), "utf8");
  assert.match(companion, /^# Guides\n\nAll the guides\.\n\n## Start\n\n### \[I want an A\]\(https:\/\/docs\.telo\.run\/a\.md\)/);
  assert.ok(site.search[0].records.some((record) => record.url === "/guides" && record.title === "Guides"));
});
