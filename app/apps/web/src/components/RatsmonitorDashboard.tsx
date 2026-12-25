import { useEffect, useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import {
  createRatsmonitorReport,
  getRatsmonitorReport,
  listRatsmonitorReports,
} from "@/api/generated";
import type { ReportResponse } from "@/api/generated";
import { unwrap } from "@/api/unwrap";
import { CouncilCalendar } from "@/components/CouncilCalendar";
import { ReportDetail } from "@/components/ReportDetail";

const dateFormat = new Intl.DateTimeFormat("de-DE", { dateStyle: "medium", timeStyle: "short" });

const statusLabel = (status: string) => {
  const labels: Record<string, string> = {
    queued: "Wartet",
    running: "Analysiert",
    completed: "Fertig",
    failed: "Fehlgeschlagen",
  };
  return labels[status] ?? status;
};

const statusClass = (status: string) => {
  if (status === "completed") {
    return "bg-ultramarin text-alabaster";
  }
  if (status === "failed") {
    return "bg-zinnober text-white";
  }
  return "bg-himmelblau/30 text-ultramarin";
};

const formatDate = (value: string) => {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : dateFormat.format(date);
};

const ReportListItem = ({
  report,
  active,
  onSelect,
}: {
  report: ReportResponse;
  active: boolean;
  onSelect: () => void;
}) => (
  <button
    type="button"
    onClick={onSelect}
    className={`w-full rounded-2xl border p-4 text-left transition ${
      active
        ? "border-ultramarin bg-hellcreme"
        : "border-ultramarin/15 bg-white hover:border-ultramarin/50"
    }`}
  >
    <div className="flex items-center justify-between gap-3">
      <span className={`rounded-full px-3 py-1 text-xs font-bold ${statusClass(report.status)}`}>
        {statusLabel(report.status)}
      </span>
      <span className="text-xs text-graublau">{formatDate(report.created_at)}</span>
    </div>
    <p className="mt-3 line-clamp-2 font-archivo text-base font-extrabold leading-5 text-ultramarin">
      {report.title ?? "Neuer Ratsmonitor-Bericht"}
    </p>
    <p className="mt-2 truncate text-xs text-graublau">{report.source_url}</p>
  </button>
);

export const RatsmonitorDashboard = () => {
  const queryClient = useQueryClient();
  const [url, setUrl] = useState("https://ratsinfo.erlangen.de/info.asp");
  const [activeId, setActiveId] = useState<string | null>(null);
  const [localError, setLocalError] = useState<string | null>(null);

  const reportsQuery = useQuery({
    queryKey: ["ratsmonitor-reports"],
    queryFn: () => unwrap(listRatsmonitorReports({ throwOnError: true })),
  });

  const activeQuery = useQuery({
    queryKey: ["ratsmonitor-report", activeId],
    queryFn: () => {
      if (!activeId) {
        throw new Error("Kein Bericht ausgewählt.");
      }
      return unwrap(getRatsmonitorReport({ path: { report_id: activeId }, throwOnError: true }));
    },
    enabled: activeId !== null,
    refetchInterval: (query) => {
      const status = query.state.data?.status;
      return status === "queued" || status === "running" ? 2_000 : false;
    },
  });

  const createMutation = useMutation({
    mutationFn: (sourceUrl: string) =>
      unwrap(createRatsmonitorReport({ body: { url: sourceUrl }, throwOnError: true })),
    onSuccess: (report) => {
      setActiveId(report.id);
      void queryClient.invalidateQueries({ queryKey: ["ratsmonitor-reports"] });
    },
  });

  const activeStatus = activeQuery.data?.status;
  useEffect(() => {
    if (activeStatus === "completed" || activeStatus === "failed") {
      void queryClient.invalidateQueries({ queryKey: ["ratsmonitor-reports"] });
    }
  }, [activeStatus, queryClient]);

  const startReport = (sourceUrl: string) => {
    setLocalError(null);
    if (!sourceUrl.startsWith("https://ratsinfo.erlangen.de/")) {
      setLocalError("Bitte einen HTTPS-Link von ratsinfo.erlangen.de verwenden.");
      return;
    }
    setUrl(sourceUrl);
    createMutation.mutate(sourceUrl);
  };

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    startReport(url);
  };

  const error =
    localError ??
    (createMutation.error instanceof Error ? createMutation.error.message : null) ??
    (activeQuery.error instanceof Error ? activeQuery.error.message : null) ??
    (reportsQuery.error instanceof Error ? reportsQuery.error.message : null);

  return (
    <main className="min-h-full bg-alabaster pb-16 text-darkblue">
      <header className="border-b border-ultramarin/10 bg-hellcreme">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-5 py-5 sm:px-8">
          <div>
            <p className="font-archivo text-xl font-black tracking-tight text-ultramarin">
              Erlangen Ratsmonitor
            </p>
            <p className="mt-1 text-sm font-semibold text-graublau">
              Ausschüsse und Stadtrat verständlich eingeordnet
            </p>
          </div>
          <span className="rounded-full border border-ultramarin/20 px-4 py-2 text-xs font-bold text-ultramarin">
            Öffentliche Quellen · manuell über dein Abo
          </span>
        </div>
      </header>

      <div className="mx-auto max-w-7xl px-5 pt-8 sm:px-8">
        <section className="rounded-3xl bg-ultramarin p-6 text-alabaster shadow-lg sm:p-10">
          <p className="text-sm font-bold uppercase tracking-[0.2em] text-himmelblau">
            Ratswissen statt Aktenbergen
          </p>
          <h1 className="mt-4 max-w-4xl font-archivo text-4xl font-black leading-[1.05] tracking-tight sm:text-6xl">
            Was bewegt Erlangen?
          </h1>
          <p className="mt-5 max-w-3xl text-lg font-semibold leading-8 text-alabaster/90">
            Zusammenfassungen mit besonderem Blick auf Finanzen, Stadtplanung und die Begriffe, die
            wirklich entschieden werden.
          </p>
        </section>

        <div className="mt-6 grid gap-4 sm:grid-cols-3">
          <div className="rounded-2xl border border-ultramarin/15 bg-hellcreme p-5">
            <p className="font-archivo text-3xl font-black text-zinnober">300k</p>
            <p className="mt-1 text-sm font-semibold text-graublau">Input-Token-Limit pro Lauf</p>
          </div>
          <div className="rounded-2xl border border-ultramarin/15 bg-hellcreme p-5">
            <p className="font-archivo text-3xl font-black text-zinnober">50k</p>
            <p className="mt-1 text-sm font-semibold text-graublau">Output-Token-Limit pro Lauf</p>
          </div>
          <div className="rounded-2xl border border-ultramarin/15 bg-hellcreme p-5">
            <p className="font-archivo text-3xl font-black text-ultramarin">OBO</p>
            <p className="mt-1 text-sm font-semibold text-graublau">
              Abrechnung über die anmeldende Person
            </p>
          </div>
        </div>

        <div className="mt-8">
          <CouncilCalendar onStartReport={startReport} isStarting={createMutation.isPending} />
        </div>

        <div className="mt-8 grid items-start gap-8 lg:grid-cols-[360px_minmax(0,1fr)]">
          <aside className="space-y-6 lg:sticky lg:top-6">
            <form
              onSubmit={submit}
              className="rounded-3xl border-2 border-ultramarin bg-hellcreme p-5"
            >
              <h2 className="font-archivo text-xl font-black text-ultramarin">
                Unterlagen zusammenfassen
              </h2>
              <p className="mt-2 text-sm leading-6 text-graublau">
                Link zur Startseite, Sitzung oder Vorlage einfügen. Es werden nur öffentliche
                Dokumente gelesen.
              </p>
              <label
                htmlFor="ratsinfo-url"
                className="mt-5 block text-sm font-bold text-ultramarin"
              >
                Ratsinfo-Link
              </label>
              <input
                id="ratsinfo-url"
                type="url"
                value={url}
                onChange={(event) => setUrl(event.target.value)}
                className="mt-2 w-full rounded-xl border border-ultramarin/30 bg-white px-4 py-3 text-sm text-darkblue outline-none transition placeholder:text-graublau focus:border-ultramarin focus:ring-2 focus:ring-himmelblau/40"
                placeholder="https://ratsinfo.erlangen.de/…"
                required
              />
              <button
                type="submit"
                disabled={createMutation.isPending}
                className="mt-4 w-full rounded-xl bg-zinnober px-5 py-3 font-archivo text-base font-extrabold text-white transition hover:opacity-90 disabled:cursor-wait disabled:opacity-60"
              >
                {createMutation.isPending ? "Wird gestartet …" : "Zusammenfassung starten"}
              </button>
              <p className="mt-3 text-xs leading-5 text-graublau">
                Große Sitzungen werden priorisiert und sichtbar gekürzt, damit das Token-Limit
                eingehalten wird.
              </p>
            </form>

            <section className="rounded-3xl border border-ultramarin/15 bg-hellcreme p-5">
              <div className="flex items-center justify-between gap-3">
                <h2 className="font-archivo text-xl font-black text-ultramarin">Berichte</h2>
                <button
                  type="button"
                  onClick={() => void reportsQuery.refetch()}
                  className="text-xs font-bold text-ultramarin underline underline-offset-4"
                >
                  Aktualisieren
                </button>
              </div>
              <div className="mt-4 space-y-3">
                {reportsQuery.isPending ? (
                  <div className="animate-pulse space-y-3">
                    <div className="h-24 rounded-2xl bg-nebelblau/40" />
                    <div className="h-24 rounded-2xl bg-nebelblau/40" />
                  </div>
                ) : null}
                {reportsQuery.data?.length
                  ? reportsQuery.data.map((report) => (
                      <ReportListItem
                        key={report.id}
                        report={report}
                        active={report.id === activeId}
                        onSelect={() => setActiveId(report.id)}
                      />
                    ))
                  : null}
                {reportsQuery.data?.length === 0 ? (
                  <p className="rounded-2xl border border-dashed border-ultramarin/30 p-4 text-sm text-graublau">
                    Noch keine Berichte. Starte links die erste Zusammenfassung.
                  </p>
                ) : null}
              </div>
            </section>
          </aside>

          <section className="min-w-0">
            {error ? (
              <p
                role="alert"
                className="mb-5 rounded-r-2xl border-l-8 border-zinnober bg-white p-5 font-semibold text-darkblue"
              >
                {error}
              </p>
            ) : null}
            {activeQuery.data ? <ReportDetail report={activeQuery.data} /> : null}
            {activeId && activeQuery.isPending ? (
              <div className="animate-pulse rounded-3xl bg-ultramarin p-8">
                <div className="h-8 w-2/3 rounded bg-alabaster/30" />
                <div className="mt-5 h-4 w-full rounded bg-alabaster/20" />
                <div className="mt-2 h-4 w-5/6 rounded bg-alabaster/20" />
              </div>
            ) : null}
            {!activeId ? (
              <div className="rounded-3xl border-2 border-dashed border-ultramarin/25 bg-hellcreme p-8 text-center sm:p-12">
                <p className="font-archivo text-3xl font-black text-ultramarin">
                  Ein Link. Eine klare Einordnung.
                </p>
                <p className="mx-auto mt-4 max-w-xl text-base leading-7 text-graublau">
                  Wähle links einen Bericht oder starte eine neue Zusammenfassung. Finanzbeträge,
                  Planungsbedeutung, Beschlüsse und Quellen erscheinen hier.
                </p>
              </div>
            ) : null}
          </section>
        </div>
      </div>

      <footer className="mx-auto mt-12 max-w-7xl border-t border-ultramarin/15 px-5 pt-6 text-xs leading-5 text-graublau sm:px-8">
        Quelle: Ratsinformationssystem der Stadt Erlangen. KI-Zusammenfassungen sind eine
        Orientierungshilfe und ersetzen nicht die Originaldokumente oder amtlichen Beschlüsse.
      </footer>
    </main>
  );
};
