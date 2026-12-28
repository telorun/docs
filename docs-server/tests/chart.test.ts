// The chart refuses to render without what only the operator knows.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const chart = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "chart");

function helm(...args: string[]) {
  const result = spawnSync("helm", args, { encoding: "utf8" });
  if (result.error) throw result.error;
  return result;
}

const secret = "model.apiKey.existingSecret.name=docs-server";

test("the chart lints and renders with the Secret's name and the proxy count", () => {
  const lint = helm("lint", chart, "--set", secret, "--set", "trustedProxyHops=2");
  assert.equal(lint.status, 0, lint.stdout + lint.stderr);
  const rendered = helm("template", "docs-server", chart, "--set", secret, "--set", "trustedProxyHops=0");
  assert.equal(rendered.status, 0, rendered.stderr);
  assert.match(rendered.stdout, /name: TRUSTED_PROXY_HOPS\s+value: "0"/);
  assert.doesNotMatch(rendered.stdout, /replicas: [^1]/);
});

test("each required value is named when it is missing", () => {
  const without = (setting: string) => {
    const result = helm("template", "docs-server", chart, "--set", setting);
    assert.notEqual(result.status, 0);
    return result.stderr;
  };
  assert.match(without(secret), /trustedProxyHops is required: how many proxies stand in front of the assistant \(0 when none does\)/);
  assert.match(without("trustedProxyHops=2"), /model\.apiKey\.existingSecret\.name is required/);
});
