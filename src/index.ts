/**
 * programmatic-seo-generator
 *
 * A dependency-free TypeScript library for building programmatic ("pSEO") pages
 * the responsible way: generate pages from combinable dimensions, then gate them
 * through an auditable indexation threshold so only pages that carry genuine,
 * unique value reach your sitemap and the search index.
 */

export * from "./types.js";
export * from "./dimensions.js";
export * from "./generator.js";
export * from "./indexation.js";
export * from "./metadata.js";
export * from "./sitemap.js";
export * from "./jsonld.js";

import { generatePages, type GenerateOptions } from "./generator.js";
import { auditIndexation, indexablePages, type AuditOptions } from "./indexation.js";
import { findMetadataConflicts, type MetadataConflict } from "./metadata.js";
import { generateSitemap, type SitemapOptions } from "./sitemap.js";
import type { GeneratedPage, IndexationDecision } from "./types.js";

/** Options for {@link buildProgrammaticSite}. */
export interface BuildOptions extends GenerateOptions {
  /** Origin used for sitemap URLs, e.g. `"https://example.com"`. */
  readonly baseUrl: string;
  /** Threshold + grouping overrides for the indexation audit. */
  readonly audit?: AuditOptions;
  /** Optional sitemap `changefreq`/`priority`. */
  readonly sitemap?: Pick<SitemapOptions, "changefreq" | "priority">;
}

/** The fully computed result of the end-to-end pipeline. */
export interface ProgrammaticSite {
  /** Every generated candidate page. */
  readonly pages: readonly GeneratedPage[];
  /** Indexation decision per page path. */
  readonly decisions: ReadonlyMap<string, IndexationDecision>;
  /** The subset of pages that cleared the audit. */
  readonly indexable: readonly GeneratedPage[];
  /** Metadata (title/description) collisions across all pages. */
  readonly metadataConflicts: readonly MetadataConflict[];
  /** Render the sitemap containing only indexable pages. */
  sitemap(): string;
}

/**
 * Run the whole pipeline in one call: generate -> audit -> report.
 *
 * ```ts
 * const site = buildProgrammaticSite({
 *   baseUrl: "https://example.com",
 *   dimensions: [locations, services],
 *   render: renderServiceInLocation,
 * });
 * site.indexable.length;      // pages good enough to index
 * site.metadataConflicts;     // duplicate titles/descriptions, if any
 * fs.writeFileSync("sitemap.xml", site.sitemap());
 * ```
 */
export function buildProgrammaticSite(options: BuildOptions): ProgrammaticSite {
  const pages = generatePages(options);
  const decisions = auditIndexation(pages, options.audit);
  const indexable = indexablePages(pages, decisions);
  const metadataConflicts = findMetadataConflicts(pages);

  return {
    pages,
    decisions,
    indexable,
    metadataConflicts,
    sitemap: () =>
      generateSitemap(pages, decisions, {
        baseUrl: options.baseUrl,
        changefreq: options.sitemap?.changefreq,
        priority: options.sitemap?.priority,
      }),
  };
}
