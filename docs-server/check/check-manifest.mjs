// The one way the assistant shows a manifest: `telo check` of the release the reader is on, on a
// scratch directory, in a process with an empty environment, no network and no file but its release's.
// The manifest is read from stdin and the verdict written to stdout as JSON. A manifest that gets no
// verdict from `telo check` carries the one code MANIFEST_NOT_CHECKED; a fault of this server (a
// version it does not hold, a timeout, a crashed check) ends the process with an error instead.
import { spawnSync } from "node:child_process";
import {
  existsSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { isMap, isScalar, parseAllDocuments, visit } from "yaml";

const CHECK_TIMEOUT_MS = 45_000;
const MAX_BYTES = 32 * 1024;
// A check's time and memory grow with what it imports; more than this does not finish in time.
const MAX_IMPORTS = 12;
// Bounds the check process, which then dies alone; the chart's memory limit is sized for it.
const MAX_HEAP_MB = 768;
// Older than any check still running: a killed one left its scratch directory.
const STALE_SCRATCH_MS = 5 * 60_000;
/** Tags that read a file the answer does not show. */
const FILE_TAGS = /^!(include|module-path|native-path)/;
/** A `source:` that leads to another manifest. */
const MANIFEST_REF = /^(oci:\/\/|https?:\/\/|\.|\/)/;

const { values } = parseArgs({ options: { data: { type: "string" }, telo: { type: "string" } } });
const data = realpathSync(values.data);
const manifest = readFileSync(0, "utf8");

function answer(verdict) {
  process.stdout.write(JSON.stringify(verdict));
  process.exit(0);
}

const refused = (message) =>
  answer({ passed: false, codes: ["MANIFEST_NOT_CHECKED"], diagnostics: [{ code: "MANIFEST_NOT_CHECKED", message }] });

function fault(message) {
  process.stderr.write(`${message}\n`);
  process.exit(1);
}

// `values.telo` comes from the reader's page; only a directory the image was built with is used.
let version = values.telo;
if (!/^[0-9A-Za-z.+-]+$/.test(version) || !existsSync(path.join(data, "telo", version, "check.json"))) {
  fault(`this server holds no telo ${version}`);
}
const release = path.join(data, "telo", version);
const { cli, imports } = JSON.parse(readFileSync(path.join(release, "check.json"), "utf8"));

/** Why the manifest is not checked at all, or null. */
function refusal() {
  if (Buffer.byteLength(manifest) > MAX_BYTES) return "The manifest is over 32 KiB.";
  const documents = parseAllDocuments(manifest, { logLevel: "silent" });
  if (!Array.isArray(documents) || documents.length === 0) return "The manifest is empty.";
  const invalid = documents.flatMap((d) => d.errors)[0];
  if (invalid) return `The YAML does not parse: ${invalid.message}`;
  const first = documents[0].get?.("kind");
  if (first !== "Telo.Application" && first !== "Telo.Library") {
    return "A manifest starts with its Telo.Application or Telo.Library document.";
  }
  const allowed = new Set(imports);
  const importRefusal = (source) =>
    allowed.has(source)
      ? null
      : `${JSON.stringify(source)} is not an import line of this release. Copy each import line exactly, ` +
        "integrity pin included, from the kind's page (get_documentation).";
  let found = null;
  let importCount = 0;
  for (const document of documents) {
    if (!isMap(document.contents)) return "Every document is a map.";
    const value = document.toJS({ maxAliasCount: 50 });
    if (value.kind === "Telo.Import") {
      return "Declare imports in the `imports:` map of the first document.";
    }
    if (value.kind === "Telo.Application" || value.kind === "Telo.Library") {
      if (value.include !== undefined) return "An example is one file: no `include:`.";
      const entries = Object.values(value.imports ?? {});
      importCount += entries.length;
      if (importCount > MAX_IMPORTS) return `An example imports at most ${MAX_IMPORTS} modules.`;
      for (const entry of entries) {
        const problem = importRefusal(typeof entry === "string" ? entry : entry?.source);
        if (problem) return problem;
      }
    }
    visit(document, {
      Node(_key, node) {
        if (node.tag && FILE_TAGS.test(node.tag)) {
          found = `An example is one file: no ${node.tag}.`;
          return visit.BREAK;
        }
      },
      Pair(_key, pair) {
        if (isScalar(pair.key) && pair.key.value === "source" && isScalar(pair.value)) {
          const source = pair.value.value;
          if (typeof source === "string" && MANIFEST_REF.test(source) && !allowed.has(source)) {
            found = importRefusal(source);
            return visit.BREAK;
          }
        }
      },
    });
    if (found) return found;
  }
  return null;
}

const problem = refusal();
if (problem) refused(problem);

for (const entry of readdirSync(tmpdir())) {
  if (!entry.startsWith("telo-check-")) continue;
  const old = path.join(tmpdir(), entry);
  const stats = statSync(old, { throwIfNoEntry: false });
  if (stats && Date.now() - stats.mtimeMs > STALE_SCRATCH_MS) rmSync(old, { recursive: true, force: true });
}

// The scratch directory is the only thing written, and it borrows the release's warmed cache.
const scratch = realpathSync(mkdtempSync(path.join(tmpdir(), "telo-check-")));
let result;
try {
  const file = path.join(scratch, "telo.yaml");
  writeFileSync(file, manifest);
  symlinkSync(path.join(release, ".telo"), path.join(scratch, ".telo"));
  const here = path.dirname(fileURLToPath(import.meta.url));
  const installation = path.resolve(path.dirname(realpathSync(cli)), "../../../..");
  result = spawnSync(
    process.execPath,
    [
      `--max-old-space-size=${MAX_HEAP_MB}`,
      "--permission",
      ...[release, installation, here, scratch].map((directory) => `--allow-fs-read=${directory}${path.sep}`),
      "--require",
      path.join(here, "no-network.cjs"),
      cli,
      "check",
      file,
      "-o",
      "json",
      "--no-cache-write",
    ],
    { env: {}, encoding: "utf8", timeout: CHECK_TIMEOUT_MS, maxBuffer: 8 * 1024 * 1024 },
  );
} finally {
  rmSync(scratch, { recursive: true, force: true });
}
if (result.error) fault(`the check did not finish: ${result.error.message}`);

let report;
try {
  report = JSON.parse(result.stdout);
} catch {
  fault(`telo check exited ${result.status ?? result.signal} without a report:\n${result.stderr}`);
}
const errors = report.diagnostics.filter((d) => d.severity === "error");
const passed = report.ok === true && errors.length === 0;
const codes = [...new Set(errors.map((d) => d.code))];
answer({
  passed,
  // A failed report that names no error still withholds the manifest, so it has a code.
  codes: passed || codes.length > 0 ? codes : ["MANIFEST_NOT_CHECKED"],
  diagnostics: errors
    .slice(0, 20)
    .map((d) => ({ code: d.code, line: d.line, message: d.message.replaceAll(scratch, ".") })),
});
