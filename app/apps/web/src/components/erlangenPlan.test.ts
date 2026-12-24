import { describe, expect, it } from "bun:test";

import { decodeDeltaLine, ERLANGEN_BOUNDS, ERLANGEN_PLAN } from "@/components/erlangenPlan";

describe("erlangenPlan", () => {
  it("decodes delta-encoded coordinates", () => {
    const line = decodeDeltaLine([5646, 13317, 181, -21]);
    expect(line[0]?.latitude).toBeCloseTo(49.55646, 9);
    expect(line[0]?.longitude).toBeCloseTo(11.03317, 9);
    expect(line[1]?.latitude).toBeCloseTo(49.55827, 9);
    expect(line[1]?.longitude).toBeCloseTo(11.03296, 9);
  });

  it("provides the boundary, areas, roads and labels from the supplied plan", () => {
    expect(ERLANGEN_PLAN.boundary.length).toBe(1);
    expect(ERLANGEN_PLAN.areas.wald.length).toBe(209);
    expect(ERLANGEN_PLAN.areas.gruen.length).toBe(330);
    expect(ERLANGEN_PLAN.lines.s3.length).toBe(3385);
    expect(ERLANGEN_PLAN.names[0]?.name).toBe("Zeppelinstraße");
    expect(ERLANGEN_PLAN.places.length).toBe(46);
  });

  it("contains the report locations within the city bounds", () => {
    expect(ERLANGEN_BOUNDS.minLatitude).toBeLessThan(49.5547044);
    expect(ERLANGEN_BOUNDS.maxLatitude).toBeGreaterThan(49.5975559);
    expect(ERLANGEN_BOUNDS.minLongitude).toBeLessThan(10.9769011);
    expect(ERLANGEN_BOUNDS.maxLongitude).toBeGreaterThan(11.0205592);
  });
});
