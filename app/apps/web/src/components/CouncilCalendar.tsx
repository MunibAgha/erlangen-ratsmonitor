import { useState } from "react";
import { useQuery } from "@tanstack/react-query";

import { getRatsmonitorCalendar } from "@/api/generated";
import { unwrap } from "@/api/unwrap";

const monthFormat = new Intl.DateTimeFormat("de-DE", {
  month: "long",
  year: "numeric",
});
const shortMonthFormat = new Intl.DateTimeFormat("de-DE", { month: "short" });

export const CouncilCalendar = ({
  onStartReport,
  isStarting,
}: {
  onStartReport: (url: string) => void;
  isStarting: boolean;
}) => {
  const now = new Date();
  const [year, setYear] = useState(now.getFullYear());
  const [month, setMonth] = useState(now.getMonth() + 1);
  const calendarQuery = useQuery({
    queryKey: ["ratsmonitor-calendar", year, month],
    queryFn: () => unwrap(getRatsmonitorCalendar({ query: { year, month }, throwOnError: true })),
    staleTime: 15 * 60 * 1000,
  });

  const changeMonth = (offset: number) => {
    const changed = new Date(year, month - 1 + offset, 1);
    setYear(changed.getFullYear());
    setMonth(changed.getMonth() + 1);
  };

  const events = calendarQuery.data?.events ?? [];

  return (
    <section className="rounded-3xl border border-ultramarin/15 bg-hellcreme p-5 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.18em] text-zinnober">
            Direkt aus Ratsinfo
          </p>
          <h2 className="mt-2 font-archivo text-2xl font-black text-ultramarin">
            Stadtratskalender
          </h2>
          <p className="mt-1 text-sm text-graublau">
            Öffentliche Termine mit Originallink und direkter Zusammenfassung.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            aria-label="Vorheriger Monat"
            onClick={() => changeMonth(-1)}
            className="rounded-lg border border-ultramarin/25 bg-white px-3 py-2 font-bold text-ultramarin"
          >
            ←
          </button>
          <span className="min-w-40 text-center font-archivo font-extrabold text-ultramarin">
            {monthFormat.format(new Date(year, month - 1, 1))}
          </span>
          <button
            type="button"
            aria-label="Nächster Monat"
            onClick={() => changeMonth(1)}
            className="rounded-lg border border-ultramarin/25 bg-white px-3 py-2 font-bold text-ultramarin"
          >
            →
          </button>
        </div>
      </div>

      {calendarQuery.isPending ? (
        <div className="mt-5 grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          <div className="h-36 animate-pulse rounded-2xl bg-nebelblau/30" />
          <div className="h-36 animate-pulse rounded-2xl bg-nebelblau/30" />
        </div>
      ) : null}
      {calendarQuery.error instanceof Error ? (
        <div className="mt-5 rounded-r-2xl border-l-8 border-zinnober bg-white p-4" role="alert">
          <p className="text-sm font-semibold text-darkblue">{calendarQuery.error.message}</p>
          <button
            type="button"
            onClick={() => void calendarQuery.refetch()}
            className="mt-2 text-xs font-bold text-ultramarin underline"
          >
            Erneut versuchen
          </button>
        </div>
      ) : null}
      {!calendarQuery.isPending && !calendarQuery.error && !events.length ? (
        <p className="mt-5 rounded-2xl border border-dashed border-ultramarin/30 p-5 text-sm text-graublau">
          In diesem Monat ist kein Stadtratstermin eingetragen.
        </p>
      ) : null}
      {events.length ? (
        <div className="mt-5 grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {events.map((event) => {
            const eventDate = new Date(`${event.date}T12:00:00`);
            return (
              <article
                key={event.id}
                className="flex flex-col rounded-2xl border border-ultramarin/15 bg-white p-4"
              >
                <div className="flex items-start gap-3">
                  <div className="rounded-xl bg-ultramarin px-3 py-2 text-center text-alabaster">
                    <span className="block font-archivo text-2xl font-black leading-none">
                      {eventDate.getDate()}
                    </span>
                    <span className="mt-1 block text-xs font-bold">
                      {shortMonthFormat.format(eventDate)}
                    </span>
                  </div>
                  <div>
                    <h3 className="font-archivo text-lg font-extrabold text-ultramarin">
                      {event.title}
                    </h3>
                    <p className="mt-1 text-sm font-semibold text-darkblue">
                      {event.time ?? "Uhrzeit siehe Original"}
                    </p>
                    <p className="text-xs text-graublau">
                      {event.location ?? "Ort siehe Original"}
                    </p>
                  </div>
                </div>
                <div className="mt-4 flex flex-wrap gap-2 pt-2">
                  <a
                    href={event.url}
                    target="_blank"
                    rel="noreferrer"
                    className="rounded-lg border border-ultramarin/25 px-3 py-2 text-xs font-bold text-ultramarin"
                  >
                    Details ↗
                  </a>
                  <button
                    type="button"
                    disabled={isStarting}
                    onClick={() => onStartReport(event.url)}
                    className="rounded-lg bg-zinnober px-3 py-2 text-xs font-bold text-white disabled:opacity-60"
                  >
                    Zusammenfassung starten
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      ) : null}
      {calendarQuery.data ? (
        <a
          href={calendarQuery.data.source_url}
          target="_blank"
          rel="noreferrer"
          className="mt-4 inline-block text-xs font-semibold text-ultramarin underline underline-offset-4"
        >
          Gesamten Kalender in Ratsinfo öffnen ↗
        </a>
      ) : null}
    </section>
  );
};
