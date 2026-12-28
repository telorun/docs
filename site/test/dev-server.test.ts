import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createServer, request } from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { setTimeout as wait } from "node:timers/promises";

import { loopbackOnly } from "../scripts/dev-host-guard.ts";
import { redirects } from "../scripts/dev-redirects.ts";
import { createDevSearch } from "../scripts/dev-search.ts";
import { staticFiles } from "../scripts/dev-static-files.ts";

test("the preview serves its own files, and search once it is indexed", { timeout: 60_000 }, async (t) => {
  const root = mkdtempSync(path.join(tmpdir(), "docs-dev-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  mkdirSync(path.join(root, "data", "static"), { recursive: true });
  writeFileSync(path.join(root, "data", "static", "search-names.json"), "[]");
  writeFileSync(path.join(root, "secret.json"), "{}");

  const search = createDevSearch(path.join(root, "search"), () => {});
  const serve = staticFiles({ clientDirectory: path.join(root, "client"), dataDirectory: path.join(root, "data"), search });
  const server = createServer((incoming, response) =>
    serve(incoming, response, () => {
      response.statusCode = 404;
      response.end();
    }),
  );
  t.after(() => server.close());
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as { port: number };
  // The path is sent as written, so it can name a whole URL.
  const status = (target: string) =>
    new Promise<number>((resolve, reject) =>
      request({ port, host: "127.0.0.1", path: target }, (response) => {
        response.resume();
        resolve(response.statusCode!);
      })
        .on("error", reject)
        .end(),
    );

  assert.equal(await status("/search-names.json"), 202);
  assert.equal(await status("http://localhost/../../secret.json"), 404);
  assert.equal(await status("/..%2F..%2Fsecret.json"), 403);

  search.update([
    { base: "", records: [{ type: "page", title: "Acme", page: "Acme", url: "/acme", description: "", text: "acme" }] },
  ]);
  while (search.pending()) {
    assert.equal(search.pending()!.failure, null);
    await wait(100);
  }
  assert.equal(await status("/search-names.json"), 200);
  assert.equal(await status("/pagefind/pagefind.js"), 200);
  assert.ok(existsSync(path.join(root, "search", "pagefind", "pagefind-entry.json")));
});

test("the preview answers only under a loopback name", async (t) => {
  const server = createServer((incoming, response) => loopbackOnly(incoming, response, () => response.end()));
  t.after(() => server.close());
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as { port: number };
  const status = (host: string) =>
    new Promise<number>((resolve, reject) =>
      request({ port, host: "127.0.0.1", path: "/answers", method: "POST", headers: { host, origin: `http://${host}` } }, (response) => {
        response.resume();
        resolve(response.statusCode!);
      })
        .on("error", reject)
        .end(),
    );

  for (const name of ["localhost", "127.0.0.1", "[::1]"]) assert.equal(await status(`${name}:${port}`), 200);
  for (const name of ["rebound.example", "localhost.rebound.example"]) assert.equal(await status(`${name}:${port}`), 403);
});

test("the preview answers the current edition's redirects with the build's status", async (t) => {
  const data = mkdtempSync(path.join(tmpdir(), "docs-dev-"));
  t.after(() => rmSync(data, { recursive: true, force: true }));
  mkdirSync(path.join(data, "static"));
  writeFileSync(path.join(data, "static", "_redirects"), "/old /new#part 301\n/next/old /next/new 301\n");
  const serve = redirects(data);
  const server = createServer((incoming, response) =>
    serve(incoming, response, () => {
      response.statusCode = 404;
      response.end();
    }),
  );
  t.after(() => server.close());
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as { port: number };
  const get = async (address: string) => {
    const response = await fetch(`http://127.0.0.1:${port}${address}`, { redirect: "manual" });
    return [response.status, response.headers.get("location")];
  };
  assert.deepEqual(await get("/old?q=1"), [301, "/new?q=1#part"]);
  assert.deepEqual(await get("/next/old"), [404, null]);
});
