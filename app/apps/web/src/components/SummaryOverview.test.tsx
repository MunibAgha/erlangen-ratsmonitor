import { describe, expect, it } from "bun:test";
import { fireEvent, render, screen } from "@testing-library/react";

import { SummaryOverview, splitOverviewSentences } from "@/components/SummaryOverview";

describe("SummaryOverview", () => {
  it("keeps German abbreviations inside their sentences", () => {
    expect(
      splitOverviewSentences(
        "Die Kosten betragen ca. 1,8 Mio. €. Der Ausschuss berät z. B. die Schulstraße. Danach folgt der Beschluss.",
      ),
    ).toEqual([
      "Die Kosten betragen ca. 1,8 Mio. €.",
      "Der Ausschuss berät z. B. die Schulstraße.",
      "Danach folgt der Beschluss.",
    ]);
  });

  it("shows four sentences initially and expands the complete overview", () => {
    const overview = [
      "Erster Satz.",
      "Zweiter Satz.",
      "Dritter Satz.",
      "Vierter Satz.",
      "Fünfter Satz.",
      "Sechster Satz.",
    ].join(" ");
    render(<SummaryOverview title="Sitzung" overview={overview} />);

    expect(screen.getByText("Das Wichtigste in Kürze")).toBeTruthy();
    expect(screen.getByText("Erster Satz.")).toBeTruthy();
    expect(screen.getByText("Vierter Satz.")).toBeTruthy();
    expect(screen.queryByText("Fünfter Satz.")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Alle 6 Sätze anzeigen" }));
    expect(screen.getByText("Fünfter Satz.")).toBeTruthy();
    expect(screen.getByText("Sechster Satz.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Weniger anzeigen" }));
    expect(screen.queryByText("Fünfter Satz.")).toBeNull();
  });

  it("does not show an expand button for a short overview", () => {
    render(<SummaryOverview title="Vorlage" overview="Nur ein kurzer Satz." />);
    expect(screen.getByText("Nur ein kurzer Satz.")).toBeTruthy();
    expect(screen.queryByRole("button")).toBeNull();
  });
});
