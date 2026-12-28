// The pages telo does not commit yet. A committed one is read like any other page, the examples
// index aside: in a release it runs each example from the release's tag.
import type { Engine } from "../engine.ts";
import type { SourceTree } from "../source-tree.ts";
import { renderCelReference } from "./cel-reference.ts";
import { atReleaseTag, renderExamplesIndex } from "./examples-index.ts";
import { renderStandardLibrary } from "./standard-library.ts";

const EXAMPLES_INDEX = "examples/INDEX.md";

export async function withDerivedPages(
  tree: SourceTree,
  options: {
    engine(): Promise<Engine>;
    tag: string;
    /** Whether the tree is the release `tag` names, not a checkout. */
    released: boolean;
    warn(message: string): void;
  },
): Promise<SourceTree> {
  const derived = [
    {
      file: EXAMPLES_INDEX,
      inputs: /^examples\//,
      render: async () =>
        renderExamplesIndex({ tree, analyzer: (await options.engine()).analyzer, tag: options.tag, warn: options.warn }),
    },
    {
      file: "docs/cel-reference.md",
      inputs: /^(cel|templating)\/nodejs\/src\//,
      render: async () => renderCelReference((await options.engine()).templating),
    },
    {
      file: "docs/reference/standard-library.md",
      inputs: /^modules\/[^/]+\/telo\.yaml$/,
      render: async () => renderStandardLibrary(tree),
    },
  ];
  const rendered = new Map<string, { text: string; inputs: RegExp }>();
  for (const page of derived) {
    if (tree.files.has(page.file) || ![...tree.files].some((file) => page.inputs.test(file))) continue;
    try {
      rendered.set(page.file, { text: await page.render(), inputs: page.inputs });
    } catch (error) {
      // The page is then missing, which the navigation reports by name.
      options.warn(`${page.file} could not be generated: ${(error as Error).message}`);
    }
  }
  const committedIndex = options.released && tree.files.has(EXAMPLES_INDEX);
  return {
    ...tree,
    files: new Set([...tree.files, ...rendered.keys()]),
    read(file) {
      const page = rendered.get(file);
      if (page) return page.text;
      const text = tree.read(file);
      return committedIndex && file === EXAMPLES_INDEX ? atReleaseTag(text, options.tag) : text;
    },
    lastChanged(file) {
      const page = rendered.get(file);
      if (!page) return tree.lastChanged(file);
      return [...tree.files]
        .filter((input) => page.inputs.test(input))
        .reduce((latest, input) => {
          const date = tree.lastChanged(input);
          return date > latest ? date : latest;
        }, "");
    },
  };
}
