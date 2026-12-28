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

/** What is wrong with the lines, given the pages each edition lists and the addresses it answers at. */
export function redirectProblems(
  redirects: Map<string, Redirect>,
  editions: { listed: Set<string>; answered: Set<string> }[],
): { line: number; message: string }[] {
  const problems: { line: number; message: string }[] = [];
  for (const [from, { to, line }] of redirects) {
    const report = (message: string) => problems.push({ line, message });
    if (!ADDRESS.test(from.split("#")[0])) report(`${from} is not an address`);
    // A line naming a heading only forwards it, from the page that stays at the address.
    if (!from.includes("#") && editions.some(({ listed }) => listed.has(from))) {
      report(`${from} is a listed address, and the redirect would hide its page`);
    }
    if (/^https?:/.test(to)) continue;
    // Without its address a redirect loses what it was written for.
    if (!editions.some(({ answered }) => answered.has(to.split("#")[0]))) {
      report(`${from} leads to ${to}, which is no address of the documentation`);
    }
  }
  return problems;
}
