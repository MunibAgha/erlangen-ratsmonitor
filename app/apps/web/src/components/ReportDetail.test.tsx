import { beforeEach, describe, expect, it, spyOn } from "bun:test";
import { render, screen } from "@testing-library/react";

import type { ReportResponse } from "@/api/generated";
import { ReportDetail } from "@/components/ReportDetail";

const url = "https://ratsinfo.erlangen.de/vo0050.asp?__kvonr=1";

const completedReport: ReportResponse = {
  id: "report-1",
  source_url: url,
  status: "completed",
  title: "Finanz- und Planungsvorlage",
  input_tokens: 100,
  output_tokens: 50,
  tokens_estimated: false,
  omitted_documents: 0,
  created_at: "2026-12-24T09:00:00Z",
  updated_at: "2026-12-24T09:01:00Z",
  result: {
    request_url: url,
    title: "Finanz- und Planungsvorlage",
    summary: {
      title: "Finanz- und Planungsvorlage",
      overview: "Eine Vorlage mit Finanzmitteln und einem Bebauungsplan.",
      finance: [
        {
          title: "Mittelbereitstellung",
          amount: "330.000 €",
          text: "Die Mittel werden aus dem allgemeinen Haushalt gedeckt.",
          source_urls: [url],
        },
      ],
      planning: [
        {
          title: "Neues Stadtquartier",
          significance: "hoch",
          text: "Der Rahmenplan wird Grundlage der weiteren Bauleitplanung.",
          source_urls: [url],
        },
      ],
      warnings: ["Ein Anhang wurde gekürzt."],
    },
    sources: [
      {
        id: "source-1",
        title: "Finanz- und Planungsvorlage",
        url,
        kind: "html",
        finance_score: 3,
        planning_score: 3,
        truncated: false,
      },
    ],
    usage: {
      input_tokens: 100,
      output_tokens: 50,
      input_budget: 300000,
      output_budget: 50000,
      tokens_estimated: false,
    },
    map_locations: [
      {
        title: "Schulstraße",
        street: "Hedenusstraße",
        description: "Antrag auf eine Schulstraße",
        status: "antrag",
        source_urls: [url],
        latitude: 49.5975559,
        longitude: 10.9769011,
        geocode_status: "found",
      },
    ],
    warnings: ["Ein Anhang wurde gekürzt."],
  },
};

describe("ReportDetail", () => {
  beforeEach(() => {
    spyOn(window.HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
  });

  it("shows finance, planning, warnings and source links", () => {
    render(<ReportDetail report={completedReport} />);
    expect(screen.getByText("330.000 €")).toBeTruthy();
    expect(screen.getByText("Neues Stadtquartier")).toBeTruthy();
    expect(screen.getByText("Karte: Straßen und Orte")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Hedenusstraße: 1 Thema" })).toBeTruthy();
    expect(screen.getByLabelText("Originalquelle")).toBeTruthy();
    expect(screen.getAllByText("Ein Anhang wurde gekürzt.").length).toBeGreaterThan(0);
    const links = screen.getAllByRole("link", { name: "Quelle 1 ↗" });
    expect(links.length).toBeGreaterThan(0);
    expect(links[0]?.getAttribute("href")).toBe(url);
  });

  it("shows progress while no result is available", () => {
    render(<ReportDetail report={{ ...completedReport, status: "running", result: null }} />);
    expect(screen.getByText(/Dokumente werden gelesen/u)).toBeTruthy();
  });
});
