// Every address of a built site, requested: a 200, or one redirect that leads straight to a 200.
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";

const AT_ONCE = 12;

/** The files of the built site as the addresses they answer at. */
function builtAddresses(directory: string, relative = ""): string[] {
  return readdirSync(path.join(directory, relative), { withFileTypes: true }).flatMap((entry) => {
    const file = `${relative}/${entry.name}`;
    if (entry.isDirectory()) return builtAddresses(directory, file);
    // Cloudflare reads these two, and serves neither; the 404 page is what an unknown address gets.
    if (/^\/(_redirects|_headers)$/.test(file) || file.endsWith("/404.html")) return [];
    if (!file.endsWith(".html")) return [file];
    const page = file.slice(0, -".html".length);
    return [page === "/index" ? "/" : page];
  });
}

export async function requestAll(
  origin: string,
  output: string,
  listed: Set<string>,
): Promise<{ count: number; failures: string[] }> {
  const failures: string[] = [];
  const redirects = readFileSync(path.join(output, "_redirects"), "utf8")
    .split("\n")
    .filter(Boolean)
    .map((line) => line.split(" "))
    .map(([from, , status]) => [from.replace("*", "build"), Number(status)] as const);
  const temporary = new Map(redirects);
  // A build redirects `/next` away only while no candidate is open. While one is, a listed page may
  // be in the candidate alone.
  const candidateOpen = !temporary.has("/next");
  const pages = new Set([...listed].map((address) => address.split("#")[0]));
  // A heading is forwarded by the page left at the address, so that page is what must answer.
  const addresses = [...new Set([...builtAddresses(output), ...pages, ...temporary.keys()])];

  const get = (url: string) => fetch(new URL(url, origin), { redirect: "manual" });
  const check = async (address: string) => {
    const response = await get(encodeURI(address));
    await response.arrayBuffer();
    if (response.status === 200) return;
    const status = temporary.get(address);
    if (status === undefined && candidateOpen && pages.has(address)) {
      const candidate = await get(encodeURI(`/next${address}`));
      await candidate.arrayBuffer();
      if (candidate.status === 200) return;
    }
    if (status === undefined || response.status !== status) {
      failures.push(`${address} answered ${response.status}`);
      return;
    }
    const location = response.headers.get("location") ?? "";
    // Another host is not this check's to request.
    if (/^https:/.test(location)) return;
    const target = await get(location);
    await target.arrayBuffer();
    if (target.status !== 200) failures.push(`${address} leads to ${location}, which answered ${target.status}`);
  };
  for (let i = 0; i < addresses.length; i += AT_ONCE) {
    await Promise.all(addresses.slice(i, i + AT_ONCE).map(check));
  }

  const unknown = "/no-such-page/at-all";
  const missing = await get(unknown);
  await missing.arrayBuffer();
  if (missing.status !== 404) failures.push(`an unknown address (${unknown}) answered ${missing.status}, not 404`);
  return { count: addresses.length + 1, failures: failures.sort() };
}
