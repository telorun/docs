// Runs docs-server from `data/`, with the telo CLI of the release it holds.
import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";

const server = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const data = path.join(server, "data");
const index = new DatabaseSync(path.join(data, "index.sqlite"), { readOnly: true });
const { telo } = index.prepare("SELECT telo FROM editions WHERE current = 1").get();
index.close();
const { cli } = JSON.parse(readFileSync(path.join(data, "telo", telo, "check.json"), "utf8"));

const child = spawn(process.execPath, [cli, ...process.argv.slice(2), "telo.yaml"], { cwd: server, stdio: "inherit" });
for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => child.kill(signal));
child.on("exit", (code, signal) => process.exit(code ?? (signal ? 1 : 0)));
