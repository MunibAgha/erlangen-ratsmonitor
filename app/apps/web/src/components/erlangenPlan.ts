import rawPlan from "./erlangenPlan.json";
import type { LatLon } from "./mapMath";

type DeltaLine = number[];
type AreaKey = "wald" | "gruen" | "wasser";
type LineKey = "fluss" | "s0" | "s1" | "s2" | "s3" | "s4" | "bahn";

type RawPlan = {
  grenze: DeltaLine[];
  wald: DeltaLine[][];
  gruen: DeltaLine[][];
  wasser: DeltaLine[][];
  fluss: DeltaLine[];
  s0: DeltaLine[];
  s1: DeltaLine[];
  s2: DeltaLine[];
  s3: DeltaLine[];
  s4: DeltaLine[];
  bahn: DeltaLine[];
  namen: Array<[string, number, DeltaLine]>;
  orte: Array<[string, number, number, number]>;
};

export type ErlangenPlan = {
  boundary: LatLon[][];
  areas: Record<AreaKey, LatLon[][][]>;
  lines: Record<LineKey, LatLon[][]>;
  names: Array<{ name: string; category: number; line: LatLon[] }>;
  places: Array<{ name: string; location: LatLon; status: number }>;
};

export const decodeDeltaLine = (delta: DeltaLine): LatLon[] => {
  const line: LatLon[] = [];
  let x = 0;
  let y = 0;
  for (let index = 0; index < delta.length; index += 2) {
    x += delta[index] ?? 0;
    y += delta[index + 1] ?? 0;
    line.push({ latitude: 49.5 + x / 100000, longitude: 10.9 + y / 100000 });
  }
  return line;
};

const plan = rawPlan as unknown as RawPlan;
const boundary = plan.grenze.map(decodeDeltaLine);
const boundaryPoints = boundary.flat();

export const ERLANGEN_BOUNDS = boundaryPoints.reduce(
  (bounds, location) => ({
    minLatitude: Math.min(bounds.minLatitude, location.latitude),
    maxLatitude: Math.max(bounds.maxLatitude, location.latitude),
    minLongitude: Math.min(bounds.minLongitude, location.longitude),
    maxLongitude: Math.max(bounds.maxLongitude, location.longitude),
  }),
  {
    minLatitude: 90,
    maxLatitude: -90,
    minLongitude: 180,
    maxLongitude: -180,
  },
);

export const ERLANGEN_PLAN: ErlangenPlan = {
  boundary,
  areas: {
    wald: plan.wald.map((polygon) => polygon.map(decodeDeltaLine)),
    gruen: plan.gruen.map((polygon) => polygon.map(decodeDeltaLine)),
    wasser: plan.wasser.map((polygon) => polygon.map(decodeDeltaLine)),
  },
  lines: {
    fluss: plan.fluss.map(decodeDeltaLine),
    s0: plan.s0.map(decodeDeltaLine),
    s1: plan.s1.map(decodeDeltaLine),
    s2: plan.s2.map(decodeDeltaLine),
    s3: plan.s3.map(decodeDeltaLine),
    s4: plan.s4.map(decodeDeltaLine),
    bahn: plan.bahn.map(decodeDeltaLine),
  },
  names: plan.namen.map(([name, category, delta]) => ({
    name,
    category,
    line: decodeDeltaLine(delta),
  })),
  places: plan.orte.map(([name, latitude, longitude, status]) => ({
    name,
    location: { latitude, longitude },
    status,
  })),
};
