import { useEffect, useMemo, useState } from "react";

import type { KeyPoint, SourceMetadata } from "@/api/generated";
import { SourceCitations } from "@/components/SourceCitations";

const abbreviationPattern =
  /\b(?:z\.\s*B\.|z\.\s*Z\.|ca\.|bzw\.|Nr\.|Mio\.|Mrd\.|Dr\.|Prof\.|u\.\s*a\.|u\.\s*U\.|Abs\.|Art\.|S\.|St\.)\s*/gi;

export const splitOverviewSentences = (text: string): string[] => {
  const protectedText = text.replace(abbreviationPattern, (match) =>
    match.replace(/\./g, "\uE000"),
  );
  return protectedText
    .split(/(?<=[.!?])\s+(?=[A-ZÄÖÜ0-9„“])/)
    .map((sentence) => sentence.replace(/\uE000/g, ".").trim())
    .filter(Boolean);
};

export const SummaryOverview = ({
  title,
  overview,
  highlights = [],
  sources = [],
}: {
  title: string;
  overview: string;
  highlights?: KeyPoint[];
  sources?: SourceMetadata[];
}) => {
  const sentences = useMemo(() => splitOverviewSentences(overview), [overview]);
  const [expanded, setExpanded] = useState(false);
  const hasHighlights = highlights.length > 0;
  const highlightSignature = highlights.map((point) => `${point.title}\n${point.text}`).join("\n");

  useEffect(() => setExpanded(false), [highlightSignature, overview]);

  const visibleSentences = hasHighlights
    ? expanded
      ? sentences
      : []
    : expanded
      ? sentences
      : sentences.slice(0, 4);
  const showToggle = hasHighlights ? sentences.length > 0 : sentences.length > 4;

  return (
    <article className="rounded-3xl bg-ultramarin p-6 text-alabaster shadow-lg sm:p-8">
      <p className="text-sm font-semibold uppercase tracking-[0.18em] text-himmelblau">
        Das Wichtigste in Kürze
      </p>
      <h2 className="mt-3 font-archivo text-3xl font-black leading-tight tracking-tight sm:text-4xl">
        {title}
      </h2>
      {hasHighlights ? (
        <ul className="mt-6 space-y-3">
          {highlights.slice(0, 4).map((point, index) => (
            <li key={`${index}-${point.title}`} className="rounded-2xl bg-white/10 p-4">
              <div className="flex gap-3">
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-alabaster font-archivo text-sm font-black text-ultramarin">
                  {index + 1}
                </span>
                <div>
                  <h3 className="pt-0.5 font-archivo text-lg font-extrabold text-alabaster">
                    {point.title}
                  </h3>
                  <p className="mt-1 text-sm leading-6 text-alabaster/95">{point.text}</p>
                </div>
              </div>
              <SourceCitations
                citations={point.citations}
                urls={point.source_urls}
                sources={sources}
                inverse
              />
            </li>
          ))}
        </ul>
      ) : null}
      {visibleSentences.length ? (
        <ul
          className={
            hasHighlights ? "mt-5 space-y-3 border-t border-alabaster/20 pt-5" : "mt-6 space-y-3"
          }
        >
          {visibleSentences.map((sentence, index) => (
            <li key={`${index}-${sentence}`} className="flex gap-3 rounded-2xl bg-white/10 p-4">
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-alabaster font-archivo text-sm font-black text-ultramarin">
                {index + 1}
              </span>
              <p className="pt-0.5 text-sm leading-6 text-alabaster/95">{sentence}</p>
            </li>
          ))}
        </ul>
      ) : null}
      {!hasHighlights && !visibleSentences.length ? (
        <p className="mt-4 text-sm leading-6 text-alabaster/90">Keine Kurzübersicht verfügbar.</p>
      ) : null}
      {showToggle ? (
        <button
          type="button"
          aria-expanded={expanded}
          onClick={() => setExpanded((current) => !current)}
          className="mt-4 rounded-xl border border-alabaster/40 px-4 py-2 text-sm font-bold text-alabaster hover:bg-alabaster hover:text-ultramarin"
        >
          {expanded
            ? "Weniger anzeigen"
            : hasHighlights
              ? "Hintergrund und Details einblenden"
              : `Alle ${sentences.length} Sätze anzeigen`}
        </button>
      ) : null}
    </article>
  );
};
