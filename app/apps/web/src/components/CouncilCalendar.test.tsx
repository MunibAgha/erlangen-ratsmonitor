import { afterAll, afterEach, describe, expect, it, mock, spyOn } from "bun:test";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";

import type { CalendarResponse } from "@/api/generated";
import { client } from "@/api/generated/client.gen";
import { CouncilCalendar } from "@/components/CouncilCalendar";

const previousConfig = client.getConfig();
client.setConfig({ baseUrl: "http://localhost" });
afterAll(() => client.setConfig(previousConfig));

const calendar: CalendarResponse = {
  year: 2026,
  month: 12,
  source_url: "https://ratsinfo.erlangen.de/si0040.asp?__cjahr=2026&__cmonat=12",
  events: [
    {
      id: "2115656",
      title: "Stadtrat",
      date: "2026-12-10",
      time: "16:30-17:20 Uhr",
      location: "Ratssaal, Rathaus",
      url: "https://ratsinfo.erlangen.de/si0057.asp?__ksinr=2115656",
    },
  ],
};

const clients: QueryClient[] = [];

afterEach(() => {
  for (const client of clients) {
    client.clear();
  }
  clients.length = 0;
});

const renderCalendar = (onStartReport: (url: string) => void) => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  clients.push(client);
  return render(
    <QueryClientProvider client={client}>
      <CouncilCalendar onStartReport={onStartReport} isStarting={false} />
    </QueryClientProvider>,
  );
};

describe("CouncilCalendar", () => {
  it("loads events and starts a report from the meeting link", async () => {
    const fetchSpy = spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify(calendar), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );
    const onStartReport = mock((_url: string) => undefined);
    renderCalendar(onStartReport);

    expect(await screen.findByText("16:30-17:20 Uhr")).toBeTruthy();
    expect(screen.getByText("Ratssaal, Rathaus")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Zusammenfassung starten" }));
    expect(onStartReport).toHaveBeenCalledWith(
      "https://ratsinfo.erlangen.de/si0057.asp?__ksinr=2115656",
    );
    expect(fetchSpy).toHaveBeenCalledTimes(1);
  });

  it("loads the next month", async () => {
    const fetchSpy = spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify(calendar), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );
    renderCalendar(() => undefined);
    await screen.findByText("16:30-17:20 Uhr");

    fireEvent.click(screen.getByRole("button", { name: "Nächster Monat" }));

    await waitFor(() => expect(fetchSpy).toHaveBeenCalledTimes(2));
    const input = fetchSpy.mock.calls[1]?.[0];
    const url = input instanceof Request ? input.url : String(input);
    const expected = new Date();
    expected.setMonth(expected.getMonth() + 1);
    expect(url).toContain(`year=${expected.getFullYear()}`);
    expect(url).toContain(`month=${expected.getMonth() + 1}`);
  });
});
