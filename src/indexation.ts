import type {
  GeneratedPage,
  IndexationDecision,
  IndexationReason,
  IndexationThresholds,
  NormalizedContent,
} from "./types.js";

/**
 * Default thresholds. They are intentionally strict: a programmatic page must
 * earn its place in the index. The way to scale coverage is to add data so more
 * pages clear these bars — never to lower the bars.
 */
export const DEFAULT_THRESHOLDS: IndexationThresholds = {
  minWords: 300,
  minUniqueDataPoints: 3,
  minFaqs: 2,
  minInternalLinks: 2,
  maxSimilarity: 0.7,
  shingleSize: 5,
  bannedPhrases: ["coming soon", "lorem ipsum", "placeholder", "tbd"],
};

/** Options for {@link auditIndexation}. */
export interface AuditOptions {
  /** Overrides merged over {@link DEFAULT_THRESHOLDS}. */
  readonly thresholds?: Partial<IndexationThresholds>;
  /**
   * Similarity is only compared within a group (e.g. same template/dimension
   * shape). Defaults to a single global group.
   */
  readonly group?: (page: GeneratedPage) => string;
}

/** The full rendered text surface used for substance and similarity checks. */
export function pageText(content: NormalizedContent): string {
  const parts: string[] = [content.title, content.headline, content.intro, ...content.body];
  for (const faq of content.faqs) {
    parts.push(faq.question, faq.answer);
  }
  return parts.join(" ").replace(/\s+/g, " ").trim();
}

/** Word count over a normalized text surface. */
export function countWords(text: string): number {
  return text.split(/\s+/).filter(Boolean).length;
}

/** Word-level shingles (k-grams) as a set, the basis of the similarity metric. */
export function shingleSet(text: string, k: number): Set<string> {
  const words = text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .split(/\s+/)
    .filter(Boolean);

  const shingles = new Set<string>();
  if (words.length < k) {
    if (words.length > 0) shingles.add(words.join(" "));
    return shingles;
  }
  for (let i = 0; i + k <= words.length; i++) {
    shingles.add(words.slice(i, i + k).join(" "));
  }
  return shingles;
}

/** Jaccard similarity of two sets: |A ∩ B| / |A ∪ B|. */
export function jaccard(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 && b.size === 0) return 1;
  const [small, big] = a.size <= b.size ? [a, b] : [b, a];
  let intersection = 0;
  for (const item of small) {
    if (big.has(item)) intersection++;
  }
  const union = a.size + b.size - intersection;
  return union === 0 ? 0 : intersection / union;
}

interface Entry {
  readonly page: GeneratedPage;
  readonly group: string;
  readonly words: number;
  readonly shingles: Set<string>;
  readonly distinctData: ReadonlySet<number>;
  uniqueDataPoints: number;
  maxSimilarity: number;
  mostSimilarTo: string | null;
  nearDuplicateOf: string | null;
}

/** Round to avoid float noise so "the same fact" compares equal across pages. */
function roundData(value: number): number {
  return Math.round(value * 1000) / 1000;
}

/**
 * Decide which page of a colliding pair keeps its index eligibility. The
 * stronger page (more words, then more unique data, then lexicographically
 * smaller path as a stable tiebreak) survives; the other is the near-duplicate.
 */
function weaker(a: Entry, b: Entry): Entry {
  if (a.words !== b.words) return a.words < b.words ? a : b;
  if (a.uniqueDataPoints !== b.uniqueDataPoints) {
    return a.uniqueDataPoints < b.uniqueDataPoints ? a : b;
  }
  return a.page.path > b.page.path ? a : b;
}

/**
 * Audit a set of generated pages and return an indexation decision per page.
 *
 * This is the anti-"doorway page" / anti-scaled-content-abuse gate. A page is
 * indexable only when it clears every threshold:
 *
 *  - substance      — enough rendered words;
 *  - unique data    — enough numeric facts that appear on no other page;
 *  - depth          — enough FAQs and internal links;
 *  - originality    — not a near-duplicate of a stronger sibling;
 *  - completeness    — no placeholder/banned phrases.
 *
 * Every decision carries machine-readable reasons and the metrics behind them,
 * so the gate is fully auditable rather than a black box.
 */
export function auditIndexation(
  pages: readonly GeneratedPage[],
  options: AuditOptions = {},
): Map<string, IndexationDecision> {
  const thresholds: IndexationThresholds = { ...DEFAULT_THRESHOLDS, ...options.thresholds };
  const groupOf = options.group ?? (() => "*");

  // Global frequency of each numeric fact: a fact is "unique to a page" when it
  // appears on exactly one page across the whole set.
  const globalDataCount = new Map<number, number>();
  const entries: Entry[] = pages.map((page) => {
    const text = pageText(page.content);
    const distinctData = new Set(page.content.dataPoints.map(roundData));
    for (const value of distinctData) {
      globalDataCount.set(value, (globalDataCount.get(value) ?? 0) + 1);
    }
    return {
      page,
      group: groupOf(page),
      words: countWords(text),
      shingles: shingleSet(text, thresholds.shingleSize),
      distinctData,
      uniqueDataPoints: 0,
      maxSimilarity: 0,
      mostSimilarTo: null,
      nearDuplicateOf: null,
    };
  });

  for (const entry of entries) {
    let unique = 0;
    for (const value of entry.distinctData) {
      if (globalDataCount.get(value) === 1) unique++;
    }
    entry.uniqueDataPoints = unique;
  }

  // Pairwise similarity within each group; record the loser of any collision.
  for (let i = 0; i < entries.length; i++) {
    const a = entries[i]!;
    for (let j = i + 1; j < entries.length; j++) {
      const b = entries[j]!;
      if (a.group !== b.group) continue;

      const similarity = jaccard(a.shingles, b.shingles);
      if (similarity > a.maxSimilarity) {
        a.maxSimilarity = similarity;
        a.mostSimilarTo = b.page.path;
      }
      if (similarity > b.maxSimilarity) {
        b.maxSimilarity = similarity;
        b.mostSimilarTo = a.page.path;
      }
      if (similarity > thresholds.maxSimilarity) {
        const loser = weaker(a, b);
        const winner = loser === a ? b : a;
        if (loser.nearDuplicateOf === null) loser.nearDuplicateOf = winner.page.path;
      }
    }
  }

  const decisions = new Map<string, IndexationDecision>();
  for (const entry of entries) {
    decisions.set(entry.page.path, decide(entry, thresholds));
  }
  return decisions;
}

/** Build the decision for a single audited entry. */
function decide(entry: Entry, thresholds: IndexationThresholds): IndexationDecision {
  const reasons: IndexationReason[] = [];
  const content = entry.page.content;

  if (entry.words < thresholds.minWords) {
    reasons.push({
      code: "THIN_CONTENT",
      message: `${entry.words} words (< ${thresholds.minWords})`,
    });
  }
  if (entry.uniqueDataPoints < thresholds.minUniqueDataPoints) {
    reasons.push({
      code: "INSUFFICIENT_UNIQUE_DATA",
      message: `${entry.uniqueDataPoints} unique data points (< ${thresholds.minUniqueDataPoints})`,
    });
  }
  if (content.faqs.length < thresholds.minFaqs) {
    reasons.push({
      code: "INSUFFICIENT_FAQS",
      message: `${content.faqs.length} FAQs (< ${thresholds.minFaqs})`,
    });
  }
  if (content.links.length < thresholds.minInternalLinks) {
    reasons.push({
      code: "INSUFFICIENT_LINKS",
      message: `${content.links.length} internal links (< ${thresholds.minInternalLinks})`,
    });
  }

  const haystack = pageText(content).toLowerCase();
  for (const phrase of thresholds.bannedPhrases) {
    if (haystack.includes(phrase.toLowerCase())) {
      reasons.push({ code: "BANNED_PHRASE", message: `contains banned phrase "${phrase}"` });
    }
  }

  if (entry.nearDuplicateOf !== null) {
    reasons.push({
      code: "NEAR_DUPLICATE",
      message: `${(entry.maxSimilarity * 100).toFixed(0)}% similar to ${entry.nearDuplicateOf}`,
    });
  }

  return {
    path: entry.page.path,
    indexable: reasons.length === 0,
    reasons,
    metrics: {
      words: entry.words,
      uniqueDataPoints: entry.uniqueDataPoints,
      faqs: content.faqs.length,
      internalLinks: content.links.length,
      maxSimilarity: entry.maxSimilarity,
      mostSimilarTo: entry.mostSimilarTo,
    },
  };
}

/** Convenience filter: the pages that cleared the audit, in input order. */
export function indexablePages(
  pages: readonly GeneratedPage[],
  decisions: Map<string, IndexationDecision>,
): GeneratedPage[] {
  return pages.filter((page) => decisions.get(page.path)?.indexable === true);
}
