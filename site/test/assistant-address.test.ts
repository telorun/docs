import assert from "node:assert/strict";
import { test } from "node:test";

import { assistantAddress } from "../content/assistant-address.ts";

test("a build asks the published assistant unless told otherwise, and an empty setting hides Ask", () => {
  assert.equal(assistantAddress(undefined, "build"), "https://ask.telo.run");
  assert.equal(assistantAddress("http://127.0.0.1:8080/", "build"), "http://127.0.0.1:8080");
  assert.equal(assistantAddress("", "build"), null);
  assert.throws(() => assistantAddress("ask.telo.run", "build"), /ASK_URL must be an http or https address/);
});

test("dev shows Ask only when told a server, and asks it through itself", () => {
  assert.equal(assistantAddress(undefined, "dev"), null);
  assert.equal(assistantAddress("", "dev"), null);
  assert.equal(assistantAddress("https://ask.acme.example", "dev"), "");
  assert.equal(assistantAddress("http://localhost:8080", "dev"), "");
  assert.throws(() => assistantAddress("ask.acme.example", "dev"), /ASK_URL must be an http or https address/);
});
