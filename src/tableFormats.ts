import type { LocationSummary } from "./api";
import formats from "./bulbapediaTableFormats.json";
import { encounterMethod, type ChartMethod } from "./encounterMethods";

/** Catch/div section kinds that Atlas encounter methods can fall under. */
export type SectionKind = "surf" | "fishing" | "rock_smash" | "swarm" | "special";

/** Bulbapedia Locationcolor shades, as six-digit hex without `#`. */
export interface LocationPalette {
  readonly dark: string;
  readonly med: string;
  readonly light: string;
  readonly text: string;
}

/** A table's source-defined walking label and icon. */
export interface WalkingPresentation {
  readonly label: string;
  readonly icon: { readonly filename: string; readonly width: number; readonly height: number };
}

/** One location's HeartGold/SoulSilver Catch table format. */
export interface TableFormat {
  readonly heading: readonly string[];
  readonly covers: readonly string[];
  readonly theme: string;
  readonly timeRow: boolean;
  readonly divs: Readonly<Partial<Record<SectionKind, string>>>;
  readonly sectionOrder: readonly SectionKind[];
  readonly source: string;
  readonly walking?: WalkingPresentation;
}

export interface FormatCatalog {
  readonly fallbackTheme: string;
  readonly palettes: Readonly<Record<string, LocationPalette>>;
  readonly pages: Readonly<
    Record<
      string,
      {
        readonly revision_id: string;
        readonly default: TableFormat | null;
        readonly tables: readonly TableFormat[];
      }
    >
  >;
}

// The generator checks category names, but JSON imports widen their arrays to string[].
const catalog = formats as FormatCatalog;

/** Template:Catch/header's defaults when no location article applies. */
export const FALLBACK_FORMAT: TableFormat = {
  heading: [],
  covers: [],
  theme: catalog.fallbackTheme,
  timeRow: true,
  divs: {},
  sectionOrder: [],
  source: "Template:Catch/header",
};

/**
 * Pick the article table for a page section. A section matches a table that
 * covers its last heading exactly ("B2F" in "B2F and B3F") or as a leading word
 * ("1F before rival battle" under "1F"); otherwise the article's default, which
 * the generator derives from agreeing tables or the article's infobox type.
 */
export function tableFormatFor(
  identity: Pick<LocationSummary, "page_id" | "revision_id"> | null,
  headingPath: readonly string[] = [],
): TableFormat {
  const page = identity === null ? undefined : catalog.pages[String(identity.page_id)];
  if (page === undefined || page.default === null || page.revision_id !== identity?.revision_id) {
    return FALLBACK_FORMAT;
  }
  const leaf = headingPath.at(-1)?.toLowerCase();
  if (leaf === undefined) return page.default;
  const covered = (table: TableFormat, accept: (label: string) => boolean): boolean =>
    table.covers.some((label) => accept(label.toLowerCase()));
  return (
    page.tables.find((table) => covered(table, (label) => label === leaf)) ??
    page.tables.find((table) => covered(table, (label) => leaf.startsWith(`${label} `))) ??
    page.default
  );
}

/** Return a theme/div palette, falling back to the catalog's default theme. */
export function locationPalette(name: string): LocationPalette {
  const palette = catalog.palettes[name] ?? catalog.palettes[catalog.fallbackTheme];
  if (palette === undefined) throw new Error(`No palette for ${name}`);
  return palette;
}

const DEFAULT_SECTION_ORDER: readonly SectionKind[] = [
  "rock_smash",
  "swarm",
  "surf",
  "fishing",
  "special",
];

/** Stable source-divider ordering; never merges or modifies chart facts. */
export function orderChartsForLocation<T extends { readonly method: ChartMethod }>(
  charts: readonly T[],
  format: TableFormat,
): T[] {
  const sourceSections = [
    ...format.sectionOrder,
    ...DEFAULT_SECTION_ORDER.filter((kind) => !format.sectionOrder.includes(kind)),
  ];
  const sections = [
    ...sourceSections.filter((kind) => kind !== "surf" && kind !== "fishing" && kind !== "special"),
    "surf",
    "fishing",
    "special",
  ];
  // Ground, then Rock Smash, then Headbutt, then the remaining source-ordered sections.
  const rank = (method: ChartMethod): number => {
    if (method.kind === "headbutt") return 2;
    const section = encounterMethod(method)?.section;
    if (section === "ground") return 0;
    if (section === "rock_smash") return 1;
    return section === undefined ? sections.length + 3 : sections.indexOf(section) + 3;
  };
  return [...charts].sort((left, right) => rank(left.method) - rank(right.method));
}
