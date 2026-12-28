// The process a manifest is checked in: what it can see, and what is refused before it starts.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, test } from "node:test";
import { fileURLToPath } from "node:url";
import { parseAllDocuments } from "yaml";

const server = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const root = mkdtempSync(path.join(tmpdir(), "docs-server-check-"));
after(() => rmSync(root, { recursive: true, force: true }));

// A release whose "CLI" reports what its process can reach, as diagnostics.
const release = path.join(root, "data", "telo", "1.0.0");
const cli = path.join(root, "installed", "node_modules", "@telorun", "cli", "bin", "telo.mjs");
mkdirSync(path.join(release, ".telo"), { recursive: true });
mkdirSync(path.dirname(cli), { recursive: true });
writeFileSync(
  cli,
  `import { readFileSync } from "node:fs";
import net from "node:net";
const attempt = (f) => { try { return f(); } catch (error) { return error.code ?? error.message; } };
const seen = {
  env: Object.keys(process.env),
  parent: attempt(() => readFileSync("/proc/" + process.ppid + "/environ", "utf8")),
  host: attempt(() => readFileSync("/etc/hostname", "utf8")),
  network: attempt(() => net.connect(80, "127.0.0.1") && "connected"),
};
console.log(JSON.stringify({ ok: false, diagnostics: [{ severity: "error", code: "SEEN", message: JSON.stringify(seen) }] }));
`,
);
const line = "oci://ghcr.io/telorun/console@0.21.0#sha256-aaaa";
writeFileSync(path.join(release, "check.json"), JSON.stringify({ cli, imports: [line] }));

/** The command `telo.yaml` runs a check with, so what is proven is what the server does. */
function serverCommand(): string[] {
  for (const document of parseAllDocuments(readFileSync(path.join(server, "telo.yaml"), "utf8"), { logLevel: "silent" })) {
    const value = document.toJS();
    if (value.metadata?.name !== "checkManifest") continue;
    const args: string[] = value.steps.find((step: { name: string }) => step.name === "run").inputs.inputs.args;
    return [...args.slice(0, args.indexOf("check/check-manifest.mjs")), path.join(server, "check", "check-manifest.mjs")];
  }
  throw new Error("telo.yaml holds no checkManifest");
}

function run(manifest: string, telo = "1.0.0") {
  const [command, ...args] = serverCommand();
  return spawnSync(command, [...args, "--data", path.join(root, "data"), "--telo", telo], {
    input: manifest,
    encoding: "utf8",
    env: { ...process.env, ANTHROPIC_API_KEY: "sk-ant-secret" },
  });
}

function check(manifest: string) {
  const result = run(manifest);
  assert.equal(result.status, 0, result.stderr);
  return JSON.parse(result.stdout);
}

const application = (rest: string) => `kind: Telo.Application\nmetadata: { name: A, version: 1.0.0 }\n${rest}`;

test("the check has an empty environment, no file beyond its release and no network", () => {
  const verdict = check(application(`imports: { Console: ${line} }\n`));
  const seen = JSON.parse(verdict.diagnostics[0].message);
  assert.deepEqual(seen, {
    env: [],
    parent: "ERR_ACCESS_DENIED",
    host: "ERR_ACCESS_DENIED",
    network: "a manifest is checked with the network off",
  });
});

test("a manifest that reaches past its own text is refused before the check", () => {
  const refused: [string, RegExp][] = [
    [application("imports: { Console: oci://ghcr.io/telorun/console@0.21.0 }\n"), /not an import line/],
    [application("imports: { Acme: ../acme }\n"), /not an import line/],
    [application("imports: { Acme: { source: 'https://acme.example/telo.yaml' } }\n"), /not an import line/],
    [application("---\nkind: Telo.Import\nmetadata: { name: Acme }\nsource: ../acme\n"), /`imports:` map/],
    [application("---\nkind: App.Instance\nmetadata: { name: child }\nsource: https://acme.example/telo.yaml\n"), /not an import line/],
    [application(`imports: { ${Array.from({ length: 13 }, (_, i) => `M${i}: ${line}`).join(", ")} }\n`), /at most 12 modules/],
    [application("include: [/proc/self/environ]\n"), /no `include:`/],
    [application("---\nkind: Telo.Value\nmetadata: { name: v }\nvalue: !include-text /etc/hostname\n"), /no !include-text/],
    ["kind: Telo.Value\nmetadata: { name: v }\nvalue: 1\n", /starts with its Telo.Application/],
    ["kind: [", /does not parse/],
  ];
  for (const [manifest, reason] of refused) {
    const verdict = check(manifest);
    assert.deepEqual(verdict.codes, ["MANIFEST_NOT_CHECKED"]);
    assert.match(verdict.diagnostics[0].message, reason);
  }
});

test("a telo version that is not held is a fault of the server, whatever it spells", () => {
  const result = run(application(""), "../../..");
  assert.equal(result.status, 1);
  assert.match(result.stderr, /holds no telo/);
  assert.equal(result.stdout, "");
});

test("a check removes the scratch directory a killed one left", () => {
  const left = mkdtempSync(path.join(tmpdir(), "telo-check-"));
  const hourAgo = new Date(Date.now() - 3_600_000);
  utimesSync(left, hourAgo, hourAgo);
  check(application(""));
  assert.equal(existsSync(left), false);
});
