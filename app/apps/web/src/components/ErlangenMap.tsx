import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";

import type { MapLocation } from "@/api/generated";
import { project, unproject, TILE_SIZE, type LatLon } from "@/components/mapMath";

const MAP_HEIGHT = 420;
const DEFAULT_CENTER: LatLon = { latitude: 49.5932, longitude: 11.0075 };
const statusLabels = {
  antrag: "Antrag",
  vorplanung: "Vorplanung",
  beschluss: "Beschluss",
  information: "Information",
  sonstiges: "Sonstiges",
} as const;

const locationKey = (location: MapLocation) =>
  `${location.street}|${location.title}|${location.latitude}|${location.longitude}`;

const SourceLinks = ({ urls }: { urls?: string[] }) => {
  if (!urls?.length) {
    return null;
  }
  return (
    <div className="mt-3 flex flex-wrap gap-2">
      {urls.map((url, index) => (
        <a
          key={url}
          href={url}
          target="_blank"
          rel="noreferrer"
          className="rounded-full border border-ultramarin/25 px-3 py-1 text-xs font-semibold text-ultramarin hover:bg-ultramarin hover:text-alabaster"
        >
          Originalquelle {index + 1} ↗
        </a>
      ))}
    </div>
  );
};

const LocationDetails = ({ location }: { location: MapLocation }) => (
  <article className="rounded-2xl border border-ultramarin/15 bg-hellcreme p-5">
    <div className="flex flex-wrap items-center gap-2">
      <span className="rounded-full bg-ultramarin px-3 py-1 text-xs font-bold text-alabaster">
        {statusLabels[location.status ?? "sonstiges"]}
      </span>
      <span className="text-xs font-semibold text-graublau">{location.street}</span>
    </div>
    <h3 className="mt-3 font-archivo text-xl font-extrabold text-ultramarin">{location.title}</h3>
    <p className="mt-2 text-sm leading-6 text-darkblue">{location.description}</p>
    {location.display_name ? (
      <p className="mt-2 text-xs text-graublau">Kartentreffer: {location.display_name}</p>
    ) : null}
    <SourceLinks urls={location.source_urls} />
  </article>
);

export const ErlangenMap = ({ locations }: { locations: MapLocation[] }) => {
  const markers = useMemo(
    () =>
      locations.filter(
        (location) =>
          location.geocode_status === "found" &&
          typeof location.latitude === "number" &&
          typeof location.longitude === "number",
      ),
    [locations],
  );
  const unresolved = useMemo(
    () =>
      markers.length === locations.length
        ? []
        : locations.filter((location) => !markers.includes(location)),
    [locations, markers],
  );
  const [center, setCenter] = useState<LatLon>(DEFAULT_CENTER);
  const [zoom, setZoom] = useState(12);
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [width, setWidth] = useState(800);
  const containerRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<{
    x: number;
    y: number;
    center: LatLon;
  } | null>(null);

  useEffect(() => {
    const element = containerRef.current;
    if (!element) {
      return;
    }
    const updateWidth = () => setWidth(element.clientWidth || 800);
    updateWidth();
    if (typeof ResizeObserver === "undefined") {
      return;
    }
    const observer = new ResizeObserver(updateWidth);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!markers.length) {
      setSelectedKey(null);
      return;
    }
    setCenter({
      latitude:
        markers.reduce((sum, location) => sum + (location.latitude ?? 0), 0) / markers.length,
      longitude:
        markers.reduce((sum, location) => sum + (location.longitude ?? 0), 0) / markers.length,
    });
    setZoom(markers.length > 1 ? 12 : 14);
    setSelectedKey((current) =>
      current && markers.some((location) => locationKey(location) === current)
        ? current
        : markers[0]
          ? locationKey(markers[0])
          : null,
    );
  }, [markers]);

  const selected = markers.find((location) => locationKey(location) === selectedKey) ?? markers[0];
  const centerPoint = project(center, zoom);
  const left = centerPoint.x - width / 2;
  const top = centerPoint.y - MAP_HEIGHT / 2;
  const tileCount = 2 ** zoom;
  const tiles: Array<{ x: number; y: number; left: number; top: number }> = [];
  for (let x = Math.floor(left / TILE_SIZE); x <= Math.floor((left + width) / TILE_SIZE); x += 1) {
    for (
      let y = Math.floor(top / TILE_SIZE);
      y <= Math.floor((top + MAP_HEIGHT) / TILE_SIZE);
      y += 1
    ) {
      if (y < 0 || y >= tileCount) {
        continue;
      }
      tiles.push({
        x: (x + tileCount) % tileCount,
        y,
        left: x * TILE_SIZE - left,
        top: y * TILE_SIZE - top,
      });
    }
  }

  const selectLocation = (location: MapLocation) => {
    setSelectedKey(locationKey(location));
    setCenter({
      latitude: location.latitude ?? center.latitude,
      longitude: location.longitude ?? center.longitude,
    });
    setZoom((current) => Math.max(current, 14));
  };

  const panBy = (x: number, y: number) => {
    setCenter(unproject({ x: centerPoint.x + x, y: centerPoint.y + y }, zoom));
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const movements: Record<string, [number, number]> = {
      ArrowLeft: [80, 0],
      ArrowRight: [-80, 0],
      ArrowUp: [0, 80],
      ArrowDown: [0, -80],
    };
    const movement = movements[event.key];
    if (movement) {
      event.preventDefault();
      panBy(...movement);
    }
  };

  const handlePointerDown = (event: PointerEvent<HTMLDivElement>) => {
    event.currentTarget.setPointerCapture(event.pointerId);
    dragRef.current = { x: event.clientX, y: event.clientY, center };
  };

  const handlePointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag) {
      return;
    }
    const start = project(drag.center, zoom);
    setCenter(
      unproject(
        {
          x: start.x - (event.clientX - drag.x),
          y: start.y - (event.clientY - drag.y),
        },
        zoom,
      ),
    );
  };

  const handlePointerUp = (event: PointerEvent<HTMLDivElement>) => {
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    dragRef.current = null;
  };

  if (!locations.length) {
    return (
      <p className="rounded-2xl border border-dashed border-ultramarin/30 bg-hellcreme p-5 text-sm text-graublau">
        Keine Straßen- oder Ortsbezüge in den verarbeiteten Dokumenten gefunden.
      </p>
    );
  }

  return (
    <div>
      {markers.length ? (
        <>
          <div
            ref={containerRef}
            role="region"
            aria-label="Interaktive Karte von Erlangen. Mit Pfeiltasten verschiebbar."
            tabIndex={0}
            onKeyDown={handleKeyDown}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            className="relative cursor-grab overflow-hidden rounded-2xl border border-ultramarin/20 bg-nebelblau/30 outline-none active:cursor-grabbing focus:ring-2 focus:ring-himmelblau"
            style={{ height: MAP_HEIGHT, touchAction: "none" }}
          >
            {tiles.map((tile) => (
              <img
                key={`${zoom}/${tile.x}/${tile.y}`}
                src={`https://tile.openstreetmap.org/${zoom}/${tile.x}/${tile.y}.png`}
                alt=""
                draggable={false}
                className="pointer-events-none absolute max-w-none select-none"
                style={{
                  left: tile.left,
                  top: tile.top,
                  width: TILE_SIZE,
                  height: TILE_SIZE,
                }}
              />
            ))}
            {markers.map((location, index) => {
              const point = project(
                {
                  latitude: location.latitude ?? 0,
                  longitude: location.longitude ?? 0,
                },
                zoom,
              );
              const markerLeft = point.x - left;
              const markerTop = point.y - top;
              if (
                markerLeft < -30 ||
                markerLeft > width + 30 ||
                markerTop < -30 ||
                markerTop > MAP_HEIGHT + 30
              ) {
                return null;
              }
              const active = selected && locationKey(location) === locationKey(selected);
              return (
                <button
                  key={locationKey(location)}
                  type="button"
                  aria-label={`${index + 1}: ${location.street}, ${location.title}`}
                  onClick={() => selectLocation(location)}
                  className={`absolute flex h-8 w-8 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border-2 border-white font-archivo text-xs font-black shadow-lg ${
                    active ? "bg-ultramarin text-white" : "bg-zinnober text-white"
                  }`}
                  style={{ left: markerLeft, top: markerTop }}
                >
                  {index + 1}
                </button>
              );
            })}
            <a
              href="https://www.openstreetmap.org/copyright"
              target="_blank"
              rel="noreferrer"
              className="absolute right-2 bottom-2 rounded bg-white/90 px-2 py-1 text-[11px] text-darkblue"
            >
              © OpenStreetMap contributors
            </a>
          </div>
          <div className="mt-3 flex items-center justify-between gap-3">
            <p className="text-xs text-graublau">
              Karte verschieben oder Pfeiltasten verwenden. Marker zeigen Dokumententhemen, nicht
              automatisch Baustellen.
            </p>
            <div className="flex shrink-0 gap-2">
              <button
                type="button"
                aria-label="Karte verkleinern"
                onClick={() => setZoom((current) => Math.max(10, current - 1))}
                className="h-9 w-9 rounded-lg border border-ultramarin/25 bg-white font-bold text-ultramarin"
              >
                −
              </button>
              <button
                type="button"
                aria-label="Karte vergrößern"
                onClick={() => setZoom((current) => Math.min(17, current + 1))}
                className="h-9 w-9 rounded-lg border border-ultramarin/25 bg-white font-bold text-ultramarin"
              >
                +
              </button>
            </div>
          </div>
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            {markers.map((location, index) => (
              <button
                key={locationKey(location)}
                type="button"
                onClick={() => selectLocation(location)}
                className={`rounded-xl border p-3 text-left ${
                  selected && locationKey(location) === locationKey(selected)
                    ? "border-ultramarin bg-hellcreme"
                    : "border-ultramarin/15 bg-white"
                }`}
              >
                <span className="font-archivo text-sm font-extrabold text-zinnober">
                  {index + 1}. {location.street}
                </span>
                <span className="mt-1 block text-sm font-semibold text-ultramarin">
                  {location.title}
                </span>
              </button>
            ))}
          </div>
          {selected ? (
            <div className="mt-4">
              <LocationDetails location={selected} />
            </div>
          ) : null}
        </>
      ) : null}
      {unresolved.length ? (
        <div className={markers.length ? "mt-6" : ""}>
          <h3 className="font-archivo text-lg font-extrabold text-ultramarin">
            Nicht eindeutig verortet
          </h3>
          <div className="mt-3 space-y-3">
            {unresolved.map((location) => (
              <article
                key={locationKey(location)}
                className="rounded-2xl border border-dashed border-zinnober/40 bg-white p-4"
              >
                <p className="font-semibold text-ultramarin">
                  {location.street}: {location.title}
                </p>
                <p className="mt-1 text-sm text-graublau">
                  {location.geocode_note ?? "Keine eindeutigen Koordinaten verfügbar."}
                </p>
                <SourceLinks urls={location.source_urls} />
              </article>
            ))}
          </div>
        </div>
      ) : null}
    </div>
  );
};
