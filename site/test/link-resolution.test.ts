import assert from "node:assert/strict";
import test from "node:test";

import { resolveLink, type LinkContext } from "../content/link-resolution.ts";
import { parseRedirects } from "../content/redirects.ts";

const context: LinkContext = {
  sources: {
    telo: {
      files: new Set(["docs/guides/a.md", "docs/guides/b.md", "docs/guides/unlisted.md", "sdk/README.md"]),
      directories: new Set(["", "docs", "docs/guides", "sdk"]),
      tag: "kernel@1.2.0",
      version: "1.2.0",
    },
    platform: { files: new Set(["docs/studio.md", "LICENSE"]), directories: new Set(["", "docs"]), tag: "apps/studio-server@0.3.0", version: "0.3.0" },
  },
  byPage: new Map([
    ["telo:docs/guides/b.md", "/learn/b"],
    ["telo:sdk/README.md", "/extend/sdk"],
    ["platform:docs/studio.md", "/build/studio"],
  ]),
  moved: new Map([["telo:docs/guides/was-b.md", "/learn/b"]]),
  addresses: new Set(["/", "/learn/b", "/extend/sdk", "/build/studio", "/build/b"]),
  redirects: parseRedirects(
    "/learn/old: /build/b\n/learn/old#part: /learn/b\n/gone: https://example.com/x\n",
  ),
  base: "",
};
const from = { source: "telo", file: "docs/guides/a.md" } as const;
const resolve = (href: string) => resolveLink(href, from, context);

test("a relative link leads to the page's address, or to the file at the release", () => {
  assert.deepEqual(resolve("./b.md#x"), { kind: "page", address: "/learn/b", hash: "#x" });
  assert.deepEqual(resolve("../../sdk/"), { kind: "page", address: "/extend/sdk", hash: "" });
  assert.deepEqual(resolve("unlisted.md"), {
    kind: "external",
    url: "https://github.com/telorun/telo/blob/kernel@1.2.0/docs/guides/unlisted.md",
  });
});

test("a link to the other source on main resolves the same way", () => {
  assert.deepEqual(resolve("https://github.com/telorun/platform/blob/main/docs/studio.md#run"), {
    kind: "page",
    address: "/build/studio",
    hash: "#run",
  });
  assert.deepEqual(resolve("https://github.com/telorun/platform/blob/main/LICENSE"), {
    kind: "external",
    url: "https://github.com/telorun/platform/blob/apps/studio-server@0.3.0/LICENSE",
  });
});

test("a link to a moved page's former path leads to its address", () => {
  assert.deepEqual(resolve("https://github.com/telorun/telo/blob/main/docs/guides/was-b.md#x"), {
    kind: "page",
    address: "/learn/b",
    hash: "#x",
  });
});

test("a link to nothing is broken", () => {
  for (const href of ["nothing.md", "../../../elsewhere.md", "/learn/nothing", "https://github.com/telorun/telo/blob/main/no.md"]) {
    assert.equal(resolve(href).kind, "broken", href);
  }
});

test("an old address leads where redirects say, a line naming the heading first", () => {
  assert.deepEqual(resolve("/learn/old#other"), { kind: "page", address: "/build/b", hash: "#other" });
  assert.deepEqual(resolve("/learn/old#part"), { kind: "page", address: "/learn/b", hash: "" });
  assert.deepEqual(resolve("/gone"), { kind: "external", url: "https://example.com/x" });
});

test("a link with a malformed encoding is broken, not a crash", () => {
  for (const href of ["./100%.md", "b.md#50%", "/learn/%", "https://github.com/telorun/telo/blob/main/100%.md"]) {
    assert.deepEqual(resolve(href), { kind: "broken", message: `${href} is not a valid link` });
  }
});
