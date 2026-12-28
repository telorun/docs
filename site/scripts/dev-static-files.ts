// What `dev` serves beside the rendered pages: the build's static files, the pages' scripts and the
// search index.
import { createReadStream, statSync } from "node:fs";
import type { IncomingMessage, ServerResponse } from "node:http";
import path from "node:path";

import type { DevSearch } from "./dev-search.ts";

const TYPES: Record<string, string> = {
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".md": "text/markdown; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
  ".xml": "application/xml; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
};

const SEARCH_INDEX = /^((?:\/next)?\/pagefind\/.+)$/;
/** The panel asks for this first, so it answers for whether the index can be searched. */
const SEARCH_NAMES = /^(?:\/next)?\/search-names\.json$/;

export function staticFiles(options: { clientDirectory: string; dataDirectory: string; search: DevSearch }) {
  return (request: IncomingMessage, response: ServerResponse, next: (error?: unknown) => void): void => {
    // A request may name a whole URL, so only its path is read.
    const address = decodeURIComponent(new URL(request.url ?? "/", "http://localhost").pathname);
    const pending = SEARCH_NAMES.test(address) ? options.search.pending() : null;
    if (pending) {
      // 202 while the index is being made: the panel waits and asks again.
      response.statusCode = pending.failure === null ? 202 : 500;
      response.setHeader("content-type", TYPES[".txt"]);
      response.end(pending.failure ?? "indexing");
      return;
    }
    const index = SEARCH_INDEX.exec(address);
    const [root, relative] = index
      ? [options.search.directory, index[1]]
      : address.startsWith("/client/")
        ? [options.clientDirectory, address.slice("/client/".length)]
        : [path.join(options.dataDirectory, "static"), address];
    const type = TYPES[path.extname(address)] ?? (index ? "application/octet-stream" : undefined);
    if (!type) return next();
    const file = path.resolve(root, `./${relative}`);
    if (!file.startsWith(`${path.resolve(root)}${path.sep}`)) {
      response.statusCode = 403;
      response.end();
      return;
    }
    if (!statSync(file, { throwIfNoEntry: false })?.isFile()) return next();
    response.setHeader("content-type", type);
    response.setHeader("cache-control", "no-store");
    createReadStream(file).on("error", next).pipe(response);
  };
}
