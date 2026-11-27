import { areaChartEntry, buildCombinedEncounterCharts } from "./encounterCharts";
import type { SectionGroup, ZoneGroup } from "./locationPages";

export interface FloorTableGroup {
  readonly key: string;
  readonly heading: string;
  /** The floor or merged floor range; null for a section that is not one floor. */
  readonly floorLabel: string | null;
  /** All source sections represented by this table. */
  readonly sections: readonly SectionGroup[];
  /** The first section's members; merged sections render identically. */
  readonly members: readonly ZoneGroup[];
}

/** An exact floor leaf such as `12F` or `B1F`. */
const FLOOR = /^(B?)(\d+)F$/;
/** A section leaf that starts with a floor, such as `1F before rival battle`. */
const LEADING_FLOOR = /^((?:B\d+|\d+)F)\b/i;

/** Basement floors count down from 0, so B1F sits directly below 1F. */
function floorPosition(label: string): number | null {
  const match = FLOOR.exec(label);
  if (match === null) return null;
  const number = Number(match[2]);
  return match[1] === "B" ? 1 - number : number;
}

/** A section heading path as shown to users, without Bulbapedia's non-informative `Layout` wrapper. */
export function displayHeadingPath(headingPath: readonly string[]): string {
  return headingPath.filter((part) => part !== "Layout").join(" → ");
}

/** What a floor's table shows; null when the section is not complete enough to merge. */
function tableSignature({ section, datasets, members }: SectionGroup): string | null {
  const complete =
    section.coverage.status === "verified" &&
    members.length > 0 &&
    members.every(
      ({ entries }) =>
        entries.length > 0 &&
        entries.every(({ detail: { area, encounters } }) => {
          const source = area.encounter_source;
          return (
            source.status === "table" &&
            source.inspection.status === "complete" &&
            area.location_identity.status === "mapped" &&
            (encounters?.slots.length ?? 0) > 0
          );
        }),
    );
  if (!complete) return null;
  const charts = members.map(({ entries }) =>
    buildCombinedEncounterCharts(entries.map(areaChartEntry)),
  );
  return JSON.stringify([datasets.map(({ id }) => id), section.guide_scope, charts]);
}

/** Merge adjacent numeric floors only when their tables are identical. */
export function groupFloorTables(sections: readonly SectionGroup[]): readonly FloorTableGroup[] {
  const runs: {
    head: SectionGroup;
    sections: SectionGroup[];
    from: string;
    to: string;
    position: number | null;
    signature: string | null;
  }[] = [];
  for (const section of sections) {
    const leaf = section.section.heading_path.at(-1) ?? "";
    const position = floorPosition(leaf);
    const signature = position === null ? null : tableSignature(section);
    const run = runs.at(-1);
    if (
      run?.position != null &&
      position === run.position + 1 &&
      signature !== null &&
      signature === run.signature
    ) {
      run.sections.push(section);
      run.to = leaf;
      run.position = position;
    } else {
      runs.push({ head: section, sections: [section], from: leaf, to: leaf, position, signature });
    }
  }
  return runs.map(({ head, sections: merged, from, to, position }) => {
    const floorLabel = position === null ? null : from === to ? from : `${from}–${to}`;
    return {
      key: merged.length === 1 ? head.key : `floor-range:${merged.map(({ key }) => key).join("|")}`,
      heading:
        floorLabel ??
        LEADING_FLOOR.exec(from)?.[1] ??
        displayHeadingPath(head.section.heading_path),
      floorLabel,
      sections: merged,
      members: head.members,
    };
  });
}
