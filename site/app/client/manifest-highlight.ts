// A checked manifest in the colours of the page's code blocks: the same grammar and themes.
import { createHighlighterCore } from "shiki/core";
import { createJavaScriptRegexEngine } from "shiki/engine/javascript";
import yaml from "shiki/langs/yaml.mjs";
import dark from "shiki/themes/dark-plus.mjs";
import light from "shiki/themes/light-plus.mjs";

export async function loadManifestHighlighter(base: string): Promise<(manifest: string) => string> {
  const response = await fetch(`${base}/telo.tmLanguage.json`);
  if (!response.ok) throw new Error(`${base}/telo.tmLanguage.json: ${response.status}`);
  const shiki = await createHighlighterCore({
    themes: [light, dark],
    langs: [...yaml, { ...(await response.json()), name: "telo" }],
    engine: createJavaScriptRegexEngine({ forgiving: true }),
  });
  return (manifest) =>
    shiki.codeToHtml(manifest, {
      lang: "telo",
      themes: { light: "light-plus", dark: "dark-plus" },
      defaultColor: false,
      transformers: [
        {
          pre(node) {
            delete node.properties.style;
          },
        },
      ],
    });
}
