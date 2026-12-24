import { describe, expect, it } from "bun:test";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";

import type { MapLocation } from "@/api/generated";
import { ErlangenMap } from "@/components/ErlangenMap";

const source = "https://ratsinfo.erlangen.de/vo0050.asp?__kvonr=1";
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
    source_urls: [source],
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
  it("shows tiles, markers, attribution and unresolved locations", () => {
    const { container } = render(<ErlangenMap locations={locations} />);

    expect(container.querySelectorAll('img[src*="tile.openstreetmap.org"]').length).toBeGreaterThan(
      0,
    );
    expect(screen.getByRole("button", { name: "1: Hedenusstraße, Schulstraße" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "© OpenStreetMap contributors" })).toBeTruthy();
    expect(screen.getByText("Nicht eindeutig verortet")).toBeTruthy();
    expect(screen.getByText("Kein eindeutiger Straßentreffer in Erlangen.")).toBeTruthy();
    expect(screen.getByText("Antrag auf eine Schulstraße")).toBeTruthy();
  });

  it("zooms and selects another marker", async () => {
    const { container } = render(<ErlangenMap locations={locations} />);

    fireEvent.click(screen.getByRole("button", { name: "Karte vergrößern" }));
    await waitFor(() => {
      const sources = Array.from(container.querySelectorAll("img")).map((image) => image.src);
      expect(sources.some((sourceUrl) => sourceUrl.includes("/13/"))).toBe(true);
    });
    fireEvent.click(screen.getByRole("button", { name: /2\. Böhmlach/u }));
    expect(screen.getByText("Bebauungsplanabweichender Beschluss")).toBeTruthy();
  });

  it("explains when no locations are available", () => {
    render(<ErlangenMap locations={[]} />);
    expect(screen.getByText(/Keine Straßen- oder Ortsbezüge/u)).toBeTruthy();
  });
});
