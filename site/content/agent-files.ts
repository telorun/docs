// `llms.txt` and `llms-full.txt`, from the pages' Markdown companions.
export interface AgentPage {
  title: string;
  description: string;
  url: string;
  markdown: string;
}

const HEADING = "# Telo";
const TAGLINE =
  "> The runtime for business applications built right from day one. Job queues, transactional outbox, crash recovery, request cancellation: what teams put off until something breaks is built in or a ready-made module.";

export function llmsIndex(sections: { title: string; pages: AgentPage[] }[]): string {
  const lines = [HEADING, "", TAGLINE, ""];
  for (const section of sections) {
    lines.push(`## ${section.title}`, "");
    for (const page of section.pages) lines.push(`- [${page.title}](${page.url}): ${page.description}`);
    lines.push("");
  }
  return lines.join("\n");
}

/** Demotes every heading outside a fence, so a page's sections sit under its entry. */
function demoteHeadings(markdown: string, by: number): string {
  let fence: string | null = null;
  return markdown
    .split("\n")
    .map((line) => {
      const marker = /^\s{0,3}(`{3,}|~{3,})/.exec(line)?.[1];
      if (marker) {
        if (fence === null) fence = marker;
        else if (marker[0] === fence[0] && marker.length >= fence.length) fence = null;
        return line;
      }
      const heading = fence === null ? /^(#+)(\s.*)$/.exec(line) : null;
      return heading ? "#".repeat(Math.min(heading[1].length + by, 6)) + heading[2] : line;
    })
    .join("\n");
}

export function llmsFull(sections: { title: string; pages: AgentPage[] }[]): string {
  const lines = [HEADING, "", TAGLINE, ""];
  for (const section of sections) {
    lines.push(`## ${section.title}`, "");
    for (const page of section.pages) {
      lines.push(`### ${page.title}`, "", `Source: ${page.url}`, "");
      lines.push(demoteHeadings(page.markdown.replace(/^\s*#\s+.*\n+/, ""), 2), "");
    }
  }
  return lines.join("\n");
}
