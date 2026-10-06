import type { HeadbuttGroup } from "./api";
import type { SectionKind, TableFormat } from "./tableFormats";

export type EncounterCategory = "normal" | "sound" | "swarm";

export type HeadbuttTreeRegion = "johto" | "kanto";
export type ChartMethod =
  | { readonly kind: "source"; readonly code: string }
  | {
      readonly kind: "headbutt";
      readonly group: HeadbuttGroup["group"];
      /** Where this group's trees are; producer-published for special-tree Group C only. */
      readonly treeLocation: string | null;
      /** Bulbapedia's tree sprite variant; null when the area has no Johto/Kanto region. */
      readonly treeRegion: HeadbuttTreeRegion | null;
    };

export function sourceChartMethod(code: string): ChartMethod {
  return { kind: "source", code };
}

export function headbuttChartMethod(
  group: HeadbuttGroup["group"],
  treeLocation: string | null,
  treeRegion: HeadbuttTreeRegion | null,
): ChartMethod {
  return { kind: "headbutt", group, treeLocation, treeRegion };
}

/** A chart method's source spelling; Headbutt groups use their generated group code. */
export function methodCode(method: ChartMethod): string {
  return method.kind === "source" ? method.code : `headbutt_group_${method.group}`;
}

/**
 * A published tree location is part of Group C identity, so differing tree notes
 * never share a chart. Region affects the local icon only.
 */
export function methodKey(method: ChartMethod): string {
  const code = methodCode(method);
  return method.kind === "source" || method.treeLocation === null
    ? code
    : JSON.stringify([code, method.treeLocation]);
}

/** A Catch/div row's heading and Locationcolor divider type. */
export interface MethodDivider {
  readonly label: string;
  /** Group identity for Headbutt A/B dividers; omitted from the Group C divider. */
  readonly subheading: string | null;
  /** Optional location description shown beneath Headbutt dividers. */
  readonly note: string | null;
  readonly type: string;
}

/** How one chart method presents in the Location column. */
export interface MethodLocation {
  readonly label: string;
  readonly qualifier: string | null;
  /** Bulbapedia article the label links to; null when unlinked. */
  readonly article: string | null;
  /** Ground methods take their label, icon, and link from the article's walking format. */
  readonly ground: boolean;
}

interface EncounterMethod {
  readonly code: string;
  readonly section: SectionKind | "ground";
  readonly divider: {
    readonly label: string;
    readonly kind: SectionKind;
    readonly fallback: "water" | "theme";
  } | null;
  readonly locationLabel: string;
  readonly qualifier: string | null;
  readonly article: string;
  readonly overlay: boolean;
  readonly category: EncounterCategory;
}

const ENCOUNTER_METHODS: readonly EncounterMethod[] = [
  {
    code: "grass",
    section: "ground",
    divider: null,
    locationLabel: "Grass",
    qualifier: null,
    article: "Tall_grass",
    overlay: false,
    category: "normal",
  },
  {
    code: "cave",
    section: "ground",
    divider: null,
    locationLabel: "Cave",
    qualifier: null,
    article: "Cave",
    overlay: false,
    category: "normal",
  },
  {
    code: "building",
    section: "ground",
    divider: null,
    locationLabel: "Building",
    qualifier: null,
    article: "Building",
    overlay: false,
    category: "normal",
  },
  {
    code: "surf",
    section: "surf",
    divider: { label: "Surfing", kind: "surf", fallback: "water" },
    locationLabel: "Surfing",
    qualifier: null,
    article: "Surf_(move)",
    overlay: false,
    category: "normal",
  },
  {
    code: "old_rod",
    section: "fishing",
    divider: { label: "Fishing", kind: "fishing", fallback: "water" },
    locationLabel: "Fishing",
    qualifier: "Old Rod",
    article: "Fishing",
    overlay: false,
    category: "normal",
  },
  {
    code: "good_rod",
    section: "fishing",
    divider: { label: "Fishing", kind: "fishing", fallback: "water" },
    locationLabel: "Fishing",
    qualifier: "Good Rod",
    article: "Fishing",
    overlay: false,
    category: "normal",
  },
  {
    code: "super_rod",
    section: "fishing",
    divider: { label: "Fishing", kind: "fishing", fallback: "water" },
    locationLabel: "Fishing",
    qualifier: "Super Rod",
    article: "Fishing",
    overlay: false,
    category: "normal",
  },
  {
    code: "rock_smash",
    section: "rock_smash",
    divider: { label: "Rock Smash", kind: "rock_smash", fallback: "theme" },
    locationLabel: "Rock Smash",
    qualifier: null,
    article: "Rock_Smash_(move)",
    overlay: false,
    category: "normal",
  },
  {
    code: "swarm",
    section: "swarm",
    divider: { label: "Swarm", kind: "swarm", fallback: "theme" },
    locationLabel: "Swarm",
    qualifier: "Ground",
    article: "Pokémon_outbreak",
    overlay: true,
    category: "swarm",
  },
  {
    code: "surf_swarm",
    section: "swarm",
    divider: { label: "Swarm", kind: "surf", fallback: "water" },
    locationLabel: "Swarm",
    qualifier: "Surf",
    article: "Pokémon_outbreak",
    overlay: true,
    category: "swarm",
  },
  {
    code: "night_fishing",
    section: "special",
    divider: { label: "Special Pokémon", kind: "special", fallback: "theme" },
    locationLabel: "Night fishing",
    qualifier: null,
    article: "Fishing",
    overlay: true,
    category: "normal",
  },
  {
    code: "meridian_sound",
    section: "special",
    divider: { label: "Special Pokémon", kind: "special", fallback: "theme" },
    locationLabel: "Meridian Sound",
    qualifier: null,
    article: "Radio#Hoenn_Sound",
    overlay: true,
    category: "sound",
  },
  {
    code: "pastoral_sound",
    section: "special",
    divider: { label: "Special Pokémon", kind: "special", fallback: "theme" },
    locationLabel: "Pastoral Sound",
    qualifier: null,
    article: "Radio#Sinnoh_Sound",
    overlay: true,
    category: "sound",
  },
];

const METHOD_RANKS = new Map(
  ENCOUNTER_METHODS.map((method, rank) => [method.code, { method, rank }] as const),
);

const HEADBUTT_METHOD_PREFIX = "headbutt_group_";

export function encounterMethod(method: ChartMethod): EncounterMethod | undefined {
  return method.kind === "source" ? METHOD_RANKS.get(method.code)?.method : undefined;
}

export function methodRank(method: ChartMethod): number {
  return method.kind === "source"
    ? (METHOD_RANKS.get(method.code)?.rank ?? Number.MAX_SAFE_INTEGER)
    : Number.MAX_SAFE_INTEGER;
}

function headbuttLabel(method: ChartMethod): string | null {
  if (method.kind === "headbutt") return `Group ${method.group.toUpperCase()}`;
  return method.code.startsWith(HEADBUTT_METHOD_PREFIX)
    ? `Group ${method.code.slice(HEADBUTT_METHOD_PREFIX.length).toUpperCase()}`
    : null;
}

/** Unregistered source codes present as themselves; Headbutt groups share one location label. */
export function methodLocation(method: ChartMethod): MethodLocation {
  if (headbuttLabel(method) !== null) {
    return { label: "Headbutt", qualifier: null, article: null, ground: false };
  }
  const registered = encounterMethod(method);
  return registered === undefined
    ? {
        label: method.kind === "source" ? method.code : "Headbutt",
        qualifier: null,
        article: null,
        ground: false,
      }
    : {
        label: registered.locationLabel,
        qualifier: registered.qualifier,
        article: registered.article,
        ground: registered.section === "ground",
      };
}

export function methodDivider(
  method: ChartMethod,
  format: Pick<TableFormat, "divs" | "theme">,
): MethodDivider | null {
  const headbuttGroup = headbuttLabel(method);
  if (headbuttGroup !== null) {
    return {
      label: "Headbutt",
      subheading: headbuttGroup === "Group C" ? null : headbuttGroup,
      note: method.kind === "headbutt" ? method.treeLocation : null,
      type: format.theme,
    };
  }

  const registered = encounterMethod(method);
  if (registered === undefined) {
    return {
      label: method.kind === "source" ? method.code : "Headbutt",
      subheading: null,
      note: null,
      type: format.theme,
    };
  }
  if (registered.divider === null) return null;
  const { label, kind, fallback } = registered.divider;
  return {
    label,
    subheading: null,
    note: null,
    type: format.divs[kind] ?? (fallback === "water" ? "water" : format.theme),
  };
}

export function methodCategory(method: ChartMethod): EncounterCategory {
  return encounterMethod(method)?.category ?? "normal";
}

export function isOverlayMethod(method: ChartMethod): boolean {
  return encounterMethod(method)?.overlay ?? false;
}
