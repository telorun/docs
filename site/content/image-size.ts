// The intrinsic size of an image file, so a page reserves its space before it loads.
import { readFileSync } from "node:fs";

export function imageSize(file: string): { width: number; height: number } | null {
  const data = readFileSync(file);
  if (file.endsWith(".png")) return { width: data.readUInt32BE(16), height: data.readUInt32BE(20) };
  if (file.endsWith(".gif")) return { width: data.readUInt16LE(6), height: data.readUInt16LE(8) };
  if (file.endsWith(".svg")) {
    const tag = /<svg[^>]*>/.exec(data.toString("utf8"))?.[0] ?? "";
    const box = /viewBox="\s*[-\d.]+[ ,]+[-\d.]+[ ,]+([\d.]+)[ ,]+([\d.]+)/.exec(tag);
    const width = /\swidth="([\d.]+)(px)?"/.exec(tag)?.[1];
    const height = /\sheight="([\d.]+)(px)?"/.exec(tag)?.[1];
    if (width && height) return { width: Math.round(+width), height: Math.round(+height) };
    if (box) return { width: Math.round(+box[1]), height: Math.round(+box[2]) };
  }
  return null;
}
