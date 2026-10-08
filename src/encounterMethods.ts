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
      /** Bulbapedia's tree sprite variant, used only for the icon key; null when the area has no Johto/Kanto region. */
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
  return dispatchMethod(method, "code", undefined);
}

/**
 * A published tree location is part of Group C identity, so differing tree notes
 * never share a chart. Region affects the local icon only.
 */
export function methodKey(method: ChartMethod): string {
  return dispatchMethod(method, "key", undefined);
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

/** Whether two dividers render identically; a field added to MethodDivider must be compared here. */
export function sameDivider(left: MethodDivider, right: MethodDivider): boolean {
  return (
    left.label === right.label &&
    left.subheading === right.subheading &&
    left.note === right.note &&
    left.type === right.type
  );
}

/** How one chart method presents in the Location column. */
export interface MethodLocation {
  readonly label: string;
  readonly qualifier: string | null;
  /** Bulbapedia article the label links to; null when unlinked. */
  readonly article: string | null;
  /** Presentation icon key in bulbapediaPresentation.json; null when the method has no icon of its own. */
  readonly icon: string | null;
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

type DividerFormat = Pick<TableFormat, "divs" | "theme">;
type MethodResults = {
  code: string;
  key: string;
  rank: number;
  section: SectionKind | "ground" | "headbutt" | undefined;
  location: MethodLocation;
  divider: MethodDivider | null;
  category: EncounterCategory;
  overlay: boolean;
};
type MethodArguments = {
  [K in keyof MethodResults]: K extends "divider" ? DividerFormat : undefined;
};
type MethodStrategy<M extends ChartMethod> = {
  [K in keyof MethodResults]: (method: M, argument: MethodArguments[K]) => MethodResults[K];
};
type MethodStrategies = {
  [K in ChartMethod["kind"]]: MethodStrategy<Extract<ChartMethod, { readonly kind: K }>>;
};

const METHOD_STRATEGIES: MethodStrategies = {
  source: {
    code: (method) => method.code,
    key: (method) => method.code,
    rank: (method) => METHOD_RANKS.get(method.code)?.rank ?? Number.MAX_SAFE_INTEGER,
    section: (method) => METHOD_RANKS.get(method.code)?.method.section,
    location: (method) => {
      const registered = METHOD_RANKS.get(method.code)?.method;
      return registered === undefined
        ? {
            label: method.code,
            qualifier: null,
            article: null,
            ground: false,
            icon: method.code,
          }
        : {
            label: registered.locationLabel,
            qualifier: registered.qualifier,
            article: registered.article,
            ground: registered.section === "ground",
            icon: method.code,
          };
    },
    divider: (method, format) => {
      const registered = METHOD_RANKS.get(method.code)?.method;
      if (registered === undefined) {
        return {
          label: method.code,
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
    },
    category: (method) => METHOD_RANKS.get(method.code)?.method.category ?? "normal",
    overlay: (method) => METHOD_RANKS.get(method.code)?.method.overlay ?? false,
  },
  headbutt: {
    code: (method) => `headbutt_group_${method.group}`,
    key: (method) => {
      const code = `headbutt_group_${method.group}`;
      return method.treeLocation === null ? code : JSON.stringify([code, method.treeLocation]);
    },
    rank: () => Number.MAX_SAFE_INTEGER,
    section: () => "headbutt",
    location: (method) => ({
      label: "Headbutt",
      qualifier: null,
      article: null,
      ground: false,
      icon: method.treeRegion === null ? null : `headbutt_${method.treeRegion}`,
    }),
    divider: (method, format) => ({
      label: "Headbutt",
      subheading: method.group === "c" ? null : `Group ${method.group.toUpperCase()}`,
      note: method.treeLocation,
      type: format.theme,
    }),
    category: () => "normal",
    overlay: () => false,
  },
};

function dispatchMethod<K extends keyof MethodResults>(
  method: ChartMethod,
  operation: K,
  argument: MethodArguments[K],
): MethodResults[K] {
  switch (method.kind) {
    case "source":
      return METHOD_STRATEGIES.source[operation](method, argument);
    case "headbutt":
      return METHOD_STRATEGIES.headbutt[operation](method, argument);
    default: {
      const exhaustive: never = method;
      return exhaustive;
    }
  }
}

export function methodRank(method: ChartMethod): number {
  return dispatchMethod(method, "rank", undefined);
}

/** The section used to order a chart; undefined for an unregistered source code. */
export function methodSection(
  method: ChartMethod,
): SectionKind | "ground" | "headbutt" | undefined {
  return dispatchMethod(method, "section", undefined);
}

/** Unregistered source codes present as themselves; every Headbutt group shares one location label. */
export function methodLocation(method: ChartMethod): MethodLocation {
  return dispatchMethod(method, "location", undefined);
}

export function methodDivider(
  method: ChartMethod,
  format: Pick<TableFormat, "divs" | "theme">,
): MethodDivider | null {
  return dispatchMethod(method, "divider", format);
}

export function methodCategory(method: ChartMethod): EncounterCategory {
  return dispatchMethod(method, "category", undefined);
}

export function isOverlayMethod(method: ChartMethod): boolean {
  return dispatchMethod(method, "overlay", undefined);
}
