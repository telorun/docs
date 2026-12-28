// Asks every fixed question of a running docs-server and holds each answer's links to what the
// question names. It spends the server's model budget and its daily question count.
//
//   node questions/run.mjs [--server http://127.0.0.1:8080] [--telo <version>]
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { parse } from "yaml";

const here = path.dirname(fileURLToPath(import.meta.url));
const { values } = parseArgs({
  options: {
    server: { type: "string", default: "http://127.0.0.1:8080" },
    telo: { type: "string" },
  },
});
const telo = values.telo ?? parse(readFileSync(path.join(here, "..", "..", "sources.yaml"), "utf8")).telo.current;
const ORIGIN = "https://docs.telo.run";

async function ask({ question, page }) {
  const response = await fetch(`${values.server}/answers`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ question, history: [], page, telo }),
  });
  const body = await response.text();
  if (!response.ok) throw new Error(`${response.status} ${body}`);
  const events = body
    .split("\n\n")
    .filter(Boolean)
    .map((frame) => ({
      // Not `.`: a delta may hold U+2028 or U+2029.
      event: /^event: ([^\n]*)$/m.exec(frame)?.[1],
      data: JSON.parse(/^data: ([^\n]*)$/m.exec(frame)?.[1] ?? "null"),
    }));
  if (events.at(-1)?.event !== "done") throw new Error(`the answer ended with ${events.at(-1)?.event ?? "nothing"}`);
  return events;
}

let failed = 0;
for (const entry of parse(readFileSync(path.join(here, "questions.yaml"), "utf8"))) {
  let problem = null;
  let detail = "";
  try {
    const events = await ask(entry);
    const links = events.find((e) => e.event === "sources").data.sources.map((s) => s.url.slice(ORIGIN.length));
    detail = links.join(" ");
    if (entry.links === "none") {
      if (links.length > 0) problem = "linked, though the documentation does not answer it";
    } else if (
      // A page named without a heading is met by any of its sections.
      !links.some((link) => entry.links.some((wanted) => link === wanted || link.startsWith(`${wanted}#`)))
    ) {
      problem = `no link to ${entry.links.join(" or ")}`;
    }
    const withheld = events.find((e) => e.event === "manifest-withheld");
    if (withheld) detail += `  (manifest withheld: ${withheld.data.codes.join(", ")})`;
  } catch (error) {
    problem = error.message;
  }
  if (problem) failed += 1;
  console.log(`${problem ? "FAIL" : "ok  "} ${entry.question}${problem ? `: ${problem}` : ""}${detail ? `\n       ${detail}` : ""}`);
}
console.log(failed === 0 ? "every question passed" : `${failed} failed`);
process.exit(failed === 0 ? 0 : 1);
