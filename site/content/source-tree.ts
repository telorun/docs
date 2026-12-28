// The files of one source: what exists, what it says, when it last changed.
import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";

const SKIPPED_DIRECTORIES = new Set(["node_modules", "dist", "target"]);

export interface SourceTree {
  directory: string;
  /** Repository-relative posix paths: tracked and new files, never ignored ones. */
  files: Set<string>;
  directories: Set<string>;
  read(file: string): string;
  /** `YYYY-MM-DD` of the last commit touching the file, or of its edit when uncommitted. */
  lastChanged(file: string): string;
}

export function git(directory: string, args: string[]): string {
  // No optional locks: a status polled here must not make the author's own git command fail.
  return execFileSync("git", ["--no-optional-locks", "-C", directory, ...args], {
    encoding: "utf8",
    maxBuffer: 256 * 1024 * 1024,
    stdio: ["ignore", "pipe", "pipe"],
  });
}

/** Whether the directory is the top of a git checkout (not merely inside one). */
export function isCheckout(directory: string): boolean {
  return existsSync(path.join(directory, ".git"));
}

/** For a directory git does not describe. `build` is a package's output only beside its manifest. */
function walk(root: string, relative: string, into: string[]): void {
  const entries = readdirSync(path.join(root, relative), { withFileTypes: true });
  const isPackage = entries.some((entry) => entry.name === "package.json");
  for (const entry of entries) {
    const file = relative ? `${relative}/${entry.name}` : entry.name;
    if (entry.isDirectory()) {
      const skipped = SKIPPED_DIRECTORIES.has(entry.name) || (isPackage && entry.name === "build");
      if (!entry.name.startsWith(".") && !skipped) walk(root, file, into);
    } else if (entry.isFile()) {
      into.push(file);
    }
  }
}

function listFiles(directory: string): string[] {
  if (isCheckout(directory)) {
    const listed = git(directory, ["ls-files", "-z", "--cached", "--others", "--exclude-standard"]).split("\0");
    const deleted = new Set(git(directory, ["ls-files", "-z", "--deleted"]).split("\0"));
    return listed.filter((file) => file && !deleted.has(file));
  }
  const files: string[] = [];
  walk(directory, "", files);
  return files;
}

const historyCache = new Map<string, Map<string, string>>();

function commitDates(directory: string): Map<string, string> {
  const head = git(directory, ["rev-parse", "HEAD"]).trim();
  const key = `${directory}@${head}`;
  const cached = historyCache.get(key);
  if (cached) return cached;
  const dates = new Map<string, string>();
  let date = "";
  const log = git(directory, ["-c", "core.quotePath=false", "log", "--no-renames", "--format=%x01%cs", "--name-only"]);
  for (const line of log.split("\n")) {
    if (line.startsWith("\x01")) date = line.slice(1);
    else if (line && !dates.has(line)) dates.set(line, date);
  }
  historyCache.set(key, dates);
  return dates;
}

const STABLE = "raw.githubusercontent.com/telorun/telo/stable/";

/** The tree with telo's `stable` files, which a page tells its reader to run, named at one release. */
export function atTeloRelease(tree: SourceTree, version: string): SourceTree {
  const release = `raw.githubusercontent.com/telorun/telo/refs/tags/v${version}/`;
  return {
    ...tree,
    read: (file) => (file.endsWith(".md") ? tree.read(file).replaceAll(STABLE, release) : tree.read(file)),
  };
}

export function openSourceTree(directory: string): SourceTree {
  const files = new Set(listFiles(directory));
  const directories = new Set<string>([""]);
  for (const file of files) {
    for (let at = file.lastIndexOf("/"); at > 0; at = file.lastIndexOf("/", at - 1)) {
      directories.add(file.slice(0, at));
    }
  }
  let dirty: Set<string> | null = null;
  const editDate = (file: string) => statSync(path.join(directory, file)).mtime.toISOString().slice(0, 10);
  return {
    directory,
    files,
    directories,
    read: (file) => readFileSync(path.join(directory, file), "utf8"),
    lastChanged(file) {
      if (!isCheckout(directory)) return editDate(file);
      dirty ??= new Set(
        git(directory, ["ls-files", "-z", "--modified", "--others", "--exclude-standard"]).split("\0"),
      );
      return dirty.has(file) ? editDate(file) : (commitDates(directory).get(file) ?? editDate(file));
    },
  };
}
