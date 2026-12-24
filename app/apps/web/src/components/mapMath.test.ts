import { describe, expect, it } from "bun:test";

import { project, unproject } from "@/components/mapMath";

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
});
