import { beforeEach, describe, expect, it, spyOn } from "bun:test";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";

import type { MapLocation, SourceMetadata } from "@/api/generated";
import { ErlangenMap } from "@/components/ErlangenMap";

const source = "https://ratsinfo.erlangen.de/vo0050.asp?__kvonr=1";
const otherSource = "https://ratsinfo.erlangen.de/vo0050.asp?__kvonr=2";
const sources: SourceMetadata[] = [
  {
    id: "source-1",
    title: "Erste Vorlage",
    url: source,
    kind: "html",
    finance_score: 1,
    planning_score: 1,
    truncated: false,
  },
  {
    id: "source-2",
    title: "Zweite Vorlage",
    url: otherSource,
    kind: "html",
    finance_score: 0,
    planning_score: 2,
    truncated: false,
  },
];
const locations: MapLocation[] = [
  {
    title: "Schulstraße",
    street: "Hedenusstraße",
    description: "Antrag auf eine Schulstraße",
    status: "antrag",
    source_urls: [source],
    latitude: 49.5975559,
    longitude: 10.9769011,
    geocode_status: "found",
  },
  {
    title: "Wendehammer",
    street: "Böhmlach",
    description: "Bebauungsplanabweichender Beschluss",
    status: "beschluss",
    source_urls: [otherSource],
    latitude: 49.5547044,
    longitude: 11.0205592,
    geocode_status: "found",
  },
  {
    title: "Parken",
    street: "Großparkplatz",
    description: "Mehrdeutiger Ort",
    source_urls: [source],
    geocode_status: "unresolved",
    geocode_note: "Kein eindeutiger Straßentreffer in Erlangen.",
  },
];

describe("ErlangenMap", () => {
  beforeEach(() => {
    spyOn(window.HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
  });

  it("shows the vector map, markers, location list, attribution and unresolved locations", () => {
    const { container } = render(<ErlangenMap locations={locations} />);

    expect(screen.getByTestId("erlangen-vector-map")).toBeTruthy();
    expect(container.querySelectorAll('img[src*="tile.openstreetmap.org"]').length).toBe(0);
    expect(screen.getByRole("button", { name: "Hedenusstraße: 1 Thema" })).toBeTruthy();
    expect(screen.getByRole("complementary", { name: "Orte in dieser Auswahl" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "OpenStreetMap-Mitwirkende" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Overture Maps" })).toBeTruthy();
    expect(screen.getByText("Nicht eindeutig verortet")).toBeTruthy();
    expect(screen.getByText("Kein eindeutiger Straßentreffer in Erlangen.")).toBeTruthy();
  });

  it("opens and closes a popup with the location details and sources", async () => {
    render(<ErlangenMap locations={locations} />);

    fireEvent.click(screen.getByRole("button", { name: "Hedenusstraße: 1 Thema" }));
    const dialog = await screen.findByRole("dialog", { name: "Details zu Hedenusstraße" });
    expect(dialog).toBeTruthy();
    expect(within(dialog).getByText("Antrag auf eine Schulstraße")).toBeTruthy();
    expect(within(dialog).getByRole("link", { name: "Originalquelle 1 ↗" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Popup schließen" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("groups topics at the same coordinates", async () => {
    const grouped = [
      locations[0],
      {
        ...locations[0],
        title: "Schulweg",
        description: "Ein zweiter Schulweg am selben Ort",
        status: "information",
      },
      locations[1],
    ] as MapLocation[];
    render(<ErlangenMap locations={grouped} />);

    const marker = screen.getByRole("button", { name: "Hedenusstraße: 2 Themen" });
    expect(marker.textContent).toBe("2");
    fireEvent.click(marker);
    expect(await screen.findByRole("dialog", { name: "Details zu Hedenusstraße" })).toBeTruthy();
    expect(screen.getByText("Antrag auf eine Schulstraße")).toBeTruthy();
    expect(screen.getByText("Ein zweiter Schulweg am selben Ort")).toBeTruthy();
  });

  it("filters by status, search text and original source", () => {
    render(<ErlangenMap locations={locations} sources={sources} />);

    fireEvent.click(screen.getByRole("button", { name: "Beschluss" }));
    expect(screen.queryByRole("button", { name: "Hedenusstraße: 1 Thema" })).toBeNull();
    expect(screen.getByRole("button", { name: "Böhmlach: 1 Thema" })).toBeTruthy();
    expect(screen.getByRole("status").textContent).toBe("1 Ort · 1 Thema");

    fireEvent.click(screen.getByRole("button", { name: "Filter zurücksetzen" }));
    fireEvent.change(screen.getByLabelText("Ort oder Thema suchen"), {
      target: { value: "Wendehammer" },
    });
    expect(screen.queryByRole("button", { name: "Hedenusstraße: 1 Thema" })).toBeNull();
    expect(screen.getByRole("button", { name: "Böhmlach: 1 Thema" })).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Filter zurücksetzen" }));
    fireEvent.change(screen.getByLabelText("Originalquelle"), {
      target: { value: otherSource },
    });
    expect(screen.queryByRole("button", { name: "Hedenusstraße: 1 Thema" })).toBeNull();
    expect(screen.getByRole("button", { name: "Böhmlach: 1 Thema" })).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Filter zurücksetzen" }));
    expect(screen.getByRole("status").textContent).toBe("2 Orte · 3 Themen");
  });

  it("changes the map zoom and explains empty filter results", async () => {
    render(<ErlangenMap locations={locations} />);
    const map = screen.getByRole("region", { name: /Interaktive Karte/u });
    const before = Number(map.getAttribute("data-zoom"));

    fireEvent.click(screen.getByRole("button", { name: "Karte vergrößern" }));
    await waitFor(() => {
      expect(Number(map.getAttribute("data-zoom"))).toBe(before + 1);
    });
    fireEvent.change(screen.getByLabelText("Ort oder Thema suchen"), {
      target: { value: "nicht vorhanden" },
    });
    expect(screen.getByText("Keine Orte entsprechen den gewählten Filtern.")).toBeTruthy();
  });

  it("explains when no locations are available", () => {
    render(<ErlangenMap locations={[]} />);
    expect(screen.getByText(/Keine Straßen- oder Ortsbezüge/u)).toBeTruthy();
  });
});
