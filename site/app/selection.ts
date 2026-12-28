// Which part of the graphs a line of a manifest belongs to.
type Ranged = { id: string; lines: [number, number] | null };

/** The narrowest entry holding the line. */
export function holderOfLine(entries: Ranged[], line: number): string | null {
  let best: Ranged | null = null;
  for (const entry of entries) {
    if (!entry.lines || line < entry.lines[0] || line > entry.lines[1]) continue;
    if (!best || entry.lines[1] - entry.lines[0] < best.lines![1] - best.lines![0]) best = entry;
  }
  return best?.id ?? null;
}
