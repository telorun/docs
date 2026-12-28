// Builds `data/` from the last site build's records, as the image build does.
import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const server = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const repository = path.dirname(server);
const result = spawnSync(
  process.execPath,
  [
    path.join(server, "index", "build.mjs"),
    "--records", path.join(repository, ".cache", "site-data", "records"),
    "--redirects", path.join(repository, "redirects.yaml"),
    "--out", path.join(server, "data"),
    ...process.argv.slice(2),
  ],
  { stdio: "inherit" },
);
process.exit(result.status ?? 1);
