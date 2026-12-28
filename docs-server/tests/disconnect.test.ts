// A reader who leaves stops the model call: the server is run against a provider that never ends its
// answer, so only the server can close that connection.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import path from "node:path";
import { after, test } from "node:test";
import { fileURLToPath } from "node:url";
import { DatabaseSync } from "node:sqlite";

const server = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const data = path.join(server, ".test", "data");
// The telo version of the fixture index, as `run.mjs` names it.
const telo = process.env.DOCS_TEST_TELO;
assert.ok(telo, "DOCS_TEST_TELO is not set: run these tests with tests/run.mjs");

async function freePort(): Promise<number> {
  const probe = createServer().listen(0, "127.0.0.1");
  await once(probe, "listening");
  const { port } = probe.address() as AddressInfo;
  probe.close();
  return port;
}

function currentCli(): string {
  const index = new DatabaseSync(path.join(data, "index.sqlite"), { readOnly: true });
  const { telo } = index.prepare("SELECT telo FROM editions WHERE current = 1").get() as { telo: string };
  index.close();
  return JSON.parse(readFileSync(path.join(data, "telo", telo, "check.json"), "utf8")).cli;
}

const event = (value: { type: string }) => `event: ${value.type}\ndata: ${JSON.stringify(value)}\n\n`;

test("a reader who disconnects cancels the provider call", { timeout: 120_000 }, async () => {
  const closed = Promise.withResolvers<void>();
  const provider = createServer((request, response) => {
    request.resume();
    response.on("close", () => closed.resolve());
    response.writeHead(200, { "content-type": "text/event-stream" });
    response.write(
      event({ type: "message_start", message: { usage: { input_tokens: 1, output_tokens: 1 } } } as never) +
        event({ type: "content_block_start", index: 0, content_block: { type: "text", text: "" } } as never) +
        event({ type: "content_block_delta", index: 0, delta: { type: "text_delta", text: "Half" } } as never),
    );
  }).listen(0, "127.0.0.1");
  await once(provider, "listening");

  const port = await freePort();
  const child = spawn(process.execPath, [currentCli(), "telo.yaml"], {
    cwd: server,
    stdio: ["ignore", "pipe", "pipe"],
    env: {
      ...process.env,
      DATA_DIR: data,
      PORT: String(port),
      ANTHROPIC_API_KEY: "unused",
      MODEL_ENDPOINT: `http://127.0.0.1:${(provider.address() as AddressInfo).port}/v1`,
    },
  });
  const listening = Promise.withResolvers<void>();
  let output = "";
  for (const stream of [child.stdout, child.stderr]) {
    stream.on("data", (chunk) => {
      output += chunk;
      if (output.includes("http.server.started")) listening.resolve();
    });
  }
  after(() => {
    child.kill();
    provider.closeAllConnections();
    provider.close();
  });
  child.on("exit", (code) => listening.reject(new Error(`the server exited ${code}:\n${output}`)));
  await listening.promise;

  const reader = new AbortController();
  const response = await fetch(`http://127.0.0.1:${port}/answers`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ question: "anything", history: [], page: "/", telo }),
    signal: reader.signal,
  });
  const chunks = response.body!.getReader();
  const first = await chunks.read();
  assert.match(new TextDecoder().decode(first.value), /text-delta/);
  reader.abort();
  await closed.promise;
});
