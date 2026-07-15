import type { GeneratedPage, IndexationDecision } from "./types.js";

/** Standard `<changefreq>` values. */
export type ChangeFrequency =
  | "always"
  | "hourly"
  | "daily"
  | "weekly"
  | "monthly"
  | "yearly"
  | "never";

/** Options for {@link generateSitemap}. */
export interface SitemapOptions {
  /** Origin without a trailing slash, e.g. `"https://example.com"`. */
  readonly baseUrl: string;
  /** Optional `<changefreq>` applied to every URL. */
  readonly changefreq?: ChangeFrequency;
  /** Optional `<priority>` (0.0–1.0) applied to every URL. */
  readonly priority?: number;
}

/** Minimal XML text escaping for URLs embedded in `<loc>`. */
function xmlEscape(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

/** `<lastmod>` is emitted as a W3C date (YYYY-MM-DD). */
function formatLastmod(date: Date): string {
  return date.toISOString().slice(0, 10);
}

/**
 * Render a `sitemap.xml` that contains ONLY indexable pages.
 *
 * This is the payoff of the indexation audit: search engines never see the
 * routes we ourselves judged too thin to index, so the sitemap is an honest,
 * curated list rather than a dump of every generated combination. Each entry
 * carries the page's real `lastmod`.
 */
export function generateSitemap(
  pages: readonly GeneratedPage[],
  decisions: Map<string, IndexationDecision>,
  options: SitemapOptions,
): string {
  const origin = options.baseUrl.replace(/\/+$/, "");
  const included = pages.filter((page) => decisions.get(page.path)?.indexable === true);

  const urls = included.map((page) => {
    const loc = xmlEscape(`${origin}${page.path}`);
    const lines = [`    <loc>${loc}</loc>`, `    <lastmod>${formatLastmod(page.lastmod)}</lastmod>`];
    if (options.changefreq) lines.push(`    <changefreq>${options.changefreq}</changefreq>`);
    if (options.priority !== undefined) {
      lines.push(`    <priority>${options.priority.toFixed(1)}</priority>`);
    }
    return `  <url>\n${lines.join("\n")}\n  </url>`;
  });

  return (
    `<?xml version="1.0" encoding="UTF-8"?>\n` +
    `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n` +
    `${urls.join("\n")}\n` +
    `</urlset>\n`
  );
}
