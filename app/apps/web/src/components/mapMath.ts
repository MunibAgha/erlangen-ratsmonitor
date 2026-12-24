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
