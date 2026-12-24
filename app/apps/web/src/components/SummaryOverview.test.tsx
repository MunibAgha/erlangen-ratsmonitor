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

  it("prefers structured highlights and reveals the background on demand", () => {
    const url = "https://ratsinfo.erlangen.de/getfile.asp?id=1&type=do";
    render(
      <SummaryOverview
        title="Sitzung"
        overview="Hintergrund Satz."
        highlights={[
          {
            title: "Strukturierter Beschluss",
            text: "Die Vorlage wird angenommen.",
            citations: [{ url, quote: "Die Vorlage wird angenommen.", page: 3 }],
          },
        ]}
        sources={[
          {
            id: "source-1",
            title: "PDF-Vorlage",
            url,
            kind: "pdf",
            finance_score: 1,
            planning_score: 1,
            truncated: false,
            page_count: 3,
          },
        ]}
      />,
    );

    expect(screen.getByText("Strukturierter Beschluss")).toBeTruthy();
    expect(screen.queryByText("Hintergrund Satz.")).toBeNull();
    expect(screen.getByText(/PDF-S. 3/u)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Hintergrund und Details einblenden" }));
    expect(screen.getByText("Hintergrund Satz.")).toBeTruthy();
  });

  it("does not show an expand button for a short overview", () => {
    render(<SummaryOverview title="Vorlage" overview="Nur ein kurzer Satz." />);
    expect(screen.getByText("Nur ein kurzer Satz.")).toBeTruthy();
    expect(screen.queryByRole("button")).toBeNull();
  });
});
