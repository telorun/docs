// What a link written in a page becomes on the site.
import path from "node:path";

import { redirectOf, type Redirect } from "./redirects.ts";
import { pageKey } from "./navigation.ts";
import { SOURCE_NAMES, SOURCE_REPOSITORIES, type SourceName } from "./sources.ts";

export interface LinkSource {
  files: Set<string>;
  directories: Set<string>;
  /** The release tag or branch the source's files are linked at on GitHub. */
  tag: string;
  version: string;
}

export interface LinkContext {
  sources: Record<SourceName, LinkSource>;
  /** `<source>:<file>` to address. */
  byPage: Map<string, string>;
  /** `<source>:<file>` of a moved page's other path, to its address. */
  moved: Map<string, string>;
  /** Every path the site answers at, unprefixed. */
  addresses: Set<string>;
  redirects: Map<string, Redirect>;
  /** `""`, or `/next`. */
  base: string;
}

export type LinkTarget =
  /** An address of this site, with its hash. */
  | { kind: "page"; address: string; hash: string }
  /** A file of a source the site serves itself (an image). */
  | { kind: "asset"; source: SourceName; file: string }
  | { kind: "external"; url: string }
  | { kind: "broken"; message: string };

const SCHEME = /^[a-z][a-z0-9+.-]*:/i;
const REPOSITORY_LINK = /^https:\/\/github\.com\/telorun\/(telo|platform)\/(?:blob|tree)\/main\/([^?#]*)(\?[^#]*)?(#.*)?$/;

export function addressWithBase(base: string, address: string): string {
  return base && address === "/" ? base : `${base}${address}`;
}

/** A percent-encoded part of a link, or null when its encoding is malformed. */
export function decodeLinkPart(text: string, decode: (text: string) => string = decodeURIComponent): string | null {
  try {
    return decode(text);
  } catch (error) {
    if (error instanceof URIError) return null;
    throw error;
  }
}

export const invalidLink = (href: string) => `${href} is not a valid link`;

function split(href: string): { target: string; suffix: string; hash: string } {
  const cut = href.search(/[?#]/);
  const hashAt = href.indexOf("#");
  return {
    target: cut < 0 ? href : href.slice(0, cut),
    suffix: cut < 0 ? "" : href.slice(cut),
    hash: hashAt < 0 ? "" : href.slice(hashAt),
  };
}

function repositoryUrl(context: LinkContext, source: SourceName, file: string, image: boolean): string | null {
  const { files, directories, tag } = context.sources[source];
  const kind = files.has(file) ? (image ? "raw" : "blob") : directories.has(file) ? "tree" : null;
  if (!kind) return null;
  const rest = file ? `/${encodeURI(file)}` : "";
  return `${SOURCE_REPOSITORIES[source].url}/${kind}/${tag}${rest}`;
}

/** A source file's page address, or a directory's README page. */
function addressOfFile(context: LinkContext, source: SourceName, file: string): string | undefined {
  const own = context.byPage.get(pageKey(source, file));
  if (own !== undefined || !context.sources[source].directories.has(file)) return own;
  return context.byPage.get(pageKey(source, file ? `${file}/README.md` : "README.md"));
}

function toFile(
  context: LinkContext,
  source: SourceName,
  file: string,
  { suffix, hash }: { suffix: string; hash: string },
  written: string,
): LinkTarget {
  const address = addressOfFile(context, source, file);
  if (address !== undefined) return { kind: "page", address, hash };
  const url = repositoryUrl(context, source, file, false);
  if (url) return { kind: "external", url: `${url}${suffix}` };
  // The other repository may still link a page at the path it had before this version moved it.
  const elsewhere = context.moved.get(pageKey(source, file));
  if (elsewhere !== undefined) return { kind: "page", address: elsewhere, hash };
  return { kind: "broken", message: `${written} does not exist in ${source} ${context.sources[source].version}` };
}

export function resolveLink(
  href: string,
  from: { source: SourceName; file: string },
  context: LinkContext,
  image = false,
): LinkTarget {
  const repository = REPOSITORY_LINK.exec(href);
  if (repository) {
    const [, name, file, query = "", hash = ""] = repository;
    const source = SOURCE_NAMES.find((candidate) => candidate === name)!;
    const decoded = decodeLinkPart(file, decodeURI);
    if (decoded === null || decodeLinkPart(hash) === null) return { kind: "broken", message: invalidLink(href) };
    return toFile(context, source, decoded.replace(/\/$/, ""), { suffix: query + hash, hash }, href);
  }
  if (SCHEME.test(href) || href.startsWith("//")) return { kind: "external", url: href };
  const parts = split(href);
  if (!parts.target) return { kind: "external", url: href };
  const target = decodeLinkPart(parts.target, decodeURI);
  if (target === null || decodeLinkPart(parts.hash) === null) return { kind: "broken", message: invalidLink(href) };

  if (target.startsWith("/")) {
    const address = target.length > 1 ? target.replace(/\/$/, "") : target;
    if (context.addresses.has(address)) return { kind: "page", address, hash: parts.hash };
    const moved = redirectOf(context.redirects, address, parts.hash);
    if (moved) {
      if (SCHEME.test(moved)) return { kind: "external", url: moved };
      const { target: to, hash } = split(moved);
      if (context.addresses.has(to)) return { kind: "page", address: to, hash };
    }
    return { kind: "broken", message: `${href} is no address of the documentation` };
  }

  const file = path.posix.normalize(path.posix.join(path.posix.dirname(from.file), target)).replace(/\/$/, "");
  if (file === ".." || file.startsWith("../")) return { kind: "broken", message: `${href} leaves the repository` };
  const inTree = file === "." ? "" : file;
  if (image) {
    if (context.sources[from.source].files.has(inTree)) return { kind: "asset", source: from.source, file: inTree };
    return { kind: "broken", message: `${href} does not exist in ${from.source} ${context.sources[from.source].version}` };
  }
  return toFile(context, from.source, inTree, parts, href);
}
