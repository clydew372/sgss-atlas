import type { LocationSummary } from "./api";
import formats from "./bulbapediaTableFormats.json";

/** Catch/div section kinds that Atlas encounter methods can fall under. */
export type SectionKind = "surf" | "fishing" | "rock_smash" | "swarm" | "special";

/** Bulbapedia Locationcolor shades, as six-digit hex without `#`. */
export interface LocationPalette {
  readonly dark: string;
  readonly med: string;
  readonly light: string;
  readonly text: string;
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
  readonly walking?: {
    readonly label: string;
    readonly icon: {
      readonly filename: string;
      readonly width: number;
      readonly height: number;
    };
  };
}

interface FormatCatalog {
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

// Generator validates the category vocabulary; JSON imports widen its literal arrays to string[].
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

/** Palette for a theme or div type; unknown names use the fallback theme. */
export function locationPalette(name: string): LocationPalette {
  const palette = catalog.palettes[name] ?? catalog.palettes[catalog.fallbackTheme];
  if (palette === undefined) throw new Error(`No palette for ${name}`);
  return palette;
}

const SECTION_BY_METHOD: Readonly<Record<string, SectionKind>> = {
  surf: "surf",
  old_rod: "fishing",
  good_rod: "fishing",
  super_rod: "fishing",
  rock_smash: "rock_smash",
  swarm: "swarm",
  surf_swarm: "swarm",
  night_fishing: "special",
  meridian_sound: "special",
  pastoral_sound: "special",
};
const DEFAULT_SECTION_ORDER: readonly SectionKind[] = [
  "surf",
  "fishing",
  "rock_smash",
  "swarm",
  "special",
];

/** Stable source-divider ordering; never merges or modifies chart facts. */
export function orderChartsForLocation<T extends { readonly method: string }>(
  charts: readonly T[],
  format: TableFormat,
): T[] {
  const sections = [
    ...format.sectionOrder,
    ...DEFAULT_SECTION_ORDER.filter((kind) => !format.sectionOrder.includes(kind)),
  ];
  const rank = (method: string): number => {
    if (["grass", "cave", "building"].includes(method)) return -1;
    const kind = Object.hasOwn(SECTION_BY_METHOD, method) ? SECTION_BY_METHOD[method] : undefined;
    return kind === undefined ? sections.length : sections.indexOf(kind);
  };
  return [...charts].sort((left, right) => rank(left.method) - rank(right.method));
}
