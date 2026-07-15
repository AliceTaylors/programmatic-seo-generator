# programmatic-seo-generator

A small, dependency-free TypeScript toolkit for building **programmatic SEO** ("pSEO") pages the responsible way.

Programmatic SEO means generating many pages from combinable data — `{location} × {service}`, `{product} × {use-case}`, `{from-city} × {to-city}` — so that each real user intent has a page that answers it. Done well, it scales genuine coverage. Done badly, it produces thousands of thin, near-identical "doorway pages" that search engines now actively demote as **scaled content abuse**.

This library gives you the generation engine *and* the thing most home-grown pSEO setups skip: an **auditable indexation threshold** that decides, page by page, whether a generated page is good enough to be indexed — and keeps everything below the bar out of your sitemap.

> It grew out of real experience building content-driven SaaS products, where the difference between "ranks and compounds" and "gets a manual action" was exactly this gate.

## Why

Most pSEO tooling stops at "render N pages from a spreadsheet." The hard part isn't generation — it's restraint:

- Which combinations actually deserve a page?
- Which pages carry data unique to their row versus recycled boilerplate?
- Which pages are near-duplicates of a stronger sibling?
- Which pages should be `noindex` and excluded from the sitemap entirely?

Answering those with a deterministic, testable, **auditable** rule — instead of shipping everything and hoping — is the whole point of this library.

## Design principles

- **Data in, data out.** Every stage is a pure function. No I/O, no framework coupling, no globals. It slots into Next.js, Astro, Remix, a build script, or a test.
- **Scale by adding data, never by lowering the bar.** The way to get more indexable pages is richer source data, not a relaxed threshold.
- **The gate is auditable.** Every decision returns machine-readable reason codes and the metrics behind them, so you can dashboard exactly *why* a page was kept or dropped.
- **Zero runtime dependencies.** Only `typescript`/`tsx`/`@types/node` as devDependencies.

## Architecture

The pipeline is four composable stages:

```
Dimensions ──► generatePages ──► auditIndexation ──► generateSitemap
   (data)         (candidates)      (the gate)         (indexable only)
                                        │
                                        └──► findMetadataConflicts
```

| Module          | Responsibility                                                                   |
| --------------- | -------------------------------------------------------------------------------- |
| `dimensions.ts` | Cartesian product of dimension values; path building; slugify.                   |
| `generator.ts`  | Materialize one candidate page per combination; reject invalid combos; no dupes. |
| `indexation.ts` | The threshold: substance, unique data, depth, originality, completeness.         |
| `metadata.ts`   | Template interpolation and duplicate title/description detection.                 |
| `sitemap.ts`    | Emit `sitemap.xml` containing only indexable pages, with real `lastmod`.          |
| `jsonld.ts`     | Optional `BreadcrumbList` and `FAQPage` JSON-LD builders.                         |
| `index.ts`      | `buildProgrammaticSite` — the whole pipeline in one call.                         |

### The indexation threshold

A page is indexable **only** when it clears every check. Each failure is reported as a stable reason code:

| Check                       | Reason code                 | Default                    |
| --------------------------- | --------------------------- | -------------------------- |
| Enough rendered words       | `THIN_CONTENT`              | ≥ 300 words                |
| Enough page-unique data     | `INSUFFICIENT_UNIQUE_DATA`  | ≥ 3 numeric facts unique to the page |
| Enough FAQs                 | `INSUFFICIENT_FAQS`         | ≥ 2                        |
| Enough internal links       | `INSUFFICIENT_LINKS`        | ≥ 2                        |
| No placeholder text         | `BANNED_PHRASE`             | no "coming soon", etc.     |
| Not a near-duplicate        | `NEAR_DUPLICATE`            | ≤ 0.7 Jaccard shingle similarity |

Uniqueness uses **word-level shingles + Jaccard similarity**. When two pages in the same group exceed the similarity ceiling, the **stronger** one (more words, then more unique data, then a stable path tiebreak) keeps its index eligibility and the weaker is marked a near-duplicate — deterministic, no flapping between builds.

"Unique data points" are numeric facts (`dataPoints`) that appear on *exactly one* page across the whole set. This is what proves a templated page differs by **data**, not just by a swapped city name.

## Install

```bash
npm install programmatic-seo-generator
```

Requires Node ≥ 20. Ships as pure ESM with type declarations.

## Usage

```ts
import {
  buildProgrammaticSite,
  buildMetadata,
  type Dimension,
  type PageRenderer,
} from "programmatic-seo-generator";

// 1. Describe your dimensions (your own structured data).
const services: Dimension = {
  key: "service",
  values: [
    { slug: "plumbing", label: "Plumbing", data: { avgJobs: 320 } },
    { slug: "roofing", label: "Roofing", data: { avgJobs: 140 } },
  ],
};

const locations: Dimension = {
  key: "location",
  values: [
    { slug: "leeds", label: "Leeds", data: { population: 812_000, proCount: 210 } },
    { slug: "york", label: "York", data: { population: 202_000, proCount: 74 } },
  ],
};

// 2. Render each combination into unique content. Return null to skip a combo.
const render: PageRenderer = ({ combination }) => {
  const service = combination.service!;
  const location = combination.location!;
  const pros = Number(location.data?.proCount ?? 0);
  if (pros === 0) return null; // no coverage here -> no page at all

  const meta = buildMetadata(
    {
      title: "{service} in {location} — Compare Local Pros",
      description: "Find and compare vetted {service} professionals in {location}.",
    },
    combination,
  );

  return {
    ...meta,
    headline: `${service.label} in ${location.label}`,
    intro: `There are ${pros} active ${service.label.toLowerCase()} pros serving ${location.label}. Here is how pricing, availability and demand compare locally.`,
    body: [ /* ...your unique, data-driven paragraphs... */ ],
    faqs: [
      { question: `How much does ${service.label.toLowerCase()} cost in ${location.label}?`, answer: "…" },
      { question: `How many ${service.label.toLowerCase()} pros are in ${location.label}?`, answer: `${pros}.` },
    ],
    dataPoints: [pros, Number(location.data?.population), Number(service.data?.avgJobs)],
    links: ["/services", `/services/${service.slug}`],
  };
};

// 3. Run the whole pipeline.
const site = buildProgrammaticSite({
  baseUrl: "https://example.com",
  dimensions: [services, locations],
  render,
  sitemap: { changefreq: "weekly", priority: 0.7 },
});

console.log(site.indexable.length, "of", site.pages.length, "pages are indexable");
console.log(site.metadataConflicts);           // duplicate titles/descriptions, if any
fs.writeFileSync("public/sitemap.xml", site.sitemap());

// Inspect exactly why a page was dropped:
for (const [path, decision] of site.decisions) {
  if (!decision.indexable) console.log(path, decision.reasons);
}
```

### Per-page structured data

```ts
import { breadcrumbJsonLd, faqPageJsonLd, serializeJsonLd } from "programmatic-seo-generator";

const ld = breadcrumbJsonLd([
  { name: "Home", url: "https://example.com/" },
  { name: "Plumbing", url: "https://example.com/services/plumbing" },
  { name: "Leeds", url: "https://example.com/services/plumbing/leeds" },
]);

// Emit inside <script type="application/ld+json">…</script>
const html = serializeJsonLd(ld);

const faq = faqPageJsonLd(page.content.faqs); // null when there are no FAQs
```

### Using stages individually

`buildProgrammaticSite` is a convenience wrapper. Every stage is exported and usable on its own: `generatePages`, `auditIndexation`, `indexablePages`, `findMetadataConflicts`, `generateSitemap`. Tune the gate with `auditIndexation(pages, { thresholds: { minWords: 500 }, group: byTemplate })`.

## Limitations & non-goals

- **You supply the content.** This library decides *whether* a page qualifies and assembles the sitemap/JSON-LD — it does not write your copy or fetch your data.
- **Similarity is lexical, not semantic.** The near-duplicate check uses word shingles, not embeddings. It reliably catches templated boilerplate; it will not detect two pages that paraphrase the same thing in entirely different words.
- **In-memory, single build.** It audits the full page set you pass in one pass. It is not a crawler and does not talk to Search Console or verify live indexation.
- **`dataPoints` are what you declare.** Unique-data scoring is only as honest as the numeric facts you hand it.
- **Not a router.** It produces paths and a sitemap; wiring routes is your framework's job.

## Development

```bash
npm run typecheck   # tsc --noEmit (strict, noUncheckedIndexedAccess)
npm run test        # node --test via tsx
npm run build       # emit dist/ with .d.ts
```

## License

MIT © 2026 Aureo Manzano Junior. See [LICENSE](./LICENSE).
