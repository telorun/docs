// The redirects a build writes for the current edition, answered by `dev` with the same status.
import { readFileSync } from "node:fs";
import type { IncomingMessage, ServerResponse } from "node:http";
import path from "node:path";

import { parseRedirectRules } from "../content/hosting/rules.ts";

const OTHER_EDITION = /^\/next(\/|$)/;

export function redirects(dataDirectory: string) {
  const file = path.join(dataDirectory, "static", "_redirects");
  return (request: IncomingMessage, response: ServerResponse, next: (error?: unknown) => void): void => {
    const { pathname, search } = new URL(request.url ?? "/", "http://localhost");
    let text: string;
    try {
      text = readFileSync(file, "utf8");
    } catch (error) {
      // No build has succeeded yet: there is nothing to redirect.
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return next();
      return next(error);
    }
    const rule = parseRedirectRules(text).find((r) => r.from === pathname && !OTHER_EDITION.test(r.from));
    if (!rule) return next();
    const target = new URL(rule.to, "http://localhost");
    if (!target.search) target.search = search;
    response.statusCode = rule.status;
    response.setHeader("location", /^https?:/.test(rule.to) ? target.href : `${target.pathname}${target.search}${target.hash}`);
    response.setHeader("cache-control", "no-store");
    response.end();
  };
}
