// The pages telo does not commit yet. A committed one is read like any other page.
import type { Engine } from "../engine.ts";
import type { SourceTree } from "../source-tree.ts";
import { renderCelReference } from "./cel-reference.ts";
import { renderExamplesIndex } from "./examples-index.ts";
import { renderStandardLibrary } from "./standard-library.ts";

export async function withDerivedPages(
  tree: SourceTree,
  options: { engine(): Promise<Engine>; tag: string; warn(message: string): void },
): Promise<SourceTree> {
  const derived = [
    {
      file: "examples/INDEX.md",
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
  return {
    ...tree,
    files: new Set([...tree.files, ...rendered.keys()]),
    read: (file) => rendered.get(file)?.text ?? tree.read(file),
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
