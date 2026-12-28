// The Pagefind index of one edition's records.
import * as pagefind from "pagefind";

import type { SearchRecord } from "./records.ts";

export async function writeSearchIndex(records: SearchRecord[], outputPath: string): Promise<void> {
  const fail = (errors: string[]) => {
    if (errors.length > 0) throw new Error(`the search index could not be built: ${errors.join("; ")}`);
  };
  try {
    const { index, errors } = await pagefind.createIndex({ forceLanguage: "en" });
    fail(errors);
    for (const record of records) {
      const added = await index!.addCustomRecord({
        url: record.url,
        content: `${record.title}. ${record.text || record.description}`,
        language: "en",
        meta: { title: record.title, type: record.type, page: record.page },
      });
      fail(added.errors);
    }
    fail((await index!.writeFiles({ outputPath })).errors);
  } finally {
    await pagefind.close();
  }
}
