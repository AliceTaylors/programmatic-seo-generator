/**
 * Core domain types for the programmatic SEO generator.
 *
 * The mental model is deliberately small:
 *
 *   Dimension  ->  a set of interchangeable values (e.g. every `location`)
 *   Combination -> one value picked from each dimension (location x service)
 *   PageContent -> the concrete, unique content a combination renders to
 *   GeneratedPage -> a combination + its content + a real `lastmod`
 *
 * Everything is data-in / data-out. There is no I/O, no framework coupling and
 * no global state, so every stage is a pure function you can unit-test.
 */

/** A single selectable value inside a {@link Dimension}. */
export interface DimensionValue {
  /** URL-safe slug segment, e.g. `"new-haven"`. Must be unique within its dimension. */
  readonly slug: string;
  /** Human-readable label used in copy and metadata, e.g. `"New Haven"`. */
  readonly label: string;
  /** Arbitrary structured data attached to this value and handed to the renderer. */
  readonly data?: Readonly<Record<string, unknown>>;
}

/** A named axis of variation, e.g. `location` or `service`. */
export interface Dimension {
  /** Stable key referenced by templates and path building, e.g. `"location"`. */
  readonly key: string;
  /** The values this dimension can take. */
  readonly values: readonly DimensionValue[];
}

/**
 * One value chosen from each dimension, keyed by dimension key.
 * A combination is the input a single page is rendered from.
 */
export type Combination = Readonly<Record<string, DimensionValue>>;

/** A single question/answer pair, optionally surfaced as FAQPage JSON-LD. */
export interface FaqItem {
  readonly question: string;
  readonly answer: string;
}

/**
 * Content produced by a renderer for one combination. Array fields are optional
 * for ergonomics and normalized to concrete arrays during generation.
 */
export interface PageContent {
  /** Unique page title (metadata + <title>). */
  readonly title: string;
  /** Unique meta description. */
  readonly description: string;
  /** The single H1 for the page. */
  readonly headline: string;
  /** Lead paragraph. Contributes to the substance check. */
  readonly intro: string;
  /** Additional unique text blocks (paragraphs, sections). */
  readonly body?: readonly string[];
  /** Contextual FAQs, counted by the indexation audit and usable as JSON-LD. */
  readonly faqs?: readonly FaqItem[];
  /**
   * Distinct numeric facts shown on the page (prices, counts, distances...).
   * Used to prove a page carries data unique to its row, not boilerplate.
   */
  readonly dataPoints?: readonly number[];
  /** Internal link targets (paths) this page renders. */
  readonly links?: readonly string[];
  /** Real last-modified timestamp. Falls back to the generator clock when omitted. */
  readonly lastmod?: Date;
}

/** {@link PageContent} with every array field resolved to a concrete value. */
export interface NormalizedContent {
  readonly title: string;
  readonly description: string;
  readonly headline: string;
  readonly intro: string;
  readonly body: readonly string[];
  readonly faqs: readonly FaqItem[];
  readonly dataPoints: readonly number[];
  readonly links: readonly string[];
}

/** A rendered page: its route, the combination behind it, its content and lastmod. */
export interface GeneratedPage {
  /** Absolute path beginning with `/`, e.g. `"/plumbing/new-haven"`. */
  readonly path: string;
  /** The dimension values this page was generated from. */
  readonly combination: Combination;
  /** Normalized, render-ready content. */
  readonly content: NormalizedContent;
  /** Real last-modified date used for `<lastmod>` in the sitemap. */
  readonly lastmod: Date;
}

/** Context handed to a {@link PageRenderer}. */
export interface RenderContext {
  readonly combination: Combination;
  readonly path: string;
}

/**
 * Turns a combination into page content. Return `null` to skip an invalid or
 * nonsensical combination (e.g. a service not offered in a location) so it never
 * becomes a page at all.
 */
export type PageRenderer = (context: RenderContext) => PageContent | null;

/** Tunable, auditable thresholds that decide whether a page may be indexed. */
export interface IndexationThresholds {
  /** Minimum rendered word count for a substantial page. */
  readonly minWords: number;
  /** Minimum count of numeric facts that appear on no other page. */
  readonly minUniqueDataPoints: number;
  /** Minimum number of FAQs. */
  readonly minFaqs: number;
  /** Minimum number of internal links. */
  readonly minInternalLinks: number;
  /**
   * Maximum allowed Jaccard shingle similarity to a sibling before the weaker
   * of the two pages is treated as a near-duplicate and dropped from the index.
   */
  readonly maxSimilarity: number;
  /** Shingle length (in words) used by the similarity check. */
  readonly shingleSize: number;
  /** Substrings whose presence marks a page as unfinished/placeholder. */
  readonly bannedPhrases: readonly string[];
}

/** A machine-readable reason a page failed the indexation audit. */
export interface IndexationReason {
  readonly code: IndexationReasonCode;
  readonly message: string;
}

/** Stable reason codes so callers can branch without string matching prose. */
export type IndexationReasonCode =
  | "THIN_CONTENT"
  | "INSUFFICIENT_UNIQUE_DATA"
  | "INSUFFICIENT_FAQS"
  | "INSUFFICIENT_LINKS"
  | "BANNED_PHRASE"
  | "NEAR_DUPLICATE";

/** Observable metrics behind an indexation decision, for auditing/dashboards. */
export interface IndexationMetrics {
  readonly words: number;
  readonly uniqueDataPoints: number;
  readonly faqs: number;
  readonly internalLinks: number;
  readonly maxSimilarity: number;
  readonly mostSimilarTo: string | null;
}

/** The full, auditable outcome for one page. */
export interface IndexationDecision {
  readonly path: string;
  /** `true` only when the page cleared every threshold. */
  readonly indexable: boolean;
  /** Empty when indexable; otherwise every failing reason. */
  readonly reasons: readonly IndexationReason[];
  readonly metrics: IndexationMetrics;
}
