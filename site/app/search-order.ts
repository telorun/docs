// A query that is exactly a code, a command or a kind name puts that entry first. A subcommand with
// no entry of its own is looked up as the command that holds it.
export interface SearchHit {
  url: string;
  title: string;
  type: string;
  /** HTML: what the index matched, or the entry's description. */
  excerpt: string;
}

export function orderHits(
  query: string,
  names: { name: string; url: string; title: string; type: string; description: string }[],
  found: SearchHit[],
): SearchHit[] {
  const wanted = query.trim().replace(/\s+/g, " ").toLowerCase();
  let matching = names.filter((entry) => entry.name === wanted);
  for (let words = wanted.split(" "); matching.length === 0 && words[0] === "telo" && words.length > 2; ) {
    words = words.slice(0, -1);
    matching = names.filter((entry) => entry.type === "command" && entry.name === words.join(" "));
  }
  const exact = matching
    .map((entry) => ({ url: entry.url, title: entry.title, type: entry.type, excerpt: escape(entry.description) }));
  const first = new Set(exact.map((hit) => hit.url));
  return [...exact, ...found.filter((hit) => !first.has(hit.url))];
}

const escape = (text: string) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
