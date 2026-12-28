// `sources.yaml`, `--source` and which tree each source is read from.
import { existsSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { parse } from "yaml";

export type SourceName = "telo" | "platform";

export const SOURCE_NAMES: SourceName[] = ["telo", "platform"];

export const SOURCE_REPOSITORIES: Record<
  SourceName,
  { url: string; tag(version: string): string; release: string; license: string }
> = {
  telo: {
    url: "https://github.com/telorun/telo",
    tag: (version) => `kernel@${version}`,
    release: "telo",
    license: "MIT License",
  },
  platform: {
    url: "https://github.com/telorun/platform",
    tag: (version) => `apps/studio-server@${version}`,
    release: "studio-server",
    license: "Sustainable Use License",
  },
};

export interface Pins {
  telo: { current: string; next?: string };
  platform: { "studio-server": string };
}

export function parsePins(text: string): Pins {
  const value = parse(text) as Partial<Pins> | null;
  const version = (v: unknown, where: string): string => {
    if (typeof v !== "string" || !/^\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?$/.test(v)) {
      throw new Error(`sources.yaml: ${where} must be a version, got ${JSON.stringify(v) ?? "nothing"}`);
    }
    return v;
  };
  const telo = { current: version(value?.telo?.current, "telo.current") } as Pins["telo"];
  if (value?.telo?.next !== undefined) telo.next = version(value.telo.next, "telo.next");
  return {
    telo,
    platform: { "studio-server": version(value?.platform?.["studio-server"], "platform.studio-server") },
  };
}

export function readPins(repositoryRoot: string): Pins {
  return parsePins(readFileSync(path.join(repositoryRoot, "sources.yaml"), "utf8"));
}

export function pinnedVersion(pins: Pins, name: SourceName): string {
  return name === "telo" ? pins.telo.current : pins.platform["studio-server"];
}

export type SourceChoice =
  | { kind: "directory"; directory: string }
  | { kind: "pin"; version: string };

/** `--source name=directory` wins; `dev` then takes a checkout beside the repository; else the pin. */
export function selectSources(options: {
  mode: "dev" | "build";
  overrides: string[];
  pins: Pins;
  repositoryRoot: string;
  /** Where relative `--source` directories start. */
  workingDirectory: string;
  isDirectory?: (directory: string) => boolean;
}): Record<SourceName, SourceChoice> {
  const isDirectory =
    options.isDirectory ?? ((directory) => existsSync(directory) && statSync(directory).isDirectory());
  const overrides = new Map<SourceName, string>();
  for (const override of options.overrides) {
    const split = override.indexOf("=");
    const name = override.slice(0, split) as SourceName;
    if (split < 1 || !SOURCE_NAMES.includes(name)) {
      throw new Error(`--source takes <name>=<directory> with a name of ${SOURCE_NAMES.join(" or ")}, got "${override}"`);
    }
    const directory = path.resolve(options.workingDirectory, override.slice(split + 1));
    if (!isDirectory(directory)) throw new Error(`--source ${name}: ${directory} is not a directory`);
    overrides.set(name, directory);
  }
  const choose = (name: SourceName): SourceChoice => {
    const override = overrides.get(name);
    if (override) return { kind: "directory", directory: override };
    const beside = path.resolve(options.repositoryRoot, "..", name);
    if (options.mode === "dev" && isDirectory(beside)) return { kind: "directory", directory: beside };
    return { kind: "pin", version: pinnedVersion(options.pins, name) };
  };
  return { telo: choose("telo"), platform: choose("platform") };
}
