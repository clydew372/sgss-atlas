import type { HeadbuttGroup } from "./api";

/** An encounter table's method: a source method code, or one Headbutt tree group. */
export type ChartMethod =
  | { readonly kind: "source"; readonly code: string }
  | {
      readonly kind: "headbutt";
      readonly group: HeadbuttGroup["group"];
      /** Where Group C's special trees are; producer-published for Group C only. */
      readonly treeLocation: string | null;
    };

/** How a method reads in the Location column. */
export interface MethodLabel {
  readonly label: string;
  readonly qualifier: string | null;
  /** Swarm, night-fishing and radio slots partially replace another table's slots. */
  readonly overlay: boolean;
}

const known = (label: string, qualifier: string | null = null, overlay = false): MethodLabel => ({
  label,
  qualifier,
  overlay,
});

const SOURCE_METHODS = new Map<string, MethodLabel>([
  ["grass", known("Grass")],
  ["cave", known("Cave")],
  ["building", known("Building")],
  ["rock_smash", known("Rock Smash")],
  ["surf", known("Surfing")],
  ["old_rod", known("Fishing", "Old Rod")],
  ["good_rod", known("Fishing", "Good Rod")],
  ["super_rod", known("Fishing", "Super Rod")],
  ["swarm", known("Swarm", "Ground", true)],
  ["surf_swarm", known("Swarm", "Surf", true)],
  ["night_fishing", known("Night fishing", null, true)],
  ["meridian_sound", known("Meridian Sound", null, true)],
  ["pastoral_sound", known("Pastoral Sound", null, true)],
]);

/** One table order for every location; unknown source codes follow it. */
const METHOD_ORDER: readonly string[] = [
  "grass",
  "cave",
  "building",
  "rock_smash",
  "headbutt_group_a",
  "headbutt_group_b",
  "headbutt_group_c",
  "surf",
  "old_rod",
  "good_rod",
  "super_rod",
  "swarm",
  "surf_swarm",
  "night_fishing",
  "meridian_sound",
  "pastoral_sound",
];

/** A source method's own code; Headbutt groups use their generated group code. */
function methodCode(method: ChartMethod): string {
  return method.kind === "source" ? method.code : `headbutt_group_${method.group}`;
}

/** A published tree location is part of Group C's identity, so differing notes never share a table. */
export function methodKey(method: ChartMethod): string {
  const code = methodCode(method);
  return method.kind === "headbutt" && method.treeLocation !== null
    ? JSON.stringify([code, method.treeLocation])
    : code;
}

/** Code-point order, independent of the user's locale. */
export function compareText(left: string, right: string): number {
  return left < right ? -1 : left > right ? 1 : 0;
}

function methodRank(method: ChartMethod): number {
  const rank = METHOD_ORDER.indexOf(methodCode(method));
  return rank === -1 ? METHOD_ORDER.length : rank;
}

export function compareMethods(left: ChartMethod, right: ChartMethod): number {
  return methodRank(left) - methodRank(right) || compareText(methodKey(left), methodKey(right));
}

/** Group C shows its published tree location, if any, in place of its group label. */
export function methodLabel(method: ChartMethod): MethodLabel {
  if (method.kind === "headbutt") {
    const qualifier =
      method.group === "c" ? method.treeLocation : `Group ${method.group.toUpperCase()}`;
    return known("Headbutt", qualifier);
  }
  return SOURCE_METHODS.get(method.code) ?? known(method.code);
}
