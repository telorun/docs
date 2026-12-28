// The search dialog: Pagefind's index, which a build writes, with exact names looked up first.
import { Search } from "lucide-react";
import { Dialog } from "radix-ui";
import * as React from "react";
import { createRoot } from "react-dom/client";

import { orderHits, type SearchHit } from "../search-order.ts";

const SHOWN = 12;
const TYPES: Record<string, string> = { page: "Page", section: "Section", kind: "Kind", command: "Command", code: "Code" };

interface Index {
  names: Parameters<typeof orderHits>[1];
  search(query: string): Promise<SearchHit[] | null>;
}

const RETRY_MILLISECONDS = 500;

/** Null while the preview is still making the index. */
async function loadIndex(base: string): Promise<Index | null> {
  // Asked first: a failed import of a script would stay failed for the life of the page.
  const response = await fetch(`${base}/search-names.json`);
  if (response.status === 202) return null;
  if (!response.ok) throw new Error(`${base}/search-names.json: ${response.status}`);
  const url = `${base}/pagefind/pagefind.js`;
  const pagefind = await import(/* @vite-ignore */ url);
  return {
    names: await response.json(),
    async search(query) {
      // Null when a later keystroke has replaced this search.
      const answer = await pagefind.debouncedSearch(query, {}, 80);
      if (!answer) return null;
      const data = await Promise.all(answer.results.slice(0, SHOWN).map((result: any) => result.data()));
      return data.map((d: any) => ({ url: d.url, title: d.meta.title, type: d.meta.type, excerpt: d.excerpt }));
    },
  };
}

let loading: Promise<Index | null> | null = null;
let show: (() => void) | null = null;
/** What had the focus when search was opened. */
let opener: HTMLElement | null = null;

function SearchDialog({ base }: { base: string }) {
  const [open, setOpen] = React.useState(true);
  const [query, setQuery] = React.useState("");
  const [hits, setHits] = React.useState<SearchHit[]>([]);
  /** The last query whose results are in `hits`. */
  const [searched, setSearched] = React.useState("");
  const [indexing, setIndexing] = React.useState(false);
  const [active, setActive] = React.useState(0);
  const [failure, setFailure] = React.useState("");
  const list = React.useId();
  show = () => setOpen(true);

  React.useEffect(() => {
    let current = true;
    let timer: number | undefined;
    setFailure("");
    if (!query.trim()) {
      setHits([]);
      setSearched("");
    }
    const run = () => {
      loading ??= loadIndex(base);
      loading
        .then(async (index) => {
          if (!index) loading = null;
          if (!current) return;
          setIndexing(!index);
          if (!index) {
            timer = window.setTimeout(run, RETRY_MILLISECONDS);
            return;
          }
          if (!query.trim()) return;
          const found = await index.search(query);
          if (found && current) {
            setHits(orderHits(query, index.names, found));
            setSearched(query);
            setActive(0);
          }
        })
        .catch((error: Error) => {
          loading = null;
          console.error("Search failed.", error);
          if (current) setFailure(`Search could not be run: ${error.message}`);
        });
    };
    // Loaded as the panel opens, so the first keystroke does not wait for it.
    if (open) run();
    return () => {
      current = false;
      window.clearTimeout(timer);
    };
  }, [query, base, open]);

  React.useEffect(() => {
    document.getElementById(`${list}-${active}`)?.scrollIntoView({ block: "nearest" });
  }, [active, list]);

  const onKeyDown = (event: React.KeyboardEvent) => {
    if (event.key === "ArrowDown") setActive((at) => Math.min(at + 1, hits.length - 1));
    else if (event.key === "ArrowUp") setActive((at) => Math.max(at - 1, 0));
    else if (event.key === "Enter" && hits[active]) {
      setOpen(false);
      location.assign(hits[active].url);
    } else return;
    event.preventDefault();
  };

  const answered = searched === query;
  const status = indexing
    ? "Indexing…"
    : !query.trim()
      ? ""
      : !answered
        ? hits.length > 0 ? "" : "Searching…"
        : hits.length === 0 ? "Nothing found." : "";

  return (
    <Dialog.Root open={open} onOpenChange={setOpen}>
      <Dialog.Portal>
        <Dialog.Overlay className="search-overlay" />
        <Dialog.Content
          className="search-dialog"
          aria-describedby={undefined}
          onCloseAutoFocus={(event) => {
            // The dialog has no trigger of its own, so the reader's place is put back here.
            event.preventDefault();
            opener?.focus();
          }}
        >
          <Dialog.Title className="sr-only">Search the documentation</Dialog.Title>
          <div className="search-field">
            <Search className="size-4 flex-none text-muted-foreground" aria-hidden />
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              onKeyDown={onKeyDown}
              placeholder="Guides, kinds, commands, error codes"
              autoComplete="off"
              spellCheck={false}
              role="combobox"
              aria-label="Search"
              aria-expanded={hits.length > 0}
              aria-controls={list}
              aria-activedescendant={hits[active] ? `${list}-${active}` : undefined}
            />
            <Dialog.Close className="search-close">Esc</Dialog.Close>
          </div>
          <ul id={list} role="listbox" aria-label="Results">
            {hits.map((hit, index) => (
              <li key={hit.url} id={`${list}-${index}`} role="option" aria-selected={index === active}>
                <a href={hit.url} tabIndex={-1} onMouseMove={() => setActive(index)} onClick={() => setOpen(false)}>
                  <b>{hit.title}</b>
                  <small>{TYPES[hit.type] ?? hit.type}</small>
                  <span dangerouslySetInnerHTML={{ __html: hit.excerpt }} />
                </a>
              </li>
            ))}
          </ul>
          <p className="search-status" role="status">
            {failure || status}
          </p>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

export function openSearch(base: string): void {
  const focused = document.activeElement as HTMLElement | null;
  if (!focused?.closest(".search-dialog")) opener = focused;
  if (show) return show();
  const element = document.body.appendChild(document.createElement("div"));
  createRoot(element).render(<SearchDialog base={base} />);
}
