import type { Combination, GeneratedPage } from "./types.js";

/** A pair of metadata strings for a page. */
export interface PageMetadata {
  readonly title: string;
  readonly description: string;
}

/**
 * Interpolate `{key}` placeholders in a template with the `label` of the
 * matching dimension value. Unknown keys are left untouched so mistakes are
 * visible rather than silently blanked.
 *
 * `interpolate("Plumbers in {location}", { location: {label:"Leeds", ...} })`
 * -> `"Plumbers in Leeds"`.
 */
export function interpolate(template: string, combination: Combination): string {
  return template.replace(/\{(\w+)\}/g, (match, key: string) => {
    const value = combination[key];
    return value ? value.label : match;
  });
}

/** Build a title/description pair from templates and a combination. */
export function buildMetadata(
  templates: { readonly title: string; readonly description: string },
  combination: Combination,
): PageMetadata {
  return {
    title: interpolate(templates.title, combination),
    description: interpolate(templates.description, combination),
  };
}

/** A detected collision on one metadata field. */
export interface MetadataConflict {
  readonly path: string;
  readonly field: "title" | "description";
  /** The (normalized) value shared with other pages. */
  readonly value: string;
  /** The other paths that share this exact value. */
  readonly conflictsWith: readonly string[];
}

/** Normalize for comparison: trimmed, lowercased, whitespace-collapsed. */
function normalizeValue(value: string): string {
  return value.replace(/\s+/g, " ").trim().toLowerCase();
}

function collisionsForField(
  pages: readonly GeneratedPage[],
  field: "title" | "description",
  read: (page: GeneratedPage) => string,
): MetadataConflict[] {
  const byValue = new Map<string, string[]>();
  for (const page of pages) {
    const key = normalizeValue(read(page));
    const paths = byValue.get(key) ?? [];
    paths.push(page.path);
    byValue.set(key, paths);
  }

  const conflicts: MetadataConflict[] = [];
  for (const [value, paths] of byValue) {
    if (paths.length < 2) continue;
    for (const path of paths) {
      conflicts.push({
        path,
        field,
        value,
        conflictsWith: paths.filter((other) => other !== path),
      });
    }
  }
  return conflicts;
}

/**
 * Find every page whose title or description is not unique. Duplicate metadata
 * is one of the clearest signals of low-effort programmatic output, so this is
 * surfaced as data callers can act on (fix content, or exclude from the index).
 */
export function findMetadataConflicts(pages: readonly GeneratedPage[]): MetadataConflict[] {
  return [
    ...collisionsForField(pages, "title", (page) => page.content.title),
    ...collisionsForField(pages, "description", (page) => page.content.description),
  ];
}

/** True when every page has a unique title and description. */
export function hasUniqueMetadata(pages: readonly GeneratedPage[]): boolean {
  return findMetadataConflicts(pages).length === 0;
}
