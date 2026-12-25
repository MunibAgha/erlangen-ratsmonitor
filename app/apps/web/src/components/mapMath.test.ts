import { describe, expect, it } from "bun:test";

import { fitBounds, project, unproject } from "@/components/mapMath";

describe("mapMath", () => {
  it("projects the origin at zoom zero", () => {
    expect(project({ latitude: 0, longitude: 0 }, 0)).toEqual({ x: 128, y: 128 });
  });

  it("round-trips Erlangen coordinates", () => {
    const original = { latitude: 49.5975559, longitude: 10.9769011 };
    const result = unproject(project(original, 14), 14);
    expect(result.latitude).toBeCloseTo(original.latitude, 9);
    expect(result.longitude).toBeCloseTo(original.longitude, 9);
  });

  it("fits a single location at the maximum detail zoom", () => {
    const original = { latitude: 49.5975559, longitude: 10.9769011 };
    const result = fitBounds([original], 800, 560);
    expect(result?.zoom).toBe(15);
    expect(result?.center.latitude).toBeCloseTo(original.latitude, 9);
    expect(result?.center.longitude).toBeCloseTo(original.longitude, 9);
  });

  it("fits multiple locations inside the padded viewport", () => {
    const locations = [
      { latitude: 49.5547044, longitude: 11.0205592 },
      { latitude: 49.5975559, longitude: 10.9769011 },
    ];
    const result = fitBounds(locations, 800, 560);
    expect(result).not.toBeNull();
    if (!result) {
      return;
    }
    for (const location of locations) {
      const point = project(location, result.zoom);
      const center = project(result.center, result.zoom);
      expect(Math.abs(point.x - center.x)).toBeLessThanOrEqual(800 / 2 - 36);
      expect(Math.abs(point.y - center.y)).toBeLessThanOrEqual(560 / 2 - 36);
    }
  });

  it("returns no bounds for an empty selection", () => {
    expect(fitBounds([], 800, 560)).toBeNull();
  });
});
