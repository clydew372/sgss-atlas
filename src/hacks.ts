import type { Hack } from "./api";

export const HACKS: readonly Hack[] = ["sacred_gold", "storm_silver"];

export function hackName(hack: Hack): string {
  return hack === "sacred_gold" ? "Sacred Gold" : "Storm Silver";
}

export function compareHacks(left: Hack, right: Hack): number {
  return HACKS.indexOf(left) - HACKS.indexOf(right);
}

export function hackAbbreviation(hack: Hack): string {
  return hack === "sacred_gold" ? "SG" : "SS";
}
