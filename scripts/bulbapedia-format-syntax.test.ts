import { describe, expect, test } from "bun:test";
import { splitArguments, switchValue } from "./bulbapedia-format-syntax";

// Explicit cases from Template:Locationcolor/text revision 1139365; unlike the
// dark/med/light switches, its branches have no nested color-template fallback.
const TEXT_COLORS =
  "{{#switch: {{{1|None}}}|marsh=573118|volcano=FFBC00|space|shadow=FFFFFF|distortion=E0FAFF|000000}}<noinclude>[[Category:Color templates|Location]]</noinclude>";

describe("Locationcolor switch grammar", () => {
  test("keeps nonblack text with a two-brace switch terminator", () => {
    expect(switchValue(TEXT_COLORS, "volcano")).toBe("FFBC00");
    expect(switchValue(TEXT_COLORS, "marsh")).toBe("573118");
  });
  test("both grouped cases select the shared value, without leaking to the next case", () => {
    expect(switchValue(TEXT_COLORS, "space")).toBe("FFFFFF");
    expect(switchValue(TEXT_COLORS, "shadow")).toBe("FFFFFF");
    expect(switchValue(TEXT_COLORS, "distortion")).toBe("E0FAFF");
    expect(switchValue(TEXT_COLORS, "water")).toBeNull();
  });
  test("does not mistake pipes inside nested parameter defaults for switch cases", () => {
    // Locationcolor/dark revision 4410015: literal branches and fallback.
    const dark =
      "{{#switch: {{lc:{{{1|None}}}}}|land=4AA14D|cave=A66A42|{{{{{1|normal}}} color dark}}}}<noinclude>[[Category:Color templates|Location]]</noinclude>";
    expect(switchValue(dark, "cave")).toBe("A66A42");
    expect(switchValue(dark, "water")).toBeNull();
  });
});

test("Catch template arguments preserve nested link/template pipes and empty parameters", () => {
  expect(
    splitArguments("land||[[Surf (move)|Surfing]]|{{color2|000|Mass outbreak|Swarm}}"),
  ).toEqual(["land", "", "[[Surf (move)|Surfing]]", "{{color2|000|Mass outbreak|Swarm}}"]);
});
