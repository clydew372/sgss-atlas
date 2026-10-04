/** Display vocabulary for the two supported hacks. */
import type { Hack } from "./api";

export const HACKS: readonly Hack[] = ["sacred_gold", "storm_silver"];

export function hackName(hack: Hack): string {
  return hack === "sacred_gold" ? "Sacred Gold" : "Storm Silver";
}
