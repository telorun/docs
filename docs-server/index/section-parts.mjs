// Cuts a section too large for one answer into parts that each fit: at its deeper headings first,
// then at blank lines, at line ends and at last inside a line. The parts hold the section's text in
// order, so reading them all reads the section to its end.

/** Under the 32 KiB an answer holds, with room for what surrounds a part. */
export const PART_BYTES = 32_000;

const size = (text) => Buffer.byteLength(text);

/** Each line with its newline, and whether it is inside or delimits a fenced block. */
function linesOf(markdown) {
  let fence = null;
  return (markdown.match(/[^\n]*\n|[^\n]+$/g) ?? []).map((text) => {
    const mark = /^\s{0,3}(`{3,}|~{3,})/.exec(text)?.[1];
    const fenced = fence !== null || mark !== undefined;
    if (fence === null && mark !== undefined) fence = mark;
    else if (fence !== null && mark?.startsWith(fence) && text.trim() === mark) fence = null;
    return { text, fenced };
  });
}

/** Runs of lines, each ending after a line `ends` accepts. */
function groups(lines, ends) {
  const out = [""];
  for (const line of lines) {
    out[out.length - 1] += line.text;
    if (ends(line)) out.push("");
  }
  return out.filter((group) => group !== "");
}

const blank = (line) => line.text.trim() === "";
const SPLITS = [
  (text) => groups(linesOf(text), (line) => blank(line) && !line.fenced),
  (text) => groups(linesOf(text), blank),
  (text) => text.match(/[^\n]*\n|[^\n]+$/g),
  // A single line over the limit; a quarter of it in characters fits whatever they encode to.
  (text) => text.match(new RegExp(`[\\s\\S]{1,${PART_BYTES / 4}}`, "gu")),
];

/** `text` in pieces that each fit, cut at the coarsest boundary that does it. */
function pieces(text, depth = 0) {
  if (size(text) <= PART_BYTES) return [text];
  return SPLITS[depth](text).flatMap((piece) => pieces(piece, depth + 1));
}

/**
 * The parts of a section's Markdown. `anchors` are the ids of its headings below the third level, in
 * order. Each part names the heading it starts at, if it starts at one, and the anchors it holds.
 */
export function sectionParts(markdown, anchors) {
  if (size(markdown) <= PART_BYTES) return [{ markdown, heading: null, anchors }];
  const segments = [{ text: "", heading: null }];
  for (const line of linesOf(markdown)) {
    const title = line.fenced ? undefined : /^\s{0,3}#{4,6}\s+(.*?)(?:\s+#+)?\s*$/.exec(line.text)?.[1];
    if (title !== undefined) segments.push({ text: "", heading: { index: segments.length - 1, title } });
    segments[segments.length - 1].text += line.text;
  }
  // Ids are the page's own; where this reading of the headings differs from its, no part takes one.
  const known = segments.length - 1 === anchors.length;

  const parts = [{ text: "", heading: null, anchors: [] }];
  const add = (text, heading) => {
    let part = parts[parts.length - 1];
    if (part.text !== "" && size(part.text) + size(text) > PART_BYTES) {
      part = { text: "", heading: null, anchors: [] };
      parts.push(part);
    }
    if (heading && known) {
      const id = anchors[heading.index];
      if (part.text === "") part.heading = { anchor: id, title: heading.title };
      part.anchors.push(id);
    }
    part.text += text;
  };
  for (const segment of segments) {
    if (segment.text === "") continue;
    const [first, ...rest] = pieces(segment.text);
    // A heading whose text does not fit what is left starts a part, so its address opens there.
    const last = parts[parts.length - 1];
    if (segment.heading && last.text !== "" && size(last.text) + size(segment.text) > PART_BYTES) {
      parts.push({ text: "", heading: null, anchors: [] });
    }
    add(first, segment.heading);
    for (const piece of rest) add(piece, null);
  }
  if (!known && parts.length > 0) parts[0].anchors = anchors;
  return parts
    .filter((part) => part.text.trim() !== "")
    .map((part) => ({ markdown: part.text.replace(/^\n+/, "").trimEnd(), heading: part.heading, anchors: part.anchors }));
}
