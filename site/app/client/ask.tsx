// The Ask panel: the assistant's answers, streamed beside the page, or over the whole screen where there
// is no room beside it. It is no dialog: a docked panel leaves the page to be read and used. The
// conversation lives in this browser tab alone and travels with each question.
import { ArrowLeft, MessageSquare, Search, Send, X } from "lucide-react";
import * as React from "react";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";

import { Code, LeftOut, Prose } from "./answer-prose.tsx";
import { askAssistant, draftAbout, historyToSend, MAX_QUESTION, type AnswerPart, type AskMessage, type Source } from "./ask-stream.ts";
import { loadManifestHighlighter } from "./manifest-highlight.ts";
import { openSearch } from "./search.tsx";

export interface AskOptions {
  url: string;
  telo: string;
  base: string;
  /** Set when a manifest's own button opened the panel: its name, and the section holding it. */
  about?: { name: string | undefined; page: string };
  /** The button that opened it, which gets the focus back. */
  opener: HTMLElement;
}

interface Turn {
  /** What the reader sent. */
  asked: string;
  parts: AnswerPart[];
  sources: Source[];
  trouble: string | null;
  done: boolean;
}

const STORED = "telo-docs-ask";
/** From this width the page has room for the panel beside its text. */
const ROOM_BESIDE = "(width >= 1060px)";

function useDocked(): boolean {
  return React.useSyncExternalStore(
    (changed) => {
      const query = matchMedia(ROOM_BESIDE);
      query.addEventListener("change", changed);
      return () => query.removeEventListener("change", changed);
    },
    () => matchMedia(ROOM_BESIDE).matches,
  );
}

/** Runs `change`, which reflows the page, with what was being read left where it was. */
function keepingPlace(change: () => void): void {
  const top = document.querySelector("header")?.getBoundingClientRect().bottom ?? 0;
  const read = scrollY > 0 ? [...document.querySelectorAll("main :is(h1, h2, h3, h4, p, pre, li, tr)")] : [];
  const element = read.find((candidate) => candidate.getBoundingClientRect().top >= top);
  const before = element?.getBoundingClientRect().top;
  change();
  if (element) scrollBy({ top: element.getBoundingClientRect().top - before!, behavior: "instant" });
}
const DOCS = "https://docs.telo.run";

function storedTurns(): Turn[] {
  try {
    const turns = JSON.parse(sessionStorage.getItem(STORED) ?? "[]") as Turn[];
    // A turn still streaming when the page was left never ended.
    return turns.map((turn) => (turn.done || turn.trouble ? turn : { ...turn, trouble: "The answer was interrupted." }));
  } catch (error) {
    console.warn("The earlier conversation cannot be read in this browser.", error);
    return [];
  }
}

/** The conversation as the server takes it: each answered question and what was answered. */
function historyOf(turns: Turn[]): AskMessage[] {
  return turns.flatMap((turn) => {
    const answer = turn.parts
      .map((part) => (part.kind === "text" ? part.text : part.kind === "manifest" ? `\n\n(shown manifest)\n${part.manifest}\n` : ""))
      .join("")
      .trim();
    if (!answer) return [];
    return [{ role: "user" as const, content: turn.asked }, { role: "assistant" as const, content: answer }];
  });
}

function Sources({ sources }: { sources: Source[] }) {
  const own = sources.filter((source) => source.url.startsWith(`${DOCS}/`));
  if (own.length === 0) return null;
  return (
    <nav className="ask-sources" aria-label="Sources">
      <strong>Sources</strong>
      <ul>
        {own.map((source) => (
          <li key={source.url}>
            {/* Relative, so a preview of the site stays on the preview. */}
            <a href={source.url.slice(DOCS.length)}>{source.title}</a>
          </li>
        ))}
      </ul>
    </nav>
  );
}

function Answer({ turn, highlight }: { turn: Turn; highlight: ((manifest: string) => string) | null }) {
  // Consecutive deltas are one run of Markdown.
  const parts: AnswerPart[] = [];
  for (const part of turn.parts) {
    const last = parts.at(-1);
    if (part.kind === "text" && last?.kind === "text") parts[parts.length - 1] = { kind: "text", text: last.text + part.text };
    else parts.push(part);
  }
  return (
    <div className="ask-answer">
      {parts.map((part, index) => {
        if (part.kind === "text") return <Prose key={index} text={part.text} />;
        if (part.kind === "manifest") {
          return <Code key={index} title="telo.yaml, checked" source={part.manifest} html={highlight?.(part.manifest)} />;
        }
        return (
          <React.Fragment key={index}>
            <LeftOut />
            <p className="ask-note">
              It has not passed <code>telo check</code>: {part.codes.join(", ")}
            </p>
          </React.Fragment>
        );
      })}
      <Sources sources={turn.sources} />
    </div>
  );
}

let show: ((options: AskOptions) => void) | null = null;

function AskPanel({ first }: { first: AskOptions }) {
  const [options, setOptions] = React.useState(first);
  const [open, setOpen] = React.useState(true);
  const [turns, setTurns] = React.useState<Turn[]>(storedTurns);
  const [draft, setDraft] = React.useState(() => (first.about ? draftAbout(first.about.name, "") : ""));
  const [answering, setAnswering] = React.useState(false);
  const [highlight, setHighlight] = React.useState<((manifest: string) => string) | null>(null);
  const log = React.useRef<HTMLDivElement | null>(null);
  // Follows the end of the conversation only while the reader is there.
  const atEnd = React.useRef(true);
  // The conversation opens at its end, each time the panel does.
  const attachLog = React.useCallback((element: HTMLDivElement | null) => {
    log.current = element;
    if (element) {
      atEnd.current = true;
      requestAnimationFrame(() => (element.scrollTop = element.scrollHeight));
    }
  }, []);
  const input = React.useRef<HTMLTextAreaElement>(null);
  const panel = React.useRef<HTMLElement>(null);
  const docked = useDocked();
  // Each press of a button that opens the panel, so one that is already open takes the focus again.
  const [shown, setShown] = React.useState(0);
  show = (next) => {
    const about = next.about;
    setOptions({ ...next, about: about ?? options.about });
    if (about) setDraft((typed) => draftAbout(about.name, typed));
    setOpen(true);
    setShown((count) => count + 1);
  };

  // What the page does while the panel is open: makes room for it, or is out of reach behind it.
  React.useLayoutEffect(() => {
    if (!open) return;
    const root = document.documentElement;
    const host = panel.current!.parentElement!;
    const covered = docked ? [] : [...document.body.children].filter((e) => e !== host && !e.hasAttribute("inert"));
    keepingPlace(() => (root.dataset.askView = docked ? "docked" : "full"));
    for (const element of covered) element.setAttribute("inert", "");
    return () => {
      keepingPlace(() => delete root.dataset.askView);
      for (const element of covered) element.removeAttribute("inert");
    };
  }, [open, docked]);

  React.useEffect(() => {
    if (!open) return;
    const box = input.current!;
    box.focus({ preventScroll: true });
    box.setSelectionRange(box.value.length, box.value.length);
  }, [open, shown]);

  // After the page is within reach again, so the opener can take the focus.
  const close = () => {
    flushSync(() => setOpen(false));
    options.opener.focus({ preventScroll: true });
  };

  React.useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      // A dialog or a graph above the page has taken its own Escape.
      if (event.key !== "Escape" || event.defaultPrevented || event.isComposing) return;
      event.preventDefault();
      close();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  });

  React.useEffect(() => {
    loadManifestHighlighter(first.base).then(
      (loaded) => setHighlight(() => loaded),
      (error) => console.error("Manifests are shown without colours.", error),
    );
  }, [first.base]);

  React.useEffect(() => {
    try {
      sessionStorage.setItem(STORED, JSON.stringify(turns.slice(-10)));
    } catch (error) {
      console.warn("The conversation is not kept across pages in this browser.", error);
    }
    const element = log.current;
    if (element && atEnd.current) element.scrollTop = element.scrollHeight;
  }, [turns]);

  // Over the whole screen, a section opened by its hash would stay hidden behind the panel.
  React.useEffect(() => {
    if (!open || docked) return;
    const hide = () => setOpen(false);
    window.addEventListener("hashchange", hide);
    return () => window.removeEventListener("hashchange", hide);
  }, [open, docked]);

  async function send(event?: React.FormEvent) {
    event?.preventDefault();
    const asked = draft.trim();
    if (!asked || answering) return;
    const turn: Turn = { asked, parts: [], sources: [], trouble: null, done: false };
    const page = options.about?.page ?? location.pathname;
    const history = historyToSend(historyOf(turns));
    atEnd.current = true;
    setTurns([...turns, turn]);
    setDraft("");
    setOptions({ ...options, about: undefined });
    setAnswering(true);
    let current = turn;
    const update = (change: Partial<Turn>) => {
      const previous = current;
      current = { ...current, ...change };
      const next = current;
      setTurns((all) => all.map((t) => (t === previous ? next : t)));
    };
    const events = askAssistant(options.url, { question: asked, history, page, telo: options.telo });
    for await (const answered of events) {
      if (answered.kind === "sources") update({ sources: answered.sources });
      else if (answered.kind === "done") update({ done: true });
      else if (answered.kind === "trouble") update({ trouble: answered.message });
      else update({ parts: [...current.parts, answered] });
    }
    setAnswering(false);
  }

  if (!open) return null;
  return (
    <aside
      ref={panel}
      className="ask-panel"
      aria-labelledby="ask-title"
      onClick={(event) => {
        // Over the whole screen, a link followed to this same page would stay hidden.
        if (!docked && (event.target as Element).closest("a")) setOpen(false);
      }}
    >
      <div className="ask-head">
        {!docked && (
          <button type="button" className="ask-back" onClick={close}>
            <ArrowLeft className="size-4" aria-hidden />
            Back to the page
          </button>
        )}
        <h2 id="ask-title" className="flex items-center gap-2">
          <MessageSquare className="size-4" aria-hidden />
          Ask the docs
        </h2>
        {docked && (
          <button type="button" className="icon-button" aria-label="Close" onClick={close}>
            <X className="size-[18px]" aria-hidden />
          </button>
        )}
      </div>
      <div
        ref={attachLog}
        className="ask-log"
        role="log"
        aria-label="Conversation"
        tabIndex={0}
        onScroll={(event) => {
          const log = event.currentTarget;
          atEnd.current = log.scrollHeight - log.scrollTop - log.clientHeight < 40;
        }}
      >
        {turns.length === 0 && (
          <p className="ask-note">
            Answers come from this documentation and link the sections they rest on. They can be wrong. The conversation is
            not stored.
          </p>
        )}
        {turns.map((turn, index) => (
          <section key={index}>
            <p className="ask-question">{turn.asked}</p>
            <Answer turn={turn} highlight={highlight} />
            {turn.trouble && (
              <div className="ask-trouble" role="alert">
                <p>{turn.trouble}</p>
                <button
                  type="button"
                  className="ask-send mt-2 inline-flex items-center gap-2"
                  onClick={() => {
                    // The search dialog takes the focus, and gives it back to what opened this panel.
                    close();
                    openSearch(options.base);
                  }}
                >
                  <Search className="size-4" aria-hidden />
                  Search the docs
                </button>
              </div>
            )}
          </section>
        ))}
      </div>
      <form className="ask-form" onSubmit={send}>
        <textarea
          ref={input}
          rows={3}
          maxLength={MAX_QUESTION}
          value={draft}
          aria-label="Your question"
          placeholder="Ask about this page"
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={(event) => {
            if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;
            event.preventDefault();
            void send();
          }}
        />
        <div className="ask-actions">
          <span className="ask-status" role="status">
            {answering ? "Answering…" : ""}
          </span>
          <button type="submit" className="ask-send inline-flex items-center gap-2" disabled={answering || draft.trim() === ""}>
            <Send className="size-4" aria-hidden />
            Send
          </button>
        </div>
      </form>
    </aside>
  );
}

export function openAsk(options: AskOptions): void {
  if (show) return show(options);
  const element = document.body.appendChild(document.createElement("div"));
  createRoot(element).render(<AskPanel first={options} />);
}
