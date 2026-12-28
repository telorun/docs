import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";

import { listedAddresses, lostAddresses } from "../content/hosting/addresses.ts";
import { requestAll } from "../content/hosting/requests.ts";
import { headerRules, redirectRules } from "../content/hosting/rules.ts";
import { headingForwards, parseRedirects, redirectProblems, redirectsFor } from "../content/redirects.ts";

const redirects = parseRedirects(`
/old: /new
/release/modules#signing: /release/signing
/moved: /new#part
/away: https://example.test/page
`);

const current = (lines: ReturnType<typeof parseRedirects>) => ({ base: "", redirects: lines, answered: new Set<string>() });
const candidate = (lines: ReturnType<typeof parseRedirects>, ...answered: string[]) => ({
  base: "/next",
  redirects: lines,
  answered: new Set(answered),
});

test("a line applying in the candidate alone is written under /next/, where it leads somewhere", () => {
  const lines = parseRedirects("/build/logging-basics: /build/logging\n");
  const present = new Set(["/build/logging-basics", "/build/logging"]);
  const lacking = new Set(["/build/logging"]);
  assert.equal(
    redirectRules([
      { base: "", redirects: redirectsFor(lines, present), answered: present },
      { base: "/next", redirects: redirectsFor(lines, lacking), answered: lacking },
    ]),
    "/next/build/logging-basics /next/build/logging 301\n/next/build/logging-basics.md /next/build/logging.md 301\n",
  );
  const others = parseRedirects("/old: /\n/away: https://example.test/page\n/gone: /nowhere\n");
  assert.equal(
    redirectRules([current(new Map()), candidate(others, "/")]),
    "/next/old /next 301\n/next/old.md /next/index.md 301\n/next/away https://example.test/page 301\n",
  );
});

test("redirects: companions move with their page, a heading is left to the page", () => {
  assert.equal(
    redirectRules([current(redirects), candidate(new Map())]),
    "/old /new 301\n/old.md /new.md 301\n/moved /new#part 301\n/moved.md /new.md 301\n/away https://example.test/page 301\n",
  );
});

test("with no candidate open, /next/ answers temporarily with the current page", () => {
  assert.match(redirectRules([current(new Map())]), /^\/next \/ 302\n\/next\/\* \/:splat 302\n$/);
});

test("redirects beyond Cloudflare's limits are refused", () => {
  const many = new Map(Array.from({ length: 1001 }, (_, i) => [`/a${i}`, { to: "/b", line: i }]));
  assert.throws(() => redirectRules([current(many), candidate(new Map())]), /2002 static redirects: Cloudflare takes 2000/);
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
  const home = parseRedirects("/old: /\n");
  assert.equal(redirectRules([current(home), candidate(new Map())]), "/old / 301\n/old.md /index.md 301\n");
});

test("a redirect line is refused where it is not an address or leads nowhere", () => {
  const problems = redirectProblems(parseRedirects("old: /kept\n/gone: /nothing\n/round: /trip\n/trip: /round\n"), [
    new Set(["/kept"]),
  ]);
  assert.deepEqual(problems.map((p) => [p.line, p.message.split(" ")[0]]), [[1, "old"], [2, "/gone"], [3, "/round"], [4, "/trip"]]);
});

test("a line on a page's address applies only without the page, and leads straight to a page", () => {
  const moved = parseRedirects("/learn/basics: /build/basics\n/build/basics: /build/logging\n");
  const applied = (...answered: string[]) =>
    [...redirectsFor(moved, new Set(answered))].map(([from, { to }]) => `${from} ${to}`);
  assert.deepEqual(applied("/build/basics", "/build/logging"), ["/learn/basics /build/basics"]);
  assert.deepEqual(applied("/build/logging"), ["/learn/basics /build/logging", "/build/basics /build/logging"]);
  assert.deepEqual(redirectProblems(moved, [new Set(["/build/logging"])]), []);
});

test("a chain is collapsed through the line naming its heading", () => {
  const lines = parseRedirects("/x: /gone#h\n/gone: /p\n/gone#h: /q\n");
  assert.equal(redirectsFor(lines, new Set(["/p", "/q"])).get("/x")!.to, "/q");
});

test("a heading forwards only from a page lacking it, to a page the version has", () => {
  const lines = parseRedirects("/release#kept: /release/a\n/release#gone: /release/a#gone\n/release#later: /release/b\n");
  assert.deepEqual(headingForwards(lines, "/release", new Set(["kept"]), new Set(["/release", "/release/a"])), [
    ["gone", "/release/a#gone"],
  ]);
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
