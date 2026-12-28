import assert from "node:assert/strict";
import test from "node:test";

import { platformPrograms } from "../content/platform-programs.ts";

test("a program the ledger holds no version of is named, not printed", () => {
  assert.deepEqual(platformPrograms("units:\n  apps/studio: { version: 1.2.0 }\n"), {
    programs: ["Studio 1.2.0"],
    missing: ["apps/control-plane", "apps/studio-server"],
  });
});
