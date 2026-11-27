import { afterEach, expect, mock, spyOn, test } from "bun:test";
import { ApiError } from "./api";
import { detail, page, sg, ss, zone } from "./fixtures.test";
import { failureMessage, loadLocationChoices, loadPairedDetail } from "./pairedLoads";

/** Answer each request from `routes` by its path and hack; anything else is a 404. */
function serve(routes: Record<string, unknown>): void {
  const answer = (input: RequestInfo | URL): Promise<Response> => {
    const url = new URL(input instanceof Request ? input.url : input, "http://atlas");
    const body = routes[`${url.pathname} ${url.searchParams.get("hack") ?? ""}`];
    return Promise.resolve(
      body === undefined
        ? Response.json({ error: "page not found" }, { status: 404 })
        : Response.json(body),
    );
  };
  spyOn(globalThis, "fetch").mockImplementation(answer as typeof fetch);
}

afterEach(() => {
  mock.restore();
});

test("location choices merge every hack's index", async () => {
  const index = { pages: [page({ area_ids: [1] })], areas: [zone(1)] };
  serve({ "/api/locations sacred_gold": index, "/api/locations storm_silver": index });
  const { choices, regionTargets } = await loadLocationChoices([sg, ss]);
  expect(choices.map(({ datasets }) => datasets)).toEqual([[sg, ss]]);
  expect(regionTargets).toEqual([
    { areaId: 1, label: "Route 2", choiceKey: choices[0]?.key ?? "" },
  ]);
});

test("a choice loads each hack's detail into one group", async () => {
  serve({
    "/api/areas/1 sacred_gold": detail(zone(1)),
    "/api/areas/1 storm_silver": detail(zone(1)),
    "/api/locations/10 sacred_gold": { page: page(), areas: [detail(zone(1))] },
  });
  const zoneDetail = await loadPairedDetail({
    kind: "zone",
    key: "z",
    area: zone(1),
    datasets: [sg, ss],
  });
  expect(
    zoneDetail.kind === "zone" && zoneDetail.group.entries.map(({ dataset }) => dataset.id),
  ).toEqual(["sacred_gold", "storm_silver"]);
  const pageDetail = await loadPairedDetail({
    kind: "page",
    key: "p",
    page: page(),
    datasets: [sg],
  });
  expect(pageDetail.kind === "page" && pageDetail.groups.pageLevel.length).toBe(1);
});

test("a failure names the hack it came from", async () => {
  serve({ "/api/locations/10 sacred_gold": { page: page(), areas: [] } });
  const error = await loadPairedDetail({
    kind: "page",
    key: "p",
    page: page(),
    datasets: [sg, ss],
  }).catch((caught: unknown) => caught);
  expect(error).toBeInstanceOf(ApiError);
  expect(failureMessage(error)).toBe("Storm Silver: page not found");
  expect(failureMessage(new TypeError("offline"))).toBe("The request could not be completed.");
});
