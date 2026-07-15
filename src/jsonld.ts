import type { FaqItem } from "./types.js";

/** A JSON-LD document is just a plain JSON object with an `@context`. */
export type JsonLd = Record<string, unknown>;

/** One crumb in a breadcrumb trail. */
export interface BreadcrumbItem {
  readonly name: string;
  /** Absolute URL for the crumb. */
  readonly url: string;
}

/**
 * Build a schema.org `BreadcrumbList`. Positions are 1-based and follow input
 * order (root first). Only emit this when the breadcrumb is actually rendered
 * on the page — structured data must reflect visible content.
 */
export function breadcrumbJsonLd(items: readonly BreadcrumbItem[]): JsonLd {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: items.map((item, index) => ({
      "@type": "ListItem",
      position: index + 1,
      name: item.name,
      item: item.url,
    })),
  };
}

/**
 * Build a schema.org `FAQPage` from FAQs. Returns `null` when there are no FAQs,
 * so callers never emit an empty (and invalid) FAQPage block.
 */
export function faqPageJsonLd(faqs: readonly FaqItem[]): JsonLd | null {
  if (faqs.length === 0) return null;
  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: faqs.map((faq) => ({
      "@type": "Question",
      name: faq.question,
      acceptedAnswer: {
        "@type": "Answer",
        text: faq.answer,
      },
    })),
  };
}

/**
 * Serialize a JSON-LD object for embedding in a `<script type="application/ld+json">`
 * tag. `<` is escaped to `<` to prevent premature script-tag termination.
 */
export function serializeJsonLd(jsonLd: JsonLd): string {
  return JSON.stringify(jsonLd).replace(/</g, "\\u003c");
}
