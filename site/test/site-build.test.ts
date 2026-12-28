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
