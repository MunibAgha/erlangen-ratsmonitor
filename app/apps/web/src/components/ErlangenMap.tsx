import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";

import type { MapLocation, SourceMetadata } from "@/api/generated";
import { fitBounds, project, unproject, TILE_SIZE, type LatLon } from "@/components/mapMath";

const DEFAULT_CENTER: LatLon = { latitude: 49.5932, longitude: 11.0075 };
const statusLabels = {
  antrag: "Antrag",
  vorplanung: "Vorplanung",
  beschluss: "Beschluss",
  information: "Information",
  sonstiges: "Sonstiges",
} as const;

type LocationStatus = keyof typeof statusLabels;
type FoundLocation = MapLocation & { latitude: number; longitude: number };
type LocationGroup = {
  key: string;
  name: string;
  latitude: number;
  longitude: number;
  displayName?: string | null;
  locations: FoundLocation[];
};

const isFoundLocation = (location: MapLocation): location is FoundLocation =>
  location.geocode_status === "found" &&
  typeof location.latitude === "number" &&
  Number.isFinite(location.latitude) &&
  typeof location.longitude === "number" &&
  Number.isFinite(location.longitude);

const locationKey = (location: MapLocation) =>
  `${location.street}|${location.title}|${location.description}|${location.latitude}|${location.longitude}`;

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
  <article className="border-t border-ultramarin/15 py-4 first:border-t-0 first:pt-0 last:pb-0">
    <div className="flex flex-wrap items-center gap-2">
      <span className="rounded-full bg-ultramarin px-3 py-1 text-xs font-bold text-alabaster">
        {statusLabels[location.status ?? "sonstiges"]}
      </span>
      <span className="text-xs font-semibold text-graublau">{location.street}</span>
    </div>
    <h4 className="mt-3 font-archivo text-lg font-extrabold text-ultramarin">{location.title}</h4>
    <p className="mt-2 text-sm leading-6 text-darkblue">{location.description}</p>
    <SourceLinks urls={location.source_urls} />
  </article>
);

const groupLocations = (locations: FoundLocation[]): LocationGroup[] => {
  const grouped = new Map<string, LocationGroup>();
  for (const location of locations) {
    const key = `${location.latitude.toFixed(4)},${location.longitude.toFixed(4)}`;
    const current = grouped.get(key);
    if (current) {
      current.locations.push(location);
      continue;
    }
    grouped.set(key, {
      key,
      name: location.street,
      latitude: location.latitude,
      longitude: location.longitude,
      displayName: location.display_name,
      locations: [location],
    });
  }
  return Array.from(grouped.values())
    .map((group) => {
      const names = Array.from(new Set(group.locations.map((location) => location.street)));
      const firstName = names[0] ?? group.name;
      return {
        ...group,
        name:
          names.length === 1
            ? firstName
            : `${firstName} + ${names.length - 1} ${names.length === 2 ? "weiterer Ort" : "weitere Orte"}`,
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name, "de"));
};

export const ErlangenMap = ({
  locations,
  sources = [],
}: {
  locations: MapLocation[];
  sources?: SourceMetadata[];
}) => {
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState<"alle" | LocationStatus>("alle");
  const [source, setSource] = useState("alle");
  const [center, setCenter] = useState<LatLon>(DEFAULT_CENTER);
  const [zoom, setZoom] = useState(12);
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [viewport, setViewport] = useState({ width: 800, height: 560 });
  const containerRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<{
    x: number;
    y: number;
    center: LatLon;
  } | null>(null);

  const statuses = useMemo(
    () =>
      Array.from(new Set(locations.map((location) => location.status ?? "sonstiges"))).sort(
        (a, b) => statusLabels[a].localeCompare(statusLabels[b], "de"),
      ),
    [locations],
  );
  const availableSources = useMemo(
    () =>
      sources.filter((item) =>
        locations.some((location) => location.source_urls?.includes(item.url)),
      ),
    [locations, sources],
  );
  const filteredLocations = useMemo(() => {
    const needle = query.trim().toLocaleLowerCase("de");
    return locations.filter((location) => {
      if (status !== "alle" && (location.status ?? "sonstiges") !== status) {
        return false;
      }
      if (source !== "alle" && !location.source_urls?.includes(source)) {
        return false;
      }
      return (
        !needle ||
        [location.street, location.title, location.description, location.display_name ?? ""]
          .join(" ")
          .toLocaleLowerCase("de")
          .includes(needle)
      );
    });
  }, [locations, query, source, status]);
  const groups = useMemo(
    () => groupLocations(filteredLocations.filter(isFoundLocation)),
    [filteredLocations],
  );
  const unresolved = useMemo(
    () => filteredLocations.filter((location) => !isFoundLocation(location)),
    [filteredLocations],
  );
  const hasGroups = groups.length > 0;
  const selectedGroup = groups.find((group) => group.key === selectedKey) ?? null;
  const filtersActive = query !== "" || status !== "alle" || source !== "alle";

  useEffect(() => {
    const element = containerRef.current;
    if (!element) {
      return;
    }
    const updateViewport = () =>
      setViewport({
        width: element.clientWidth || 800,
        height: element.clientHeight || 560,
      });
    updateViewport();
    if (typeof ResizeObserver === "undefined") {
      return;
    }
    const observer = new ResizeObserver(updateViewport);
    observer.observe(element);
    return () => observer.disconnect();
  }, [hasGroups]);

  useEffect(() => {
    const fitted = fitBounds(groups, viewport.width, viewport.height);
    if (!fitted) {
      setSelectedKey(null);
      return;
    }
    setCenter(fitted.center);
    setZoom(fitted.zoom);
    setSelectedKey((current) =>
      current && groups.some((group) => group.key === current) ? current : null,
    );
  }, [groups, viewport.height, viewport.width]);

  const resetFilters = () => {
    setQuery("");
    setStatus("alle");
    setSource("alle");
    setSelectedKey(null);
  };

  if (!locations.length) {
    return (
      <p className="rounded-2xl border border-dashed border-ultramarin/30 bg-hellcreme p-5 text-sm text-graublau">
        Keine Straßen- oder Ortsbezüge in den verarbeiteten Dokumenten gefunden.
      </p>
    );
  }

  const centerPoint = project(center, zoom);
  const left = centerPoint.x - viewport.width / 2;
  const top = centerPoint.y - viewport.height / 2;
  const tileCount = 2 ** zoom;
  const tiles: Array<{ x: number; y: number; left: number; top: number }> = [];
  for (
    let x = Math.floor(left / TILE_SIZE);
    x <= Math.floor((left + viewport.width) / TILE_SIZE);
    x += 1
  ) {
    for (
      let y = Math.floor(top / TILE_SIZE);
      y <= Math.floor((top + viewport.height) / TILE_SIZE);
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

  const selectGroup = (group: LocationGroup) => {
    setSelectedKey(group.key);
    setCenter({ latitude: group.latitude, longitude: group.longitude });
    setZoom((current) => Math.max(current, 15));
  };

  const panBy = (x: number, y: number) => {
    setCenter(unproject({ x: centerPoint.x + x, y: centerPoint.y + y }, zoom));
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === "Escape") {
      setSelectedKey(null);
      return;
    }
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
    if (event.button !== 0) {
      return;
    }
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

  return (
    <div>
      <div className="rounded-2xl border border-ultramarin/15 bg-hellcreme p-4">
        <div className="flex flex-wrap gap-2" aria-label="Nach Status filtern">
          <button
            type="button"
            aria-pressed={status === "alle"}
            onClick={() => setStatus("alle")}
            className="rounded-lg border-2 border-ultramarin px-3 py-2 text-xs font-bold text-ultramarin aria-pressed:bg-ultramarin aria-pressed:text-alabaster"
          >
            Alle Status
          </button>
          {statuses.map((item) => (
            <button
              key={item}
              type="button"
              aria-pressed={status === item}
              onClick={() => setStatus(item)}
              className="rounded-lg border-2 border-ultramarin px-3 py-2 text-xs font-bold text-ultramarin aria-pressed:bg-ultramarin aria-pressed:text-alabaster"
            >
              {statusLabels[item]}
            </button>
          ))}
        </div>
        <div className="mt-3 flex flex-wrap gap-3">
          <label className="min-w-52 flex-1 text-xs font-bold text-ultramarin">
            Ort oder Thema suchen
            <input
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="z. B. Hedenusstraße oder Schule"
              className="mt-1 w-full rounded-lg border-2 border-ultramarin/25 bg-white px-3 py-2 text-sm font-semibold text-darkblue outline-none focus:border-ultramarin"
            />
          </label>
          {availableSources.length ? (
            <label className="min-w-52 flex-1 text-xs font-bold text-ultramarin">
              Originalquelle
              <select
                value={source}
                onChange={(event) => setSource(event.target.value)}
                className="mt-1 w-full rounded-lg border-2 border-ultramarin/25 bg-white px-3 py-2 text-sm font-semibold text-darkblue outline-none focus:border-ultramarin"
              >
                <option value="alle">Alle Quellen</option>
                {availableSources.map((item) => (
                  <option key={item.id} value={item.url}>
                    {item.title}
                  </option>
                ))}
              </select>
            </label>
          ) : null}
        </div>
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs font-semibold text-graublau" role="status">
            {groups.length} {groups.length === 1 ? "Ort" : "Orte"} · {filteredLocations.length}{" "}
            {filteredLocations.length === 1 ? "Thema" : "Themen"}
          </p>
          {filtersActive ? (
            <button
              type="button"
              onClick={resetFilters}
              className="text-xs font-bold text-ultramarin underline underline-offset-4"
            >
              Filter zurücksetzen
            </button>
          ) : null}
        </div>
      </div>

      {!filteredLocations.length ? (
        <p className="mt-4 rounded-2xl border border-dashed border-ultramarin/30 bg-hellcreme p-5 text-sm text-graublau">
          Keine Orte entsprechen den gewählten Filtern.
        </p>
      ) : null}

      {hasGroups ? (
        <div className="mt-5 grid items-start gap-5 lg:grid-cols-[minmax(0,1.9fr)_minmax(280px,1fr)]">
          <div>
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
              className="relative min-h-[360px] cursor-grab overflow-hidden rounded-2xl border-2 border-ultramarin bg-nebelblau/30 outline-none active:cursor-grabbing focus:ring-2 focus:ring-himmelblau sm:min-h-[420px]"
              style={{ height: "min(74vh, 720px)", touchAction: "none" }}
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
              {groups.map((group) => {
                const point = project(group, zoom);
                const markerLeft = point.x - left;
                const markerTop = point.y - top;
                if (
                  markerLeft < -30 ||
                  markerLeft > viewport.width + 30 ||
                  markerTop < -30 ||
                  markerTop > viewport.height + 30
                ) {
                  return null;
                }
                const active = selectedKey === group.key;
                return (
                  <button
                    key={group.key}
                    type="button"
                    aria-label={`${group.name}: ${group.locations.length} ${group.locations.length === 1 ? "Thema" : "Themen"}`}
                    aria-pressed={active}
                    onPointerDown={(event) => event.stopPropagation()}
                    onClick={() => selectGroup(group)}
                    className={`absolute z-[5] flex h-8 w-8 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border-3 border-white font-archivo text-xs font-black shadow-lg ${
                      active ? "bg-zinnober text-white" : "bg-ultramarin text-alabaster"
                    }`}
                    style={{ left: markerLeft, top: markerTop }}
                  >
                    {group.locations.length > 1 ? group.locations.length : ""}
                  </button>
                );
              })}
              <div
                className="absolute bottom-12 left-2 z-10 flex flex-col overflow-hidden rounded-lg border-2 border-ultramarin bg-hellcreme"
                onPointerDown={(event) => event.stopPropagation()}
              >
                <button
                  type="button"
                  aria-label="Karte vergrößern"
                  onClick={() => setZoom((current) => Math.min(17, current + 1))}
                  className="h-10 w-10 border-b-2 border-ultramarin font-bold text-ultramarin hover:bg-white"
                >
                  +
                </button>
                <button
                  type="button"
                  aria-label="Karte verkleinern"
                  onClick={() => setZoom((current) => Math.max(10, current - 1))}
                  className="h-10 w-10 font-bold text-ultramarin hover:bg-white"
                >
                  −
                </button>
              </div>
              {selectedGroup ? (
                <div
                  role="dialog"
                  aria-label={`Details zu ${selectedGroup.name}`}
                  className="absolute left-3 top-3 z-20 max-h-[calc(100%-84px)] w-[min(380px,calc(100%-24px))] overflow-y-auto rounded-2xl border-2 border-ultramarin bg-hellcreme p-4 shadow-xl"
                  onPointerDown={(event) => event.stopPropagation()}
                  onPointerMove={(event) => event.stopPropagation()}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <h3 className="font-archivo text-xl font-extrabold text-ultramarin">
                        {selectedGroup.name}
                      </h3>
                      {selectedGroup.displayName ? (
                        <p className="mt-1 text-xs text-graublau">
                          Kartentreffer: {selectedGroup.displayName}
                        </p>
                      ) : null}
                    </div>
                    <button
                      type="button"
                      aria-label="Popup schließen"
                      onClick={() => setSelectedKey(null)}
                      className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-ultramarin/25 font-bold text-ultramarin hover:bg-white"
                    >
                      ×
                    </button>
                  </div>
                  <div className="mt-3">
                    {selectedGroup.locations.map((location, index) => (
                      <LocationDetails
                        key={`${locationKey(location)}-${index}`}
                        location={location}
                      />
                    ))}
                  </div>
                </div>
              ) : null}
              <a
                href="https://www.openstreetmap.org/copyright"
                target="_blank"
                rel="noreferrer"
                onPointerDown={(event) => event.stopPropagation()}
                className="absolute bottom-2 right-2 z-10 rounded bg-white/90 px-2 py-1 text-[11px] text-darkblue"
              >
                © OpenStreetMap contributors
              </a>
            </div>
            <p className="mt-3 text-xs leading-5 text-graublau">
              Karte verschieben oder Pfeiltasten verwenden. Zahl am Marker: mehrere Themen am selben
              Ort. Die Koordinaten bezeichnen den Straßen- oder Ortsbezug, nicht zwingend die genaue
              Maßnahme oder eine bestätigte Baustelle.
            </p>
          </div>
          <aside
            aria-label="Orte in dieser Auswahl"
            className="max-h-[720px] overflow-y-auto rounded-2xl border-2 border-ultramarin bg-hellcreme p-2"
          >
            {groups.map((group) => {
              const active = selectedKey === group.key;
              const multipleStreets =
                new Set(group.locations.map((location) => location.street)).size > 1;
              return (
                <button
                  key={group.key}
                  type="button"
                  aria-pressed={active}
                  onClick={() => selectGroup(group)}
                  className={`block w-full border-b-2 border-sandgrau p-4 text-left last:border-b-0 ${
                    active ? "bg-nebelblau/25" : "hover:bg-white"
                  }`}
                >
                  <span className="flex items-start justify-between gap-3">
                    <span className="font-archivo text-base font-extrabold text-ultramarin">
                      {group.name}
                    </span>
                    {group.locations.length > 1 ? (
                      <span className="shrink-0 rounded-full bg-ultramarin px-2 py-1 text-xs font-bold text-alabaster">
                        {group.locations.length}
                      </span>
                    ) : null}
                  </span>
                  {group.locations.map((location, index) => (
                    <span key={`${locationKey(location)}-${index}`} className="mt-2 block text-sm">
                      <span className="font-semibold text-darkblue">{location.title}</span>
                      {multipleStreets ? (
                        <span className="block text-xs text-graublau">{location.street}</span>
                      ) : null}
                      <span className="mt-1 block text-xs font-semibold text-zinnober">
                        {statusLabels[location.status ?? "sonstiges"]}
                      </span>
                    </span>
                  ))}
                  {active ? (
                    <span className="mt-2 block text-xs font-bold text-ultramarin">
                      Auf der Karte gewählt
                    </span>
                  ) : null}
                </button>
              );
            })}
          </aside>
        </div>
      ) : null}

      {unresolved.length ? (
        <div className={hasGroups ? "mt-6" : "mt-5"}>
          <h3 className="font-archivo text-lg font-extrabold text-ultramarin">
            Nicht eindeutig verortet
          </h3>
          <div className="mt-3 grid gap-3 lg:grid-cols-2">
            {unresolved.map((location, index) => (
              <article
                key={`${locationKey(location)}-${index}`}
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
