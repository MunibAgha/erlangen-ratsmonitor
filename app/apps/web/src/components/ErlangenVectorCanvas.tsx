import { useEffect, useRef } from "react";

import { ERLANGEN_PLAN, type ErlangenPlan } from "@/components/erlangenPlan";
import { project, type LatLon, type Point } from "@/components/mapMath";

type Box = { left: number; right: number; top: number; bottom: number };
type LineKey = keyof ErlangenPlan["lines"];
type AreaKey = keyof ErlangenPlan["areas"];

type Props = {
  center: LatLon;
  zoom: number;
  width: number;
  height: number;
  markers: LatLon[];
};

const intersects = (a: Box, b: Box) =>
  a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;

const union = (a: Box, b: Box): Box => ({
  left: Math.min(a.left, b.left),
  right: Math.max(a.right, b.right),
  top: Math.min(a.top, b.top),
  bottom: Math.max(a.bottom, b.bottom),
});

const lineStyles: Array<{
  key: LineKey;
  color: string;
  width: (zoom: number) => number;
  dash?: number[];
}> = [
  { key: "fluss", color: "#B8C2D9", width: (zoom) => (zoom < 13 ? 1 : zoom < 15 ? 1.6 : 2.4) },
  { key: "s4", color: "#C9C6C6", width: (zoom) => (zoom < 14.5 ? 0 : zoom < 16 ? 0.8 : 1.4) },
  {
    key: "s3",
    color: "#B3B4BB",
    width: (zoom) => (zoom < 12.5 ? 0.35 : zoom < 14 ? 0.8 : zoom < 15 ? 1.7 : zoom < 16 ? 3 : 5),
  },
  {
    key: "s2",
    color: "#9A9EAA",
    width: (zoom) => (zoom < 13 ? 1 : zoom < 15 ? 2.2 : zoom < 16 ? 4 : 6),
  },
  {
    key: "s1",
    color: "#7D8495",
    width: (zoom) => (zoom < 13 ? 1.4 : zoom < 15 ? 2.8 : zoom < 16 ? 5 : 7),
  },
  {
    key: "s0",
    color: "#545D75",
    width: (zoom) => (zoom < 13 ? 2 : zoom < 15 ? 3.4 : zoom < 16 ? 5.5 : 8),
  },
  { key: "bahn", color: "#1B2B50", width: (zoom) => (zoom < 14 ? 1 : 1.6), dash: [5, 4] },
];

const areaStyles: Array<{ key: AreaKey; color: string }> = [
  { key: "gruen", color: "#F3EBDF" },
  { key: "wald", color: "#E6DFD7" },
  { key: "wasser", color: "#B8C2D9" },
];

export const ErlangenVectorCanvas = ({ center, zoom, width, height, markers }: Props) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      const canvas = canvasRef.current;
      if (!canvas) {
        return;
      }
      const ratio = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.max(1, Math.round(width * ratio));
      canvas.height = Math.max(1, Math.round(height * ratio));
      const context = canvas.getContext("2d");
      if (!context) {
        return;
      }
      context.setTransform(ratio, 0, 0, ratio, 0, 0);
      context.clearRect(0, 0, width, height);
      context.fillStyle = "#FFF4E2";
      context.fillRect(0, 0, width, height);
      context.lineCap = "round";
      context.lineJoin = "round";

      const centerPoint = project(center, zoom);
      const left = centerPoint.x - width / 2;
      const top = centerPoint.y - height / 2;
      const toScreen = (location: LatLon): Point => {
        const point = project(location, zoom);
        return { x: point.x - left, y: point.y - top };
      };
      const viewport: Box = { left: -80, right: width + 80, top: -80, bottom: height + 80 };

      const traceLine = (line: LatLon[]): Box | null => {
        if (line.length < 2) {
          return null;
        }
        let bounds: Box | null = null;
        line.forEach((location, index) => {
          const point = toScreen(location);
          if (index === 0) {
            context.moveTo(point.x, point.y);
          } else {
            context.lineTo(point.x, point.y);
          }
          const pointBox = { left: point.x, right: point.x, top: point.y, bottom: point.y };
          bounds = bounds ? union(bounds, pointBox) : pointBox;
        });
        return bounds;
      };

      const strokeLine = (
        line: LatLon[],
        color: string,
        lineWidth: number,
        dash: number[] = [],
      ) => {
        if (lineWidth <= 0) {
          return;
        }
        context.beginPath();
        const bounds = traceLine(line);
        if (!bounds || !intersects(bounds, viewport)) {
          return;
        }
        context.strokeStyle = color;
        context.lineWidth = lineWidth;
        context.setLineDash(dash);
        context.stroke();
      };

      const fillPolygon = (polygon: LatLon[][], color: string) => {
        context.beginPath();
        let bounds: Box | null = null;
        for (const ring of polygon) {
          const ringBounds = traceLine(ring);
          if (ringBounds) {
            bounds = bounds ? union(bounds, ringBounds) : ringBounds;
            context.closePath();
          }
        }
        if (!bounds || !intersects(bounds, viewport)) {
          return;
        }
        context.fillStyle = color;
        context.fill("evenodd");
      };

      for (const ring of ERLANGEN_PLAN.boundary) {
        fillPolygon([ring], "#FFFBF3");
      }
      for (const { key, color } of areaStyles) {
        for (const polygon of ERLANGEN_PLAN.areas[key]) {
          fillPolygon(polygon, color);
        }
      }
      for (const style of lineStyles) {
        for (const line of ERLANGEN_PLAN.lines[style.key]) {
          strokeLine(line, style.color, style.width(zoom), style.dash);
        }
      }
      for (const ring of ERLANGEN_PLAN.boundary) {
        strokeLine(ring, "#2E4C8C", 2, [2, 6]);
      }

      const occupied: Box[] = [];
      for (const marker of markers) {
        const point = toScreen(marker);
        occupied.push({
          left: point.x - 20,
          right: point.x + 20,
          top: point.y - 20,
          bottom: point.y + 20,
        });
      }
      context.textAlign = "center";
      context.textBaseline = "middle";

      const drawLabel = (
        text: string,
        x: number,
        y: number,
        size: number,
        weight: number,
        family: string,
        color: string,
        angle = 0,
      ) => {
        context.font = `${weight} ${size}px ${family}`;
        const textWidth = context.measureText(text).width;
        const cosine = Math.abs(Math.cos(angle));
        const sine = Math.abs(Math.sin(angle));
        const boxWidth = textWidth * cosine + size * sine + 8;
        const boxHeight = textWidth * sine + size * cosine + 6;
        const box = {
          left: x - boxWidth / 2,
          right: x + boxWidth / 2,
          top: y - boxHeight / 2,
          bottom: y + boxHeight / 2,
        };
        if (box.left < 0 || box.right > width || box.top < 0 || box.bottom > height) {
          return false;
        }
        if (occupied.some((other) => intersects(box, other))) {
          return false;
        }
        context.save();
        context.translate(x, y);
        context.rotate(angle);
        context.font = `${weight} ${size}px ${family}`;
        context.strokeStyle = "#FFFBF3";
        context.lineWidth = 4;
        context.strokeText(text, 0, 0);
        context.fillStyle = color;
        context.fillText(text, 0, 0);
        context.restore();
        occupied.push(box);
        return true;
      };

      for (const place of ERLANGEN_PLAN.places) {
        if (place.name === "Erlangen" || (place.status > 0 && zoom < 14) || zoom >= 16.5) {
          continue;
        }
        const point = toScreen(place.location);
        const size = place.status ? 14 : zoom < 12.5 ? 13 : 16;
        drawLabel(place.name, point.x, point.y, size, 800, "Archivo, sans-serif", "#2E4C8C");
      }

      if (zoom >= 13.5) {
        const maximumCategory = zoom < 14.5 ? 1 : zoom < 15 ? 2 : 3;
        const seen = new Map<string, Point[]>();
        for (const label of ERLANGEN_PLAN.names) {
          if (label.category > maximumCategory) {
            continue;
          }
          const size = label.category < 2 ? 14 : 13;
          const family = '600 13px "Source Sans 3", sans-serif';
          context.font = label.category < 2 ? `600 ${size}px "Source Sans 3", sans-serif` : family;
          const textWidth = context.measureText(label.name).width;
          const points = label.line.map(toScreen);
          let best: { x: number; y: number; angle: number; length: number } | null = null;
          for (let index = 1; index < points.length; index += 1) {
            const start = points[index - 1];
            const end = points[index];
            if (!start || !end) {
              continue;
            }
            const dx = end.x - start.x;
            const dy = end.y - start.y;
            const length = Math.hypot(dx, dy);
            if (length < textWidth * 1.02 || (best && length <= best.length)) {
              continue;
            }
            best = {
              x: (start.x + end.x) / 2,
              y: (start.y + end.y) / 2,
              angle: Math.atan2(dy, dx),
              length,
            };
          }
          if (!best) {
            continue;
          }
          let angle = best.angle;
          if (angle > Math.PI / 2) {
            angle -= Math.PI;
          }
          if (angle < -Math.PI / 2) {
            angle += Math.PI;
          }
          const previous = seen.get(label.name) ?? [];
          if (previous.some((point) => Math.hypot(point.x - best.x, point.y - best.y) < 260)) {
            continue;
          }
          const drawn = drawLabel(
            label.name,
            best.x,
            best.y,
            size,
            600,
            '"Source Sans 3", sans-serif',
            "#1B2B50",
            angle,
          );
          if (drawn) {
            seen.set(label.name, [...previous, { x: best.x, y: best.y }]);
          }
        }
      }
      context.setLineDash([]);
    });
    return () => cancelAnimationFrame(frame);
  }, [center, height, markers, width, zoom]);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      data-testid="erlangen-vector-map"
      className="pointer-events-none absolute inset-0 h-full w-full"
    />
  );
};
