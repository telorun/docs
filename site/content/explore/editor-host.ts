// An in-process editor host for one telo version's language server: LSP messages both ways, the
// engine's `telo/*` requests answered from the version's source tree. It speaks only the editor
// protocol.
import path from "node:path";

import type { LanguageServerModule } from "../engine.ts";
import type { SourceTree } from "../source-tree.ts";

const TREE_ROOT = "/telo";
const PAGE_ROOT = "/page";
/** A standard library ref, its version and pin ignored: the tree holds the version the page shows. */
const LIBRARY_REF = /^oci:\/\/ghcr\.io\/telorun\/([a-z0-9][a-z0-9-]*)(@[^#/]*)?(#.*)?$/;
const ANSWER_MILLISECONDS = 120_000;

interface Message {
  jsonrpc: "2.0";
  id?: number;
  method?: string;
  params?: any;
  result?: any;
  error?: { message: string };
}

export interface OpenManifest {
  viewModel: any;
  /** The hover's Markdown at a position, or null. */
  hover(line: number, character: number): Promise<string | null>;
  close(): void;
}

const uriOfPath = (file: string) => `file://${file.split("/").map(encodeURIComponent).join("/")}`;
const pathOfUri = (uri: string) => decodeURIComponent(new URL(uri).pathname);

export class EditorHost {
  private readonly pending = new Map<number, (message: Message) => void>();
  private readonly listeners: ((event: { data: unknown }) => void)[] = [];
  private readonly documents = new Map<string, string>();
  private readonly analysed = new Map<string, () => void>();
  private nextId = 1;
  private opened = 0;
  private initialized: Promise<void> | null = null;
  /** What the engine logged as a warning or error since the last take. */
  private logged: string[] = [];

  private readonly server: LanguageServerModule;
  private readonly tree: SourceTree;

  constructor(server: LanguageServerModule, tree: SourceTree) {
    this.server = server;
    this.tree = tree;
  }

  takeLog(): string[] {
    return this.logged.splice(0);
  }

  async open(text: string): Promise<OpenManifest> {
    await this.initialize();
    const file = `${PAGE_ROOT}/${++this.opened}/telo.yaml`;
    const uri = uriOfPath(file);
    this.documents.set(file, text);
    const ready = new Promise<void>((resolve) => this.analysed.set(uri, resolve));
    this.notify("textDocument/didOpen", { textDocument: { uri, languageId: "telo", version: 1, text } });
    const close = () => {
      this.notify("textDocument/didClose", { textDocument: { uri } });
      this.documents.delete(file);
      this.analysed.delete(uri);
    };
    try {
      await this.within(ready, "analyse the manifest");
      const viewModel = await this.request("telo/viewModel", { owner: uri });
      return {
        viewModel,
        close,
        hover: async (line, character) => {
          const hover = await this.request("textDocument/hover", { textDocument: { uri }, position: { line, character } });
          return hover ? String(hover.contents?.value ?? hover.contents) : null;
        },
      };
    } catch (error) {
      close();
      throw error;
    }
  }

  private initialize(): Promise<void> {
    this.initialized ??= (async () => {
      this.server.serve({
        postMessage: (message: unknown) => {
          const copy = structuredClone(message) as Message;
          setImmediate(() => this.receive(copy));
        },
        addEventListener: (_type: "message", listener: (event: { data: unknown }) => void) => {
          this.listeners.push(listener);
        },
      });
      await this.request("initialize", { processId: null, rootUri: null, capabilities: {} });
      this.notify("initialized", {});
    })();
    return this.initialized;
  }

  private async within<T>(work: Promise<T>, what: string): Promise<T> {
    let timer: NodeJS.Timeout | undefined;
    const late = new Promise<never>((_, reject) => {
      timer = setTimeout(
        () => reject(new Error(`the telo engine did not ${what} within ${ANSWER_MILLISECONDS / 1000} s`)),
        ANSWER_MILLISECONDS,
      );
    });
    try {
      return await Promise.race([work, late]);
    } finally {
      clearTimeout(timer);
    }
  }

  private send(message: Message): void {
    const copy = structuredClone(message);
    setImmediate(() => {
      for (const listener of this.listeners) listener({ data: copy });
    });
  }

  private notify(method: string, params: unknown): void {
    this.send({ jsonrpc: "2.0", method, params });
  }

  private request(method: string, params: unknown): Promise<any> {
    const id = this.nextId++;
    const answer = new Promise<any>((resolve, reject) => {
      this.pending.set(id, (m) => (m.error ? reject(new Error(m.error.message)) : resolve(m.result)));
      this.send({ jsonrpc: "2.0", id, method, params });
    });
    return this.within(answer, `answer ${method}`);
  }

  private receive(message: Message): void {
    if (message.method === undefined) {
      const settle = this.pending.get(message.id!);
      this.pending.delete(message.id!);
      settle?.(message);
    } else if (message.id !== undefined) {
      try {
        this.send({ jsonrpc: "2.0", id: message.id, result: this.answer(message.method, message.params) });
      } catch (error) {
        const reason = (error as Error).message;
        this.logged.push(`${message.method}: ${reason}`);
        this.send({ jsonrpc: "2.0", id: message.id, error: { code: -32603, message: reason } } as Message);
      }
    } else if (message.method === "telo/viewModelChanged") {
      this.analysed.get(message.params.owner)?.();
    } else if (message.method === "window/logMessage" && message.params.type <= 2) {
      this.logged.push(message.params.message);
    }
  }

  private treeFile(file: string): string | null {
    if (!file.startsWith(`${TREE_ROOT}/`)) return null;
    return file.slice(TREE_ROOT.length + 1);
  }

  private kindOfEntry(file: string): "file" | "directory" | null {
    if (this.documents.has(file)) return "file";
    if ([...this.documents.keys()].some((document) => path.posix.dirname(document) === file)) return "directory";
    const inTree = file === TREE_ROOT ? "" : this.treeFile(file);
    if (inTree === null) return null;
    return this.tree.files.has(inTree) ? "file" : this.tree.directories.has(inTree) ? "directory" : null;
  }

  private read(uri: string): { uri: string; text: string } | null {
    const library = LIBRARY_REF.exec(uri);
    let file: string;
    if (library) file = `${TREE_ROOT}/modules/${library[1]}/telo.yaml`;
    else if (uri.startsWith("file:")) file = pathOfUri(uri);
    else return null;
    if (this.kindOfEntry(file) === "directory") file = `${file}/telo.yaml`;
    if (this.kindOfEntry(file) !== "file") return null;
    return { uri: uriOfPath(file), text: this.documents.get(file) ?? this.tree.read(this.treeFile(file)!) };
  }

  private list(directory: string): { name: string; kind: "file" | "directory" }[] | null {
    if (this.kindOfEntry(directory) !== "directory") return null;
    const entries = new Map<string, "file" | "directory">();
    const prefix = `${directory}/`;
    const under = [...this.documents.keys(), ...[...this.tree.files].map((f) => `${TREE_ROOT}/${f}`)];
    for (const file of under) {
      if (!file.startsWith(prefix)) continue;
      const [name, ...rest] = file.slice(prefix.length).split("/");
      entries.set(name, rest.length > 0 ? "directory" : "file");
    }
    return [...entries].map(([name, kind]) => ({ name, kind }));
  }

  private answer(method: string, params: any): unknown {
    switch (method) {
      case "telo/read":
        return this.read(params.uri);
      case "telo/exists":
        return this.kindOfEntry(path.posix.resolve(path.posix.dirname(pathOfUri(params.base)), params.relative)) !== null;
      case "telo/listDirectory":
        return this.list(pathOfUri(params.uri));
      case "telo/hub/searchRefs":
      case "telo/hub/listVersions":
        return [];
      default:
        return null;
    }
  }
}
