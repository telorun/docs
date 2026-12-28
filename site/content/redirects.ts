// `redirects.yaml`: addresses that went away, and where they lead.
import { LineCounter, isMap, isScalar, parseDocument } from "yaml";

import { ADDRESS } from "./navigation.ts";

export interface Redirect {
  to: string;
  line: number;
}

export function parseRedirects(text: string): Map<string, Redirect> {
  const lines = new LineCounter();
  const document = parseDocument(text, { lineCounter: lines });
  if (document.errors.length > 0) throw new Error(`redirects.yaml: ${document.errors[0].message}`);
  const redirects = new Map<string, Redirect>();
  if (document.contents === null) return redirects;
  if (!isMap(document.contents)) throw new Error("redirects.yaml: expected `<address>: <address>` lines");
  for (const { key, value } of document.contents.items) {
    if (!isScalar(key) || !isScalar(value) || typeof key.value !== "string" || typeof value.value !== "string") {
      throw new Error("redirects.yaml: every line is `<address>: <address>`");
    }
    redirects.set(key.value, { to: value.value, line: lines.linePos(key.range![0]).line });
  }
  return redirects;
}

/** Where an address that went away leads now. A line naming the heading wins over the page's line. */
export function redirectOf(redirects: Map<string, Redirect>, address: string, hash: string): string | null {
  const headed = hash ? redirects.get(`${address}${hash}`) : undefined;
  if (headed) return headed.to;
  const plain = redirects.get(address);
  if (!plain) return null;
  return plain.to.includes("#") ? plain.to : `${plain.to}${hash}`;
}

const EXTERNAL = /^https?:/;

/** Follows lines whose left side the edition has no page at, so one redirect leads straight there. */
function destination(redirects: Map<string, Redirect>, to: string, answered: Set<string>): string {
  const seen = new Set<string>();
  let at = to;
  while (!EXTERNAL.test(at)) {
    const [address, hash] = at.split("#");
    const next = answered.has(address) || seen.has(at) ? null : redirectOf(redirects, address, hash ? `#${hash}` : "");
    if (next === null) break;
    seen.add(at);
    at = next;
  }
  return at;
}

/**
 * The lines as one edition applies them. A line whose left side is a page the edition has is left
 * out: the page is there, and the line is for a version without it.
 */
export function redirectsFor(redirects: Map<string, Redirect>, answered: Set<string>): Map<string, Redirect> {
  return new Map(
    [...redirects]
      .filter(([from]) => from.includes("#") || !answered.has(from))
      .map(([from, { to, line }]) => [from, { to: destination(redirects, to, answered), line }]),
  );
}

/**
 * The headings of a page that lead elsewhere. A heading the page still has stays, and so does one
 * whose new page this edition does not have.
 */
export function headingForwards(
  redirects: Map<string, Redirect>,
  address: string,
  headings: Set<string>,
  answered: Set<string>,
): [string, string][] {
  return [...redirects].flatMap(([from, { to }]): [string, string][] => {
    if (!from.startsWith(`${address}#`)) return [];
    const heading = from.slice(address.length + 1);
    if (headings.has(heading) || !(EXTERNAL.test(to) || answered.has(to.split("#")[0]))) return [];
    return [[heading, to]];
  });
}

/** What is wrong with the lines, given the addresses each edition answers at. */
export function redirectProblems(
  redirects: Map<string, Redirect>,
  editions: Set<string>[],
): { line: number; message: string }[] {
  const problems: { line: number; message: string }[] = [];
  for (const [from, { to, line }] of redirects) {
    const report = (message: string) => problems.push({ line, message });
    if (!ADDRESS.test(from.split("#")[0])) report(`${from} is not an address`);
    if (EXTERNAL.test(to)) continue;
    // Without its address a redirect loses what it was written for.
    const leads = editions.some((answered) => {
      const at = destination(redirects, to, answered);
      return EXTERNAL.test(at) || answered.has(at.split("#")[0]);
    });
    if (!leads) report(`${from} leads to ${to}, which is no address of the documentation`);
  }
  return problems;
}
