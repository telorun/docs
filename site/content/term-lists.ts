// Draws a two-column table of code terms as a description list, so a long term has the full width.
import type { Element, ElementContent } from "hast";
import { toString } from "hast-util-to-string";

const SEPARATORS = /^[\s|/,]*$/;

const element = (
  tagName: string,
  properties: Element["properties"],
  children: ElementContent[],
): Element => ({ type: "element", tagName, properties, children });

const childElements = (node: Element): Element[] => node.children.filter((child) => child.type === "element");

const isCodeOnly = (cell: Element): boolean =>
  childElements(cell).length > 0 &&
  cell.children.every((child) =>
    child.type === "element" ? child.tagName === "code" : child.type !== "text" || SEPARATORS.test(child.value),
  );

/** The two cells of a row, or null when it has another shape. */
function pair(row: Element, tag: "th" | "td"): [Element, Element] | null {
  const cells = childElements(row);
  const plain = cells.every(
    (cell) => cell.tagName === tag && cell.properties.colSpan === undefined && cell.properties.rowSpan === undefined,
  );
  return cells.length === 2 && plain ? [cells[0], cells[1]] : null;
}

/** The list a table is drawn as, or null when it stays a table. */
function termList(table: Element): Element | null {
  const [head, body, ...rest] = childElements(table);
  if (head?.tagName !== "thead" || body?.tagName !== "tbody" || rest.length > 0) return null;
  const headRows = childElements(head);
  const labels = headRows.length === 1 ? pair(headRows[0], "th") : null;
  if (!labels) return null;
  const entries: Element[] = [];
  for (const row of childElements(body)) {
    const cells = pair(row, "td");
    if (!cells || !isCodeOnly(cells[0])) return null;
    // The row's own properties keep an address of it (a diagnostic code's id) working.
    entries.push(element("div", row.properties, [element("dt", {}, cells[0].children), element("dd", {}, cells[1].children)]));
  }
  if (entries.length === 0) return null;
  const label = labels.map((cell) => toString(cell).trim()).filter(Boolean).join(", ");
  const list = element("dl", {}, entries);
  return element(
    "div",
    { className: ["term-list"] },
    label ? [element("p", { className: ["term-list-labels"] }, [{ type: "text", value: label }]), list] : [list],
  );
}

/** Replaces each such table, wherever it stands, together with its scroll box. */
export function drawTermLists(nodes: ElementContent[]): ElementContent[] {
  return nodes.map((node) => {
    if (node.type !== "element" || node.tagName === "fenced-code") return node;
    const boxed = node.tagName === "div" ? node.children[0] : undefined;
    if (boxed?.type === "element" && boxed.tagName === "table") {
      const list = termList(boxed);
      if (list) return list;
    }
    node.children = drawTermLists(node.children);
    return node;
  });
}
