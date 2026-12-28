import assert from "node:assert/strict";
import { test } from "node:test";

import { unified } from "unified";
import remarkGfm from "remark-gfm";
import remarkParse from "remark-parse";

import { isUncheckedManifest } from "../app/client/answer-prose-text.ts";
import { draftAbout, historyToSend, manifestName, readAnswer, type AskMessage } from "../app/client/ask-stream.ts";

const bodyOf = (...chunks: string[]) =>
  new ReadableStream<Uint8Array>({
    start(controller) {
      for (const chunk of chunks) controller.enqueue(new TextEncoder().encode(chunk));
      controller.close();
    },
  });

async function events(...chunks: string[]) {
  const out = [];
  for await (const event of readAnswer(bodyOf(...chunks))) out.push(event);
  return out;
}

test("an answer's events are read across chunk boundaries", async () => {
  const wire =
    'event: text-delta\ndata: {"text":"Hi"}\n\nevent: manifest-withheld\ndata: {"codes":["A"]}\n\nevent: done\ndata: {}\n\n';
  assert.deepEqual(await events(wire.slice(0, 17), wire.slice(17)), [
    { kind: "text", text: "Hi" },
    { kind: "withheld", codes: ["A"] },
    { kind: "done" },
  ]);
});

test("a connection that closes without done or error is an error", async () => {
  assert.deepEqual(await events('event: text-delta\ndata: {"text":"Half"}\n\n'), [
    { kind: "text", text: "Half" },
    { kind: "trouble", message: "The assistant is unavailable. Search still works." },
  ]);
});

test("history is the newest ten messages, fewer when they are too large to send", () => {
  const message = (index: number, size = 1): AskMessage => ({
    role: index % 2 ? "assistant" : "user",
    content: `${index}${"x".repeat(size)}`,
  });
  assert.deepEqual(historyToSend(Array.from({ length: 14 }, (_, i) => message(i))).map((m) => m.content.slice(0, 2)), [
    "4x", "5x", "6x", "7x", "8x", "9x", "10", "11", "12", "13",
  ]);
  assert.equal(historyToSend(Array.from({ length: 10 }, (_, i) => message(i, 8000))).length, 2);
});

test("a delta holding line separators, and CR LF endings, are read", async () => {
  const text = "one\u2028two\u2029three";
  const wire = `event: text-delta\r\ndata: ${JSON.stringify({ text })}\r\n\r\nevent: done\r\ndata: {}\r\n\r\n`;
  assert.deepEqual(await events(wire.slice(0, 22), wire.slice(22)), [{ kind: "text", text }, { kind: "done" }]);
});

test("a manifest's button drafts the question with its name, within what a question holds", () => {
  assert.equal(manifestName("# hello\nkind: Telo.Application\nmetadata: { name: Hello, version: 1.0.0 }\n"), "Hello");
  assert.equal(manifestName("kind: Telo.Library\nmetadata:\n  version: 1.0.0\n  name: shop\n---\nkind: A.B\n"), "shop");
  assert.equal(draftAbout("Hello", ""), "About the manifest Hello: ");
  assert.equal(draftAbout("Other", "About the manifest Hello: why?"), "About the manifest Other: why?");
  assert.equal(draftAbout("Hello", "x".repeat(2000)).length, 2000);
});

test("a manifest written into prose is told apart, however it is written", () => {
  const blocks = (markdown: string) =>
    unified().use(remarkParse).use(remarkGfm).parse(markdown).children.map(isUncheckedManifest);
  assert.deepEqual(blocks("```bash\ncat <<EOF > telo.yaml\nkind: Telo.Application\nEOF\n```"), [true]);
  assert.deepEqual(blocks("Write this:\nkind: Telo.Library\nmetadata: { name: a }"), [true]);
  assert.deepEqual(blocks("A `Telo.Application` is the kind: Telo.Application you run."), [false]);
  assert.deepEqual(blocks("Run telo run <path> to start.\n\n<path>\n\n```bash\ntelo ./a.yaml\n```"), [false, false, false]);
});
