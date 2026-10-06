import { type CombinedEncounterChart } from "./encounterCharts";
import { methodDivider, type MethodDivider } from "./encounterMethods";
import { type TableFormat } from "./tableFormats";

/** Chart metadata for its divider row and the header ids referenced by its cells. */
export interface AssociatedChart {
  readonly chart: CombinedEncounterChart;
  /** Divider row rendered before this chart; null when none opens here. */
  readonly divider: (MethodDivider & { readonly id: string }) | null;
  /** Space-separated floor and method header ids for this chart's cells. */
  readonly groups: string;
}

/**
 * A divider opens only when its label, subheading, note, or type differs from the
 * previous chart's; a chart without a divider ends the method association for the
 * charts after it.
 */
export function associateMethodHeaders(
  charts: readonly CombinedEncounterChart[],
  format: TableFormat,
  methodIdPrefix: string,
  floorId: string | null,
): readonly AssociatedChart[] {
  const associated: AssociatedChart[] = [];
  let previous: MethodDivider | null = null;
  let methodId: string | null = null;
  for (const [chartIndex, chart] of charts.entries()) {
    const heading = methodDivider(chart.method, format);
    let divider: AssociatedChart["divider"] = null;
    if (
      heading !== null &&
      (previous === null ||
        heading.label !== previous.label ||
        heading.subheading !== previous.subheading ||
        heading.note !== previous.note ||
        heading.type !== previous.type)
    ) {
      methodId = `${methodIdPrefix}-${String(chartIndex)}`;
      divider = { ...heading, id: methodId };
    } else if (heading === null) {
      methodId = null;
    }
    previous = heading;
    associated.push({
      chart,
      divider,
      groups: [
        ...(floorId !== null ? [floorId] : []),
        ...(methodId !== null ? [methodId] : []),
      ].join(" "),
    });
  }
  return associated;
}
