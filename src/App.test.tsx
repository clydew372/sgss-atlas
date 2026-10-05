import { describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import type { AreaDetail, DatasetIdentity, EncounterSlot, LocationSummary } from "./api";
import { PageCharts } from "./App";
import type { LocationPageGroups, SectionGroup, ZoneGroup } from "./locationPages";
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

const swarmSlot: EncounterSlot = {
  slot: 0,
  method: "swarm",
  time_of_day: "morning",
  rate_bp: 4000,
  species: { id: 339, form: 0, name: "Whiscash", provenance: [] },
  min_level: 12,
  max_level: 14,
};

const soundSlot: EncounterSlot = {
  slot: 1,
  method: "meridian_sound",
  time_of_day: "all",
  rate_bp: 2000,
  species: { id: 58, form: 0, name: "Growlithe", provenance: [] },
  min_level: 12,
  max_level: 14,
};

const swarmDetail: AreaDetail = {
  area: {
    id: 7,
    rom_name: "Route 1",
    region: "johto",
    rom_map: { matrix_member: 1, event_member: 2 },
    location_identity: { status: "mapped", page_id: page.page_id, section_ids: [] },
    encounter_source: { status: "table", member: 7, inspection: { status: "complete" } },
    provenance: [],
  },
  encounters: { provenance: [], slots: [swarmSlot, soundSlot] },
};

const swarmGroup: ZoneGroup = {
  key: "zone-7",
  entries: [{ dataset: dataset("sacred_gold"), detail: swarmDetail }],
};

describe("wild encounter chart categories", () => {
  test("renders the Swarm section before Special Pokémon", () => {
    const markup = renderToStaticMarkup(
      <PageCharts
        groups={{ pageLevel: [swarmGroup], sections: [] }}
        page={page}
        datasets={[dataset("sacred_gold"), dataset("storm_silver")]}
      />,
    );

    expect(markup.indexOf(">Swarm</th>")).toBeGreaterThanOrEqual(0);
    expect(markup.indexOf(">Special Pokémon</th>")).toBeGreaterThan(markup.indexOf(">Swarm</th>"));
    expect(markup).toContain("Whiscash");
    expect(markup).toContain("Ground");
    expect(markup).toContain("40%");
    expect(markup).toContain('class="rate-cell day-rate"');
    expect(markup).toContain("0%");
    expect(markup).not.toContain("absent-rate");
    expect(markup).not.toContain("No encounter data published");
  });
});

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
