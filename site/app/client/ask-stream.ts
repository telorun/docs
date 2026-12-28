// The assistant's wire: one question, answered as an event stream that ends with `done` or `error`.

export interface AskMessage {
  role: "user" | "assistant";
  content: string;
}

export interface AskRequest {
  question: string;
  history: AskMessage[];
  page: string;
  telo: string;
}

export interface Source {
  title: string;
  url: string;
}

export type AnswerPart =
  | { kind: "text"; text: string }
  | { kind: "manifest"; manifest: string }
  | { kind: "withheld"; codes: string[] };

export type AskEvent =
  | AnswerPart
  | { kind: "sources"; sources: Source[] }
  | { kind: "done" }
  | { kind: "trouble"; message: string };

export const UNAVAILABLE = "The assistant is unavailable. Search still works.";

/** What one frame says; null for a frame that is no event of this wire. */
export function readFrame(frame: string): AskEvent | null {
  // Not `.`: a delta may hold U+2028 or U+2029, which JSON writes as they are and `.` stops at.
  const event = /^event: ([^\n]*)$/m.exec(frame)?.[1];
  const data = /^data: ([^\n]*)$/m.exec(frame)?.[1];
  if (event === undefined || data === undefined) return null;
  const value = JSON.parse(data) as Record<string, any>;
  switch (event) {
    case "text-delta":
      return { kind: "text", text: value.text };
    case "manifest":
      return { kind: "manifest", manifest: value.manifest };
    case "manifest-withheld":
      return { kind: "withheld", codes: value.codes };
    case "sources":
      return { kind: "sources", sources: value.sources };
    case "done":
      return { kind: "done" };
    case "error":
      return { kind: "trouble", message: value.detail };
    default:
      return null;
  }
}

/** The events of a body, ending with `done` or `trouble` whatever the connection does. */
export async function* readAnswer(body: ReadableStream<Uint8Array>): AsyncGenerator<AskEvent> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffered = "";
  for (;;) {
    const { done, value } = await reader.read();
    buffered += decoder.decode(value, { stream: !done });
    // A proxy may end lines with CR LF; inside the data a carriage return is always escaped.
    const frames = buffered.replaceAll("\r\n", "\n").split("\n\n");
    buffered = frames.pop()!;
    for (const frame of frames) {
      const event = readFrame(frame);
      if (!event) continue;
      yield event;
      if (event.kind === "done" || event.kind === "trouble") return;
    }
    if (done) break;
  }
  // A connection that closes without saying how it ended is a failure, as when a pod is replaced.
  yield { kind: "trouble", message: UNAVAILABLE };
}

export async function* askAssistant(server: string, request: AskRequest): AsyncGenerator<AskEvent> {
  try {
    const response = await fetch(`${server}/answers`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(request),
    });
    if (!response.ok || !response.body) {
      // A refusal the reader can act on carries its sentence; any other failure is unavailability.
      const problem = response.status === 429 || response.status === 503 ? await response.json() : null;
      yield { kind: "trouble", message: typeof problem?.detail === "string" ? problem.detail : UNAVAILABLE };
      return;
    }
    yield* readAnswer(response.body);
  } catch (error) {
    console.error("The question could not be answered.", error);
    yield { kind: "trouble", message: UNAVAILABLE };
  }
}

const MAX_HISTORY = 10;
const MAX_QUESTION = 2000;
/** Under the server's 32 KiB, with room for the other members. */
const MAX_HISTORY_BYTES = 24 * 1024;

/** The newest messages the server takes: at most ten, and within the size of a body. */
export function historyToSend(history: AskMessage[]): AskMessage[] {
  const bytes = (messages: AskMessage[]) => new TextEncoder().encode(JSON.stringify(messages)).length;
  let kept = history.slice(-MAX_HISTORY);
  while (kept.length > 0 && bytes(kept) > MAX_HISTORY_BYTES) kept = kept.slice(2);
  return kept;
}

/** The `metadata.name` of a manifest's first document. */
export function manifestName(manifest: string): string | undefined {
  const first = manifest.split(/^---/m).find((document) => /^kind:/m.test(document)) ?? "";
  const found = /^metadata:[ \t]*(?:\{[^}\n]*?\bname:|\n(?:[ \t]+[^\n]*\n)*?[ \t]+name:)[ \t]*["']?([A-Za-z_][A-Za-z0-9_-]*)/m.exec(first);
  return found?.[1];
}

const ABOUT = /^About (the manifest [^:\n]*|this manifest): /;

/** A draft opened from a manifest's button: what it is about, and what the reader had typed. */
export function draftAbout(name: string | undefined, draft: string): string {
  const about = name === undefined ? "About this manifest: " : `About the manifest ${name}: `;
  return (about + draft.replace(ABOUT, "")).slice(0, MAX_QUESTION);
}

export { MAX_QUESTION };
