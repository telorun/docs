// A checkout's new and changed Markdown, for the preview of pages the navigation does not list.
import { git, isCheckout, type SourceTree } from "./source-tree.ts";

function isPage(file: string): boolean {
  if (!file.endsWith(".md")) return false;
  if (/(^|\/)\./.test(file) || /^(plans|modules)\//.test(file)) return false;
  return !/(^|\/)__fixtures__\//.test(file) && !/(^|\/)(CHANGELOG|CLAUDE|AGENTS|DEFECTS)\.md$/.test(file);
}

function mergeBase(directory: string): string {
  for (const branch of ["origin/main", "main"]) {
    try {
      return git(directory, ["merge-base", "HEAD", branch]).trim();
    } catch {
      // No such branch: try the next, else compare with HEAD.
    }
  }
  return "HEAD";
}

export function changedPages(tree: SourceTree): string[] {
  const { directory } = tree;
  if (!isCheckout(directory)) return [];
  const changed = git(directory, ["diff", "--name-only", "-z", mergeBase(directory)]).split("\0");
  const added = git(directory, ["ls-files", "-z", "--others", "--exclude-standard"]).split("\0");
  return [...new Set([...changed, ...added])].filter((file) => tree.files.has(file) && isPage(file)).sort();
}

export function checkoutState(directory: string): { branch: string; uncommitted: number } | null {
  if (!isCheckout(directory)) return null;
  return {
    branch: git(directory, ["rev-parse", "--abbrev-ref", "HEAD"]).trim(),
    uncommitted: git(directory, ["status", "--porcelain"]).split("\n").filter(Boolean).length,
  };
}
