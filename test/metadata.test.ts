import assert from "node:assert/strict";
import { test } from "node:test";

import {
  buildMetadata,
  findMetadataConflicts,
  generatePages,
  hasUniqueMetadata,
  interpolate,
} from "../src/index.js";
import type { Combination, PageContent } from "../src/index.js";

const combo: Combination = {
  service: { slug: "plumbing", label: "Plumbing" },
  location: { slug: "leeds", label: "Leeds" },
};

test("interpolate fills known keys and leaves unknown ones", () => {
  assert.equal(interpolate("{service} in {location}", combo), "Plumbing in Leeds");
  assert.equal(interpolate("{service} in {missing}", combo), "Plumbing in {missing}");
});

test("buildMetadata composes title and description", () => {
  const meta = buildMetadata(
    { title: "{service} in {location}", description: "Find {service} pros in {location}." },
    combo,
  );
  assert.equal(meta.title, "Plumbing in Leeds");
  assert.equal(meta.description, "Find Plumbing pros in Leeds.");
});

function base(title: string, description: string): PageContent {
  return { title, description, headline: "H", intro: "i" };
}

test("unique metadata reports no conflicts", () => {
  const pages = generatePages({
    dimensions: [
      {
        key: "x",
        values: [
          { slug: "a", label: "A" },
          { slug: "b", label: "B" },
        ],
      },
    ],
    render: ({ combination }) => {
      const label = combination.x?.label ?? "";
      return base(`Title ${label}`, `Description ${label}`);
    },
  });
  assert.equal(hasUniqueMetadata(pages), true);
  assert.deepEqual(findMetadataConflicts(pages), []);
});

test("duplicate titles are detected (case/space-insensitive)", () => {
  const pages = generatePages({
    dimensions: [
      {
        key: "x",
        values: [
          { slug: "a", label: "A" },
          { slug: "b", label: "B" },
          { slug: "c", label: "C" },
        ],
      },
    ],
    render: ({ combination }) => {
      const slug = combination.x?.slug;
      // a and b share a title (differing only in case/whitespace); c is unique.
      if (slug === "a") return base("Same  Title", "Desc A");
      if (slug === "b") return base("same title", "Desc B");
      return base("Unique Title", "Desc C");
    },
  });

  assert.equal(hasUniqueMetadata(pages), false);
  const conflicts = findMetadataConflicts(pages);
  const titleConflicts = conflicts.filter((c) => c.field === "title");
  assert.equal(titleConflicts.length, 2);

  const paths = new Set(titleConflicts.map((c) => c.path));
  assert.ok(paths.has("/a"));
  assert.ok(paths.has("/b"));
  assert.ok(!paths.has("/c"));

  const a = titleConflicts.find((c) => c.path === "/a")!;
  assert.deepEqual([...a.conflictsWith], ["/b"]);
});

test("duplicate descriptions are detected independently of titles", () => {
  const pages = generatePages({
    dimensions: [
      {
        key: "x",
        values: [
          { slug: "a", label: "A" },
          { slug: "b", label: "B" },
        ],
      },
    ],
    render: ({ combination }) =>
      base(`Title ${combination.x?.label}`, "Identical description"),
  });
  const descConflicts = findMetadataConflicts(pages).filter((c) => c.field === "description");
  assert.equal(descConflicts.length, 2);
});
