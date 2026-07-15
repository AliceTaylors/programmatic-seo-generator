import type { Combination, Dimension } from "./types.js";

/**
 * Cartesian product of dimension values.
 *
 * `combineDimensions([{key:"a",values:[x,y]},{key:"b",values:[z]}])`
 * yields `[{a:x,b:z},{a:y,b:z}]`. With no dimensions it yields a single empty
 * combination, which keeps callers branch-free.
 *
 * The output size is the product of the dimension cardinalities — this is the
 * lever behind "scaled" content, and precisely why the indexation audit exists.
 */
export function combineDimensions(dimensions: readonly Dimension[]): Combination[] {
  let combinations: Combination[] = [{}];
  for (const dimension of dimensions) {
    const next: Combination[] = [];
    for (const partial of combinations) {
      for (const value of dimension.values) {
        next.push({ ...partial, [dimension.key]: value });
      }
    }
    combinations = next;
  }
  return combinations;
}

/**
 * Build an absolute path from a combination.
 *
 * Slugs are joined in `order` (the dimension order) under `basePath`. Missing
 * dimension keys are skipped, so partial combinations still produce a valid path.
 */
export function buildPath(
  basePath: string,
  combination: Combination,
  order: readonly string[],
): string {
  const segments: string[] = [];
  for (const key of order) {
    const value = combination[key];
    if (value) segments.push(value.slug);
  }
  const base = basePath.replace(/\/+$/, "");
  const tail = segments.join("/");
  return tail ? `${base}/${tail}` : base || "/";
}

/**
 * Convert an arbitrary string into a URL-safe slug: lowercased, accent-stripped,
 * non-alphanumerics collapsed to single hyphens, trimmed. Provided as a
 * convenience for building {@link DimensionValue} slugs from raw labels.
 */
export function slugify(input: string): string {
  return input
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "") // strip combining diacritical marks
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}
