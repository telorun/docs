// The page of a tab with an `index:`: its pages as cards, under their groups.
import type { ContentNode } from "../app/page-model.ts";
import type { NavigationTab } from "./navigation.ts";

/** Written as Markdown, so it is rendered, searched and served to agents like any other page. */
export function indexMarkdown(
  tab: NavigationTab,
  cardOf: (address: string) => { title: string; description: string } | undefined,
): string {
  const parts = [`# ${tab.label}`];
  for (const group of tab.groups) {
    if (group.label !== null) parts.push(`## ${group.label}`);
    for (const { address } of group.pages) {
      const card = cardOf(address);
      if (card) parts.push(`### [${escape(card.title)}](${address})`, escape(card.description));
    }
  }
  return parts.join("\n\n") + "\n";
}

/** Titles and descriptions are read text: nothing in them is Markdown any more. */
const escape = (text: string) => text.replace(/[\\`*_[\]<>#&~|]/g, "\\$&");

/** Draws each heading and the text under it as one card. */
export function drawCards(body: ContentNode[]): ContentNode[] {
  const out: ContentNode[] = [];
  let cards: ContentNode[] | null = null;
  for (const node of body) {
    if (node.type !== "element") continue;
    if (node.tag === "h3") {
      if (!cards) out.push({ type: "element", tag: "div", props: { className: "cards" }, children: (cards = []) });
      cards.push({ type: "element", tag: "section", props: { className: "card" }, children: [node] });
    } else if (node.tag === "h2") {
      cards = null;
      out.push(node);
    } else {
      const card = cards?.at(-1);
      if (card?.type === "element") card.children!.push(node);
      else out.push(node);
    }
  }
  return out;
}
