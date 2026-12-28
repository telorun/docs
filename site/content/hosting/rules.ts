// Cloudflare's `_redirects` and `_headers`, and the limits it holds them to.
import type { Redirect } from "../redirects.ts";

export const LIMITS = { staticRedirects: 2000, dynamicRedirects: 100, headerRules: 100, line: 1000 };

const dynamic = (from: string) => from.includes("*") || from.includes("/:");

/** `.md` beside a page's address, so a companion moves with its page; the home's is `/index.md`. */
const companion = (address: string) => (address === "/" ? "/index.md" : `${address}.md`);

export function redirectRules(redirects: Map<string, Redirect>, options: { candidateOpen: boolean }): string {
  const rules: [string, string, number][] = [];
  for (const [from, { to }] of redirects) {
    // A server never sees a heading: the page left at the address forwards it.
    if (from.includes("#")) continue;
    rules.push([from, to, 301]);
    if (!/^https?:/.test(to)) rules.push([companion(from), companion(to.split("#")[0]), 301]);
  }
  if (!options.candidateOpen) {
    // Temporary: the next candidate brings the address back.
    rules.push(["/next", "/", 302], ["/next/*", "/:splat", 302]);
  }
  const lines = rules.map((rule) => rule.join(" "));
  const counts = { static: 0, dynamic: 0 };
  for (const [from] of rules) counts[dynamic(from) ? "dynamic" : "static"]++;
  if (counts.static > LIMITS.staticRedirects) {
    throw new Error(`${counts.static} static redirects: Cloudflare takes ${LIMITS.staticRedirects}`);
  }
  if (counts.dynamic > LIMITS.dynamicRedirects) {
    throw new Error(`${counts.dynamic} dynamic redirects: Cloudflare takes ${LIMITS.dynamicRedirects}`);
  }
  const long = lines.find((line) => line.length > LIMITS.line);
  if (long) throw new Error(`a redirect longer than ${LIMITS.line} characters: ${long}`);
  return `${lines.join("\n")}\n`;
}

export function headerRules(options: { unindexed: boolean; editions: string[] }): string {
  const rules: [string, string][] = options.unindexed
    ? [["/*", "X-Robots-Tag: noindex"]]
    : [
        ["/*.md", "X-Robots-Tag: noindex"],
        ...options.editions.flatMap((base): [string, string][] => [
          [`${base}/llms.txt`, "X-Robots-Tag: noindex"],
          [`${base}/llms-full.txt`, "X-Robots-Tag: noindex"],
        ]),
      ];
  if (rules.length > LIMITS.headerRules) {
    throw new Error(`${rules.length} header rules: Cloudflare takes ${LIMITS.headerRules}`);
  }
  return `${rules.map(([path, header]) => `${path}\n  ${header}`).join("\n")}\n`;
}
