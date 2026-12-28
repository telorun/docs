import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";

import { listedAddresses, lostAddresses } from "../content/hosting/addresses.ts";
import { requestAll } from "../content/hosting/requests.ts";
import { headerRules, redirectRules } from "../content/hosting/rules.ts";
import { parseRedirects, redirectProblems } from "../content/redirects.ts";

const redirects = parseRedirects(`
/old: /new
/release/modules#signing: /release/signing
/moved: /new#part
/away: https://example.test/page
`);

test("redirects: companions move with their page, a heading is left to the page", () => {
  assert.equal(
    redirectRules(redirects, { candidateOpen: true }),
    "/old /new 301\n/old.md /new.md 301\n/moved /new#part 301\n/moved.md /new.md 301\n/away https://example.test/page 301\n",
  );
});

test("with no candidate open, /next/ answers temporarily with the current page", () => {
  assert.match(redirectRules(new Map(), { candidateOpen: false }), /^\/next \/ 302\n\/next\/\* \/:splat 302\n$/);
});

test("redirects beyond Cloudflare's limits are refused", () => {
  const many = new Map(Array.from({ length: 1001 }, (_, i) => [`/a${i}`, { to: "/b", line: i }]));
  assert.throws(() => redirectRules(many, { candidateOpen: true }), /2002 static redirects: Cloudflare takes 2000/);
});

test("headers: companions and agent files are not indexed; unindexed covers everything", () => {
  assert.equal(
    headerRules({ unindexed: false, editions: [""] }),
    "/*.md\n  X-Robots-Tag: noindex\n/llms.txt\n  X-Robots-Tag: noindex\n/llms-full.txt\n  X-Robots-Tag: noindex\n",
  );
  assert.equal(headerRules({ unindexed: true, editions: ["", "/next"] }), "/*\n  X-Robots-Tag: noindex\n");
});

test("an address dropped without a redirect is lost; a redirected one is not", () => {
  const nav = (...addresses: string[]) =>
    `- tab: A\n  groups:\n    - pages:\n${addresses.map((a) => `        - { label: X, page: "telo:x${a}.md", address: ${a} }\n`).join("")}`;
  const before = listedAddresses(nav("/deploy/kubernetes", "/build", "/kept"), "/old: /kept\n");
  const after = listedAddresses(nav("/kept"), "/build: /kept\n/old: /kept\n");
  assert.deepEqual(lostAddresses(before, after), ["/deploy/kubernetes"]);
});

test("a redirect home moves the companion to the home's", () => {
  assert.equal(redirectRules(parseRedirects("/old: /\n"), { candidateOpen: true }), "/old / 301\n/old.md /index.md 301\n");
});

test("a redirect line is refused where it is not an address, hides a page or leads nowhere", () => {
  const problems = redirectProblems(parseRedirects("old: /kept\n/listed: /kept\n/listed#part: /kept\n/gone: /nothing\n"), [
    { listed: new Set(["/kept", "/listed"]), answered: new Set(["/kept", "/listed"]) },
  ]);
  assert.deepEqual(problems.map((p) => [p.line, p.message.split(" ")[0]]), [[1, "old"], [2, "/listed"], [4, "/gone"]]);
});

test("while a candidate is open, a listed page may answer under /next/ alone", async (t) => {
  const output = mkdtempSync(path.join(tmpdir(), "docs-built-"));
  t.after(() => rmSync(output, { recursive: true, force: true }));
  const server = createServer((request, response) => {
    response.statusCode = request.url === "/next/added" ? 200 : 404;
    response.end();
  });
  t.after(() => server.close());
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const origin = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  const failures = async (redirects: string) => {
    writeFileSync(path.join(output, "_redirects"), redirects);
    return (await requestAll(origin, output, new Set(["/added"]))).failures.filter((f) => f.startsWith("/added"));
  };
  assert.deepEqual(await failures(""), []);
  assert.deepEqual(await failures("/next / 302\n"), ["/added answered 404"]);
});
