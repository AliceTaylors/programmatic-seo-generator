import assert from "node:assert/strict";
import { test } from "node:test";

import {
  auditIndexation,
  countWords,
  DEFAULT_THRESHOLDS,
  generatePages,
  indexablePages,
  jaccard,
  shingleSet,
} from "../src/index.js";
import type { Dimension, PageContent } from "../src/index.js";

/** Build a page with `n` words of body filler for substance. */
function filler(words: number): string {
  return Array.from({ length: words }, (_, i) => `word${i}`).join(" ");
}

/** A single-page generator fixture for isolated audits. */
function pageWith(content: Partial<PageContent> & { title: string }): PageContent {
  return {
    description: "desc",
    headline: "H1",
    intro: "intro",
    body: [],
    faqs: [
      { question: "q1", answer: "a1" },
      { question: "q2", answer: "a2" },
    ],
    dataPoints: [1, 2, 3],
    links: ["/a", "/b"],
    lastmod: new Date("2026-01-01"),
    ...content,
  };
}

test("jaccard and shingles behave", () => {
  assert.equal(jaccard(new Set(), new Set()), 1);
  assert.equal(jaccard(new Set(["a"]), new Set(["b"])), 0);
  assert.equal(jaccard(new Set(["a", "b"]), new Set(["a", "b"])), 1);
  const s = shingleSet("one two three four five six", 5);
  assert.equal(s.size, 2);
  assert.equal(countWords("  a  b   c "), 3);
});

test("a substantial, unique page is indexable", () => {
  const dims: Dimension[] = [
    { key: "x", values: [{ slug: "solo", label: "Solo" }] },
  ];
  const pages = generatePages({
    dimensions: dims,
    render: () =>
      pageWith({
        title: "Solo page",
        body: [filler(400)],
        dataPoints: [11.1, 22.2, 33.3, 44.4],
      }),
  });
  const decisions = auditIndexation(pages);
  const d = decisions.get("/solo")!;
  assert.equal(d.indexable, true);
  assert.equal(d.reasons.length, 0);
  assert.ok(d.metrics.words >= DEFAULT_THRESHOLDS.minWords);
});

test("thin content is noindex with a THIN_CONTENT reason", () => {
  const pages = generatePages({
    dimensions: [{ key: "x", values: [{ slug: "thin", label: "Thin" }] }],
    render: () => pageWith({ title: "Thin", body: [filler(10)], dataPoints: [9, 8, 7] }),
  });
  const d = auditIndexation(pages).get("/thin")!;
  assert.equal(d.indexable, false);
  assert.ok(d.reasons.some((r) => r.code === "THIN_CONTENT"));
});

test("insufficient unique data points blocks indexing", () => {
  const pages = generatePages({
    dimensions: [{ key: "x", values: [{ slug: "p", label: "P" }] }],
    render: () => pageWith({ title: "P", body: [filler(400)], dataPoints: [1] }),
  });
  const d = auditIndexation(pages).get("/p")!;
  assert.equal(d.indexable, false);
  assert.ok(d.reasons.some((r) => r.code === "INSUFFICIENT_UNIQUE_DATA"));
});

test("banned phrase forces noindex", () => {
  const pages = generatePages({
    dimensions: [{ key: "x", values: [{ slug: "soon", label: "Soon" }] }],
    render: () =>
      pageWith({
        title: "Coming Soon page",
        body: [filler(400), "This section is coming soon."],
        dataPoints: [5, 6, 7, 8],
      }),
  });
  const d = auditIndexation(pages).get("/soon")!;
  assert.equal(d.indexable, false);
  assert.ok(d.reasons.some((r) => r.code === "BANNED_PHRASE"));
});

test("near-duplicate siblings: only the stronger page survives", () => {
  // Two pages with identical body text; A has more unique data than B.
  const shared = filler(400);
  const pages = generatePages({
    dimensions: [
      {
        key: "x",
        values: [
          { slug: "aaa", label: "A" },
          { slug: "bbb", label: "B" },
        ],
      },
    ],
    render: ({ combination }) => {
      const isA = combination.x?.slug === "aaa";
      return pageWith({
        title: isA ? "Page A" : "Page B",
        description: isA ? "Desc A" : "Desc B",
        body: [shared],
        // A carries 4 unique data points, B carries 3 -> A is stronger.
        dataPoints: isA ? [100, 200, 300, 400] : [500, 600, 700],
      });
    },
  });
  const decisions = auditIndexation(pages);
  const a = decisions.get("/aaa")!;
  const b = decisions.get("/bbb")!;
  assert.ok(a.metrics.maxSimilarity > DEFAULT_THRESHOLDS.maxSimilarity);
  assert.equal(a.indexable, true, "stronger page A stays indexable");
  assert.equal(b.indexable, false, "weaker page B is a near-duplicate");
  assert.ok(b.reasons.some((r) => r.code === "NEAR_DUPLICATE"));

  // Invariant: indexable is a strict subset of all pages.
  const idx = indexablePages(pages, decisions);
  assert.equal(idx.length, 1);
  assert.equal(idx[0]?.path, "/aaa");
});

test("threshold overrides are honored", () => {
  const pages = generatePages({
    dimensions: [{ key: "x", values: [{ slug: "p", label: "P" }] }],
    render: () => pageWith({ title: "P", body: [filler(50)], dataPoints: [1, 2, 3] }),
  });
  const strict = auditIndexation(pages, { thresholds: { minWords: 300 } }).get("/p")!;
  const relaxed = auditIndexation(pages, { thresholds: { minWords: 20 } }).get("/p")!;
  assert.equal(strict.indexable, false);
  assert.equal(relaxed.indexable, true);
});
