/** Display vocabulary for the two supported hacks. */
import type { Hack } from "./api";

export const HACKS: readonly Hack[] = ["sacred_gold", "storm_silver"];

export function hackName(hack: Hack): string {
  return hack === "sacred_gold" ? "Sacred Gold" : "Storm Silver";
}

/** Sort comparator placing hacks in `HACKS` order. */
export function compareHacks(left: Hack, right: Hack): number {
  return HACKS.indexOf(left) - HACKS.indexOf(right);
}

/** Two-letter label shown in an encounter-chart game cell. */
export function hackAbbreviation(hack: Hack): string {
  return hack === "sacred_gold" ? "SG" : "SS";
}
