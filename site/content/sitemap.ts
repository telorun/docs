export const ORIGIN = "https://docs.telo.run";

export function sitemap(entries: { url: string; lastmod: string }[]): string {
  const rows = entries.map((e) => `  <url><loc>${e.url}</loc><lastmod>${e.lastmod}</lastmod></url>`);
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${rows.join("\n")}\n</urlset>\n`;
}

export const ROBOTS = `User-agent: *\nAllow: /\n\nSitemap: ${ORIGIN}/sitemap.xml\n`;
