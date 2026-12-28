import assert from "node:assert/strict";
import test from "node:test";

import { previewRelease } from "../content/next-release.ts";
import { parsePins, selectSources } from "../content/sources.ts";

const pins = parsePins("telo: { current: 1.2.0 }\nplatform: { studio-server: 0.3.0 }\n");
const select = (mode: "dev" | "build", overrides: string[], present: string[]) =>
  selectSources({
    mode,
    overrides,
    pins,
    repositoryRoot: "/work/docs",
    workingDirectory: "/work/telo",
    isDirectory: (directory) => present.includes(directory),
  });

test("dev takes --source, else the checkout beside the repository, else the pin", () => {
  assert.deepEqual(select("dev", ["telo=."], ["/work/telo"]), {
    telo: { kind: "directory", directory: "/work/telo" },
    platform: { kind: "pin", version: "0.3.0" },
  });
  assert.deepEqual(select("dev", [], ["/work/platform"]).platform, { kind: "directory", directory: "/work/platform" });
});

test("build reads the pins unless --source names a directory", () => {
  assert.deepEqual(select("build", [], ["/work/telo", "/work/platform"]), {
    telo: { kind: "pin", version: "1.2.0" },
    platform: { kind: "pin", version: "0.3.0" },
  });
});

test("an unknown source or a missing directory is refused", () => {
  assert.throws(() => select("build", ["hub=/x"], ["/x"]), /--source takes/);
  assert.throws(() => select("build", ["telo=/x"], []), /is not a directory/);
});

test("/next/ is built only for a candidate of a later version", () => {
  assert.equal(previewRelease("1.2.0", "1.3.0-rc.1"), "1.3.0");
  assert.equal(previewRelease("1.2.0", "1.2.0-rc.3"), null);
  assert.equal(previewRelease("1.2.0", "1.3.0"), null);
  assert.equal(previewRelease("1.2.0", undefined), null);
});
