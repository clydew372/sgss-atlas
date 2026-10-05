import type { HeadbuttGroup } from "./api";
import type { SectionKind, TableFormat } from "./tableFormats";

export type EncounterCategory = "normal" | "sound" | "swarm";

/** A Catch/div row's heading and Locationcolor divider type. */
export interface MethodDivider {
  readonly label: string;
  /** Second heading line; distinguishes dividers sharing a label, such as Headbutt groups. */
  readonly subheading: string | null;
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

export function encounterMethod(code: string): EncounterMethod | undefined {
  return METHOD_RANKS.get(code)?.method;
}

export function methodRank(code: string): number {
  return METHOD_RANKS.get(code)?.rank ?? Number.MAX_SAFE_INTEGER;
}

/** Headbutt charts use one method code per group rather than registered methods. */
const HEADBUTT_METHOD_PREFIX = "headbutt_group_";

export function headbuttMethodCode(group: HeadbuttGroup["group"]): string {
  return `${HEADBUTT_METHOD_PREFIX}${group}`;
}

function headbuttGroupLabel(code: string): string | null {
  return code.startsWith(HEADBUTT_METHOD_PREFIX)
    ? `Group ${code.slice(HEADBUTT_METHOD_PREFIX.length).toUpperCase()}`
    : null;
}

/** Unregistered codes present as themselves; Headbutt groups present as one Headbutt location. */
export function methodLocation(code: string): MethodLocation {
  if (headbuttGroupLabel(code) !== null) {
    return { label: "Headbutt", qualifier: null, article: null, ground: false };
  }
  const method = encounterMethod(code);
  return method === undefined
    ? { label: code, qualifier: null, article: null, ground: false }
    : {
        label: method.locationLabel,
        qualifier: method.qualifier,
        article: method.article,
        ground: method.section === "ground",
      };
}

export function methodDivider(
  code: string,
  format: Pick<TableFormat, "divs" | "theme">,
): MethodDivider | null {
  const headbuttGroup = headbuttGroupLabel(code);
  if (headbuttGroup !== null) {
    return { label: "Headbutt", subheading: headbuttGroup, type: format.theme };
  }

  const method = encounterMethod(code);
  if (method === undefined) return { label: code, subheading: null, type: format.theme };
  if (method.divider === null) return null;
  const { label, kind, fallback } = method.divider;
  return {
    label,
    subheading: null,
    type: format.divs[kind] ?? (fallback === "water" ? "water" : format.theme),
  };
}

export function methodCategory(code: string): EncounterCategory {
  return encounterMethod(code)?.category ?? "normal";
}

export function isOverlayMethod(code: string): boolean {
  return encounterMethod(code)?.overlay ?? false;
}
