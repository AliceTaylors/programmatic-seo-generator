import assert from "node:assert/strict";
import { test } from "node:test";

import {
  auditIndexation,
  breadcrumbJsonLd,
  buildPath,
  buildProgrammaticSite,
  combineDimensions,
  faqPageJsonLd,
  generatePages,
  generateSitemap,
  serializeJsonLd,
  slugify,
} from "../src/index.js";
import type { Dimension, PageContent } from "../src/index.js";

/** Unique body text per page: the `seed` keeps shingles from colliding. */
function filler(seed: string, words: number): string {
  return Array.from({ length: words }, (_, i) => `${seed}${i}`).join(" ");
}

const dimensions: Dimension[] = [
  {
    key: "service",
    values: [
      { slug: "plumbing", label: "Plumbing" },
      { slug: "roofing", label: "Roofing" },
    ],
  },
  {
    key: "location",
    values: [
      { slug: "leeds", label: "Leeds" },
      { slug: "york", label: "York" },
    ],
  },
];

let dataSeed = 0;
function render(label: string): PageContent {
  // Every page gets globally-unique data points so each is genuinely unique.
  const base = (dataSeed += 1) * 1000;
  return {
    title: `Title ${label}`,
    description: `Description ${label}`,
    headline: `Best ${label}`,
    intro: `Intro for ${label}.`,
    body: [filler(slugify(label), 400)],
    faqs: [
      { question: "q1", answer: "a1" },
      { question: "q2", answer: "a2" },
    ],
    dataPoints: [base + 1, base + 2, base + 3, base + 4],
    links: ["/x", "/y"],
    lastmod: new Date("2026-03-14T00:00:00Z"),
  };
}

test("combineDimensions produces the cartesian product", () => {
  const combos = combineDimensions(dimensions);
  assert.equal(combos.length, 4);
  assert.equal(combineDimensions([]).length, 1);
});

test("buildPath and slugify", () => {
  const combo = { service: { slug: "plumbing", label: "P" }, location: { slug: "leeds", label: "L" } };
  assert.equal(buildPath("/services", combo, ["service", "location"]), "/services/plumbing/leeds");
  assert.equal(slugify("São Paulo & Co."), "sao-paulo-co");
});

test("sitemap includes only indexable pages, with real lastmod", () => {
  dataSeed = 0;
  const pages = generatePages({
    dimensions,
    render: ({ combination }) =>
      render(`${combination.service?.label} ${combination.location?.label}`),
  });
  const decisions = auditIndexation(pages);

  // Force one page below threshold to prove it is excluded from the sitemap.
  const target = pages[0]!;
  decisions.set(target.path, {
    ...decisions.get(target.path)!,
    indexable: false,
    reasons: [{ code: "THIN_CONTENT", message: "forced" }],
  });

  const xml = generateSitemap(pages, decisions, {
    baseUrl: "https://example.com/",
    changefreq: "weekly",
    priority: 0.7,
  });

  const locCount = (xml.match(/<loc>/g) ?? []).length;
  assert.equal(locCount, 3, "the forced-noindex page is excluded");
  assert.ok(!xml.includes(`https://example.com${target.path}<`));
  assert.ok(xml.includes("<lastmod>2026-03-14</lastmod>"));
  assert.ok(xml.includes("<changefreq>weekly</changefreq>"));
  assert.ok(xml.includes("<priority>0.7</priority>"));
  assert.ok(xml.startsWith('<?xml version="1.0" encoding="UTF-8"?>'));
});

test("buildProgrammaticSite wires the whole pipeline", () => {
  dataSeed = 0;
  const site = buildProgrammaticSite({
    baseUrl: "https://example.com",
    dimensions,
    render: ({ combination }) =>
      render(`${combination.service?.label} ${combination.location?.label}`),
  });
  assert.equal(site.pages.length, 4);
  assert.equal(site.indexable.length, 4);
  assert.deepEqual(site.metadataConflicts, []);
  assert.equal((site.sitemap().match(/<url>/g) ?? []).length, 4);
});

test("JSON-LD builders", () => {
  const crumbs = breadcrumbJsonLd([
    { name: "Home", url: "https://e.com/" },
    { name: "Plumbing", url: "https://e.com/plumbing" },
  ]);
  assert.equal((crumbs.itemListElement as unknown[]).length, 2);

  assert.equal(faqPageJsonLd([]), null);
  const faq = faqPageJsonLd([{ question: "Q?", answer: "A." }]);
  assert.ok(faq);
  assert.equal(faq!["@type"], "FAQPage");

  assert.ok(!serializeJsonLd({ a: "<script>" }).includes("<script>"));
});
