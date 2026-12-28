import path from "node:path";

export const repositoryRoot = path.resolve(import.meta.dirname, "..", "..");
export const siteDirectory = path.join(repositoryRoot, "site");

/** pnpm runs a script from the package; relative arguments start where it was typed. */
export const workingDirectory = process.env.INIT_CWD ?? process.cwd();

/** `dev`'s own `--port`, and the arguments that are left. */
export function portOption(argv: string[], fallback: number): { port: number; rest: string[] } {
  let port = fallback;
  const rest: string[] = [];
  for (let i = 0; i < argv.length; i++) {
    const separate = argv[i] === "--port";
    if (!separate && !argv[i].startsWith("--port=")) {
      rest.push(argv[i]);
      continue;
    }
    const value = separate ? (argv[++i] ?? "") : argv[i].slice("--port=".length);
    port = Number(value);
    if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error(`--port takes a port number, not "${value}"`);
  }
  return { port, rest };
}

export function sourceOverrides(argv: string[]): string[] {
  const overrides: string[] = [];
  for (let i = 0; i < argv.length; i++) {
    const argument = argv[i];
    if (argument === "--") continue;
    if (argument === "--source" && argv[i + 1] !== undefined) overrides.push(argv[++i]);
    else if (argument.startsWith("--source=")) overrides.push(argument.slice("--source=".length));
    else throw new Error(`unknown argument "${argument}"; a source is chosen with --source <name>=<directory>`);
  }
  return overrides;
}
