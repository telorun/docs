import assert from "node:assert/strict";
import test from "node:test";

import { orderHits } from "../app/search-order.ts";
import { exactNames, type SearchRecord } from "../content/search/records.ts";

const record = (type: SearchRecord["type"], title: string, url: string, kind?: string): SearchRecord => ({
  type,
  title,
  page: "",
  url,
  description: "",
  text: "",
  ...(kind ? { kind: { id: title, module: kind, ref: "", version: "", import: "", fields: [] } } : {}),
});

const names = exactNames(
  [
    record("code", "ACME_BROKEN", "/codes#ACME_BROKEN"),
    record("command", "telo release", "/cli#release"),
    record("kind", "HttpThing.Api", "/library#HttpThing.Api", "http-thing"),
    record("section", "Api", "/guide#api"),
  ],
  new Map([["http-thing", "Http"]]),
);
const found = [
  { url: "/guide#api", title: "Api", type: "section", excerpt: "" },
  { url: "/codes#ACME_BROKEN", title: "ACME_BROKEN", type: "code", excerpt: "" },
];
const urls = (query: string) => orderHits(query, names, found).map((hit) => hit.url);

test("a code, a kind by either name and a command each come first, listed once", () => {
  assert.deepEqual(urls(" acme_broken "), ["/codes#ACME_BROKEN", "/guide#api"]);
  assert.equal(urls("Http.Api")[0], "/library#HttpThing.Api");
  assert.equal(urls("HttpThing.Api")[0], "/library#HttpThing.Api");
  assert.equal(urls("telo release")[0], "/cli#release");
  // A subcommand with no entry of its own leads to the command holding it.
  assert.equal(urls("telo release add")[0], "/cli#release");
});

test("ordinary words keep the index's own order", () => {
  assert.deepEqual(urls("api"), ["/guide#api", "/codes#ACME_BROKEN"]);
});
