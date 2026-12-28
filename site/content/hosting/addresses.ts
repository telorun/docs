// Which addresses the documentation answers for, and which of an earlier tree's are gone.
import { parseNavigation } from "../navigation.ts";
import { parseRedirects } from "../redirects.ts";

export function listedAddresses(navigation: string, redirects: string): Set<string> {
  const pages = parseNavigation(navigation).flatMap((tab) => [
    ...(tab.index ? [tab.index] : []),
    ...tab.groups.flatMap((group) => group.pages),
  ]);
  return new Set(["/", ...pages.map((page) => page.address), ...parseRedirects(redirects).keys()]);
}

export function lostAddresses(before: Set<string>, after: Set<string>): string[] {
  return [...before].filter((address) => !after.has(address)).sort();
}

export const lostMessage = (address: string) =>
  `${address} answered on main and has no page or redirect now. Restore it in navigation.yaml or add it to redirects.yaml`;
