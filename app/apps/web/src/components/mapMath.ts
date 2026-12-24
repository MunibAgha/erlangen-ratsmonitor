export const TILE_SIZE = 256;

export type LatLon = {
  latitude: number;
  longitude: number;
};

export type Point = {
  x: number;
  y: number;
};

export const project = ({ latitude, longitude }: LatLon, zoom: number): Point => {
  const scale = TILE_SIZE * 2 ** zoom;
  const radians = (latitude * Math.PI) / 180;
  return {
    x: ((longitude + 180) / 360) * scale,
    y: ((1 - Math.log(Math.tan(radians) + 1 / Math.cos(radians)) / Math.PI) / 2) * scale,
  };
};

export const unproject = ({ x, y }: Point, zoom: number): LatLon => {
  const scale = TILE_SIZE * 2 ** zoom;
  const longitude = (x / scale) * 360 - 180;
  const mercator = Math.PI * (1 - (2 * y) / scale);
  const latitude = (Math.atan(Math.sinh(mercator)) * 180) / Math.PI;
  return { latitude, longitude };
};

export const fitBounds = (
  locations: LatLon[],
  width: number,
  height: number,
  padding = 36,
): { center: LatLon; zoom: number } | null => {
  if (!locations.length) {
    return null;
  }
  const points = locations.map((location) => project(location, 0));
  const xs = points.map((point) => point.x);
  const ys = points.map((point) => point.y);
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);
  const center = unproject({ x: (minX + maxX) / 2, y: (minY + maxY) / 2 }, 0);
  if (locations.length === 1) {
    return { center, zoom: 15 };
  }
  const zoomX = Math.log2(Math.max(1, width - 2 * padding) / Math.max(maxX - minX, 0.00001));
  const zoomY = Math.log2(Math.max(1, height - 2 * padding) / Math.max(maxY - minY, 0.00001));
  const zoom = Math.max(10, Math.min(15, Math.floor(Math.min(zoomX, zoomY))));
  return { center, zoom };
};
