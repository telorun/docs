// Where the Ask panel sends its questions: the setting `ASK_URL`. A build sends them to the published
// assistant unless told otherwise, and an empty value hides Ask. `dev` hides Ask unless it is set, and
// then serves `/answers` itself and forwards it there (scripts/dev-answers.ts).

const PUBLISHED = "https://ask.telo.run";

/** The server named by the setting; null when there is none. */
export function askServer(setting: string | undefined): string | null {
  const value = (setting ?? "").trim().replace(/\/+$/, "");
  if (value === "") return null;
  if (!URL.canParse(value) || !/^https?:$/.test(new URL(value).protocol)) {
    throw new Error(`ASK_URL must be an http or https address, got "${value}"`);
  }
  return value;
}

/** What the panel's requests start with: "" is the page's own address. Null hides Ask. */
export function assistantAddress(setting: string | undefined, mode: "dev" | "build"): string | null {
  if (mode === "build") return askServer(setting ?? PUBLISHED);
  return askServer(setting) === null ? null : "";
}
