// A complete manifest is a YAML block whose first document is an Application or a Library.
import { isMap, parseAllDocuments } from "yaml";

export function isCompleteManifest(lang: string | null, source: string): boolean {
  if (lang !== "yaml" && lang !== "yml" && lang !== "telo") return false;
  const documents = parseAllDocuments(source, { logLevel: "silent" });
  if (!Array.isArray(documents)) return false;
  const first = documents.find((document) => document.contents !== null);
  if (!first || !isMap(first.contents)) return false;
  const kind: unknown = first.contents.get("kind");
  return kind === "Telo.Application" || kind === "Telo.Library";
}
