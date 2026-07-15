import { buildPath, combineDimensions } from "./dimensions.js";
import type {
  Dimension,
  GeneratedPage,
  NormalizedContent,
  PageContent,
  PageRenderer,
} from "./types.js";

/** Options for {@link generatePages}. */
export interface GenerateOptions {
  /** The axes of variation. Their order is the path segment order. */
  readonly dimensions: readonly Dimension[];
  /** Path prefix for every page, e.g. `"/services"`. Defaults to `""` (root). */
  readonly basePath?: string;
  /** Turns a combination into content, or `null` to skip it. */
  readonly render: PageRenderer;
  /** Clock used for `lastmod` when content omits one. Injectable for tests. */
  readonly now?: () => Date;
}

/** Fill in optional array fields so downstream stages never see `undefined`. */
function normalize(content: PageContent): NormalizedContent {
  return {
    title: content.title,
    description: content.description,
    headline: content.headline,
    intro: content.intro,
    body: content.body ?? [],
    faqs: content.faqs ?? [],
    dataPoints: content.dataPoints ?? [],
    links: content.links ?? [],
  };
}

/**
 * Generate one page per dimension combination.
 *
 * Combinations the renderer rejects (returns `null`) produce no page. Every
 * produced page has a unique path; a collision throws immediately rather than
 * silently overwriting, because duplicate routes are a hard SEO defect.
 *
 * Note: generation does not decide indexability. It only materializes
 * candidate pages — {@link auditIndexation} is the gate.
 */
export function generatePages(options: GenerateOptions): GeneratedPage[] {
  const basePath = options.basePath ?? "";
  const clock = options.now ?? (() => new Date());
  const order = options.dimensions.map((dimension) => dimension.key);

  const pages: GeneratedPage[] = [];
  const seen = new Set<string>();

  for (const combination of combineDimensions(options.dimensions)) {
    const path = buildPath(basePath, combination, order);
    const content = options.render({ combination, path });
    if (content === null) continue;

    if (seen.has(path)) {
      throw new Error(`Duplicate page path generated: ${path}`);
    }
    seen.add(path);

    pages.push({
      path,
      combination,
      content: normalize(content),
      lastmod: content.lastmod ?? clock(),
    });
  }

  return pages;
}
