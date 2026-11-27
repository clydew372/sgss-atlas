import { afterEach, describe, expect, mock, spyOn, test } from "bun:test";
import type { DatasetIdentity } from "./api";
import { ApiError, fetchArea, fetchDatasets, fetchLocation, fetchLocations } from "./api";

const sg: DatasetIdentity = {
  id: "sacred-gold-dataset",
  game: { hack: "sacred_gold", hack_version: "1.05" },
};

afterEach(() => {
  mock.restore();
});

function requestedUrls(fetchSpy: { mock: { calls: unknown[][] } }): string[] {
  return fetchSpy.mock.calls.map(([url]) => String(url));
}

describe("request scope", () => {
  test("every request names the dataset, hack and intent", async () => {
    const fetchSpy = spyOn(globalThis, "fetch");
    for (let call = 0; call < 4; call += 1) {
      fetchSpy.mockResolvedValueOnce(Response.json({ datasets: [sg] }));
    }
    expect(await fetchDatasets()).toEqual([sg]);
    await fetchLocations(sg);
    await fetchLocation({ page_id: 10, revision_id: "18446744073709551615" }, sg);
    await fetchArea(7, sg);
    expect(requestedUrls(fetchSpy)).toEqual([
      "/api/datasets?published=true",
      "/api/locations?dataset_id=sacred-gold-dataset&hack=sacred_gold",
      "/api/locations/10?dataset_id=sacred-gold-dataset&hack=sacred_gold&revision_id=18446744073709551615&fields=slots",
      "/api/areas/7?dataset_id=sacred-gold-dataset&hack=sacred_gold&fields=slots",
    ]);
  });
});

describe("failed requests", () => {
  async function failure(response: Response): Promise<unknown> {
    spyOn(globalThis, "fetch").mockResolvedValue(response);
    return fetchArea(7, sg).catch((error: unknown) => error);
  }

  test("an error answer surfaces the server's message", async () => {
    const error = await failure(Response.json({ error: "area not found" }, { status: 404 }));
    expect(error).toBeInstanceOf(ApiError);
    expect((error as ApiError).message).toBe("area not found");
  });

  test("an error answer without a message names the status", async () => {
    const error = await failure(Response.json({}, { status: 503 }));
    expect((error as ApiError).message).toBe("/api/areas/7 answered 503");
  });

  test("a non-JSON answer is an ApiError, not a parse exception", async () => {
    const error = await failure(new Response("<html>", { status: 502 }));
    expect(error).toBeInstanceOf(ApiError);
    expect((error as ApiError).message).toBe("/api/areas/7 returned invalid JSON (HTTP 502)");
  });
});
