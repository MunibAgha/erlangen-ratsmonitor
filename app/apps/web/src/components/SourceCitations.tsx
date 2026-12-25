import type { SourceCitation, SourceMetadata } from "@/api/generated";

const safeHref = (citation: SourceCitation) => {
  if (!citation.url.startsWith("https://ratsinfo.erlangen.de/")) {
    return null;
  }
  return citation.page ? `${citation.url}#page=${citation.page}` : citation.url;
};

export const SourceCitations = ({
  citations,
  urls,
  sources,
  inverse = false,
}: {
  citations?: SourceCitation[];
  urls?: string[];
  sources: SourceMetadata[];
  inverse?: boolean;
}) => {
  if (citations?.length) {
    return (
      <div className="mt-3 space-y-2">
        {citations.map((citation, index) => {
          const source = sources.find((item) => item.url === citation.url);
          const href = safeHref(citation);
          return (
            <details
              key={`${citation.url}-${citation.page}-${index}`}
              className={`rounded-xl border px-3 py-2 text-xs ${
                inverse
                  ? "border-alabaster/30 bg-white/10 text-alabaster"
                  : "border-ultramarin/15 bg-hellcreme text-darkblue"
              }`}
            >
              <summary className="cursor-pointer font-bold">
                Belegstelle {index + 1}: {source?.title ?? "Originalquelle"}
                {citation.page ? ` · PDF-S. ${citation.page}` : ""}
              </summary>
              <blockquote className="mt-2 border-l-2 border-current pl-3 text-sm leading-6">
                „{citation.quote}“
              </blockquote>
              {href ? (
                <a
                  href={href}
                  target="_blank"
                  rel="noreferrer"
                  className="mt-2 inline-block font-bold underline underline-offset-4"
                >
                  Originalstelle öffnen ↗
                </a>
              ) : null}
            </details>
          );
        })}
      </div>
    );
  }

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
          className={`rounded-full border px-3 py-1 text-xs font-semibold ${
            inverse
              ? "border-alabaster/40 text-alabaster hover:bg-alabaster hover:text-ultramarin"
              : "border-ultramarin/25 text-ultramarin hover:bg-ultramarin hover:text-alabaster"
          }`}
        >
          Originalquelle {index + 1} ↗
        </a>
      ))}
    </div>
  );
};
