import type { ReactNode } from "react";

import type { KeyPoint, ReportResponse } from "@/api/generated";
import { ErlangenMap } from "@/components/ErlangenMap";

const numberFormat = new Intl.NumberFormat("de-DE");

const SourceLinks = ({ urls, inverse = false }: { urls?: string[]; inverse?: boolean }) => {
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
          className={`rounded-full border px-3 py-1 text-xs font-semibold transition ${
            inverse
              ? "border-alabaster/40 text-alabaster hover:bg-alabaster hover:text-ultramarin"
              : "border-ultramarin/25 text-ultramarin hover:bg-ultramarin hover:text-alabaster"
          }`}
        >
          Quelle {index + 1} ↗
        </a>
      ))}
    </div>
  );
};

const PointCard = ({ point, accent = false }: { point: KeyPoint; accent?: boolean }) => (
  <article
    className={`rounded-2xl border p-5 ${accent ? "border-ultramarin bg-ultramarin text-alabaster" : "border-ultramarin/20 bg-white"}`}
  >
    <h3
      className={`font-archivo text-lg font-extrabold ${accent ? "text-alabaster" : "text-ultramarin"}`}
    >
      {point.title}
    </h3>
    <p className={`mt-2 text-sm leading-6 ${accent ? "text-alabaster/90" : "text-darkblue"}`}>
      {point.text}
    </p>
    <SourceLinks urls={point.source_urls} inverse={accent} />
  </article>
);

const Section = ({ title, children }: { title: string; children: ReactNode }) => (
  <section className="mt-8">
    <h2 className="font-archivo text-2xl font-black tracking-tight text-ultramarin">{title}</h2>
    <div className="mt-4">{children}</div>
  </section>
);

const Empty = ({ children }: { children: ReactNode }) => (
  <p className="rounded-2xl border border-dashed border-ultramarin/30 bg-hellcreme p-5 text-sm text-graublau">
    {children}
  </p>
);

export const ReportDetail = ({ report }: { report: ReportResponse }) => {
  const result = report.result;
  if (!result) {
    return (
      <div className="rounded-3xl border border-ultramarin/15 bg-white p-6 shadow-sm">
        {report.status === "failed" ? (
          <p className="rounded-2xl border-l-8 border-zinnober bg-white p-5 font-semibold text-darkblue">
            {report.error ?? "Die Verarbeitung wurde nicht abgeschlossen."}
          </p>
        ) : (
          <div className="animate-pulse">
            <div className="h-7 w-2/3 rounded bg-nebelblau/50" />
            <div className="mt-4 h-4 w-full rounded bg-nebelblau/40" />
            <div className="mt-2 h-4 w-5/6 rounded bg-nebelblau/40" />
            <p className="mt-5 font-semibold text-ultramarin">
              Dokumente werden gelesen und eingeordnet …
            </p>
          </div>
        )}
      </div>
    );
  }

  const warnings = Array.from(
    new Set([...(result.warnings ?? []), ...(result.summary.warnings ?? [])]),
  );
  const usage = result.usage;

  return (
    <div>
      <article className="rounded-3xl bg-ultramarin p-6 text-alabaster shadow-lg sm:p-8">
        <p className="text-sm font-semibold uppercase tracking-[0.18em] text-himmelblau">
          Zusammenfassung
        </p>
        <h2 className="mt-3 font-archivo text-3xl font-black leading-tight tracking-tight sm:text-4xl">
          {result.summary.title}
        </h2>
        <p className="mt-4 max-w-3xl text-base leading-7 text-alabaster/90">
          {result.summary.overview}
        </p>
      </article>

      <div className="mt-5 grid gap-4 sm:grid-cols-2">
        <div className="rounded-2xl border border-ultramarin/15 bg-hellcreme p-5">
          <p className="text-sm font-semibold text-graublau">Input-Token</p>
          <p className="mt-1 font-archivo text-3xl font-black text-zinnober">
            {numberFormat.format(usage.input_tokens)}
            <span className="ml-2 text-base text-graublau">
              / {numberFormat.format(usage.input_budget ?? 300000)}
            </span>
          </p>
        </div>
        <div className="rounded-2xl border border-ultramarin/15 bg-hellcreme p-5">
          <p className="text-sm font-semibold text-graublau">Output-Token</p>
          <p className="mt-1 font-archivo text-3xl font-black text-zinnober">
            {numberFormat.format(usage.output_tokens)}
            <span className="ml-2 text-base text-graublau">
              / {numberFormat.format(usage.output_budget ?? 50000)}
            </span>
          </p>
        </div>
      </div>
      {usage.tokens_estimated ? (
        <p className="mt-2 text-xs text-graublau">
          Token-Werte geschätzt, weil die API keine Verbrauchsdaten zurückgegeben hat.
        </p>
      ) : null}

      <Section title="Finanzen">
        {result.summary.finance?.length ? (
          <div className="grid gap-4 lg:grid-cols-2">
            {result.summary.finance.map((point, index) => (
              <article
                key={`${point.title}-${index}`}
                className="rounded-2xl border border-ultramarin/20 bg-white p-5"
              >
                {point.amount ? (
                  <p className="font-archivo text-3xl font-black tracking-tight text-zinnober">
                    {point.amount}
                  </p>
                ) : null}
                <h3 className="mt-2 font-archivo text-lg font-extrabold text-ultramarin">
                  {point.title}
                </h3>
                <p className="mt-2 text-sm leading-6 text-darkblue">{point.text}</p>
                <SourceLinks urls={point.source_urls} />
              </article>
            ))}
          </div>
        ) : (
          <Empty>Keine finanzwirksamen Punkte in den verarbeiteten Dokumenten gefunden.</Empty>
        )}
      </Section>

      <Section title="Stadtplanung und große Projekte">
        {result.summary.planning?.length ? (
          <div className="grid gap-4 lg:grid-cols-2">
            {result.summary.planning.map((point, index) => (
              <article
                key={`${point.title}-${index}`}
                className="rounded-2xl border border-ultramarin/20 bg-white p-5"
              >
                <div className="flex items-start justify-between gap-3">
                  <h3 className="font-archivo text-lg font-extrabold text-ultramarin">
                    {point.title}
                  </h3>
                  <span className="shrink-0 rounded-full bg-sandgrau px-3 py-1 text-xs font-bold text-ultramarin">
                    {point.significance ?? "mittel"}
                  </span>
                </div>
                <p className="mt-2 text-sm leading-6 text-darkblue">{point.text}</p>
                <SourceLinks urls={point.source_urls} />
              </article>
            ))}
          </div>
        ) : (
          <Empty>
            Keine stadtplanerisch relevanten Punkte in den verarbeiteten Dokumenten gefunden.
          </Empty>
        )}
      </Section>

      <Section title="Karte: Straßen und Orte">
        <ErlangenMap locations={result.map_locations ?? []} sources={result.sources} />
      </Section>

      <Section title="Kernaussagen">
        {result.summary.key_points?.length ? (
          <div className="grid gap-4 lg:grid-cols-2">
            {result.summary.key_points.map((point, index) => (
              <PointCard key={`${point.title}-${index}`} point={point} />
            ))}
          </div>
        ) : (
          <Empty>Keine zusätzlichen Kernaussagen verfügbar.</Empty>
        )}
      </Section>

      <div className="grid gap-8 lg:grid-cols-2">
        <Section title="Beschlüsse">
          {result.summary.decisions?.length ? (
            <div className="space-y-4">
              {result.summary.decisions.map((point, index) => (
                <PointCard key={`${point.title}-${index}`} point={point} accent />
              ))}
            </div>
          ) : (
            <Empty>Keine Beschlüsse eindeutig belegt.</Empty>
          )}
        </Section>
        <Section title="Offene Punkte">
          {result.summary.open_points?.length ? (
            <div className="space-y-4">
              {result.summary.open_points.map((point, index) => (
                <PointCard key={`${point.title}-${index}`} point={point} />
              ))}
            </div>
          ) : (
            <Empty>Keine offenen Punkte eindeutig belegt.</Empty>
          )}
        </Section>
      </div>

      {warnings.length ? (
        <aside className="mt-8 rounded-r-2xl border-l-8 border-zinnober bg-white p-5">
          <h2 className="font-archivo text-lg font-extrabold text-ultramarin">
            Hinweise zur Verarbeitung
          </h2>
          <ul className="mt-3 list-disc space-y-2 pl-5 text-sm leading-6 text-darkblue">
            {warnings.map((warning, index) => (
              <li key={`${warning}-${index}`}>{warning}</li>
            ))}
          </ul>
        </aside>
      ) : null}

      <Section title="Quellen und Dokumentstatus">
        <div className="space-y-3">
          {result.sources.map((source) => (
            <a
              key={source.id}
              href={source.url}
              target="_blank"
              rel="noreferrer"
              className="block rounded-2xl border border-ultramarin/15 bg-hellcreme p-4 transition hover:border-ultramarin"
            >
              <div className="flex flex-wrap items-center gap-2 text-xs font-bold text-graublau">
                <span className="rounded-full bg-ultramarin px-2 py-1 text-alabaster">
                  {source.kind.toUpperCase()}
                </span>
                {source.truncated ? <span className="text-zinnober">gekürzt</span> : null}
                {source.error ? <span className="text-zinnober">Lesefehler</span> : null}
              </div>
              <p className="mt-2 font-semibold text-ultramarin">{source.title} ↗</p>
              {source.error ? <p className="mt-1 text-xs text-graublau">{source.error}</p> : null}
            </a>
          ))}
        </div>
      </Section>
    </div>
  );
};
