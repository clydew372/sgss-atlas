import { describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import type { DatasetIdentity, LocationSummary } from "./api";
import { PageCharts } from "./App";
import type { LocationPageGroups, SectionGroup } from "./locationPages";

const dataset = (hack: DatasetIdentity["game"]["hack"]): DatasetIdentity => ({
  id: hack,
  schema_version: "9.0.0",
  producer: { name: "test", version: "1" },
  game: { hack, hack_version: "1", rom_title: hack, game_code: "TEST" },
});

const page: LocationSummary = {
  page_id: 3039,
  revision_id: "1",
  canonical_title: "Bell Tower",
  permalink: "https://example.test/Bell_Tower",
  role: "location_article",
  coverage: { status: "verified" },
  area_ids: [],
  sections: [],
};

const emptyFloor: SectionGroup = {
  key: "bell-tower-1f",
  section: {
    section_id: 1,
    heading_path: ["Bell Tower", "Layout", "Outside", "1F"],
    coverage: { status: "verified" },
    guide_scope: { status: "in_scope" },
    area_ids: [],
  },
  datasets: [dataset("sacred_gold")],
  members: [],
};

const groups: LocationPageGroups = {
  pageLevel: [],
  sections: [emptyFloor],
};

describe("empty encounter table sections", () => {
  test("renders no placeholder section when every member lacks a listed table", () => {
    const markup = renderToStaticMarkup(
      <PageCharts
        groups={groups}
        page={page}
        datasets={[dataset("sacred_gold"), dataset("storm_silver")]}
      />,
    );

    expect(markup).toBe("");
    expect(markup).not.toContain("No mapped encounter zones");
    expect(markup).not.toContain("This section is not published");
  });
});
