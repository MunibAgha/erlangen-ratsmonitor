from datetime import timedelta

import mistralai.workflows as workflows

with workflows.workflow.unsafe.imports_passed_through():
    from worker.ratsmonitor.activities import (
        geocode_map_locations,
        import_documents,
        summarize_documents,
    )
    from worker.ratsmonitor.models import (
        INPUT_TOKEN_BUDGET,
        OUTPUT_TOKEN_BUDGET,
        WORKFLOW_NAME,
        GeocodeInput,
        ReportRequest,
        ReportResult,
        SummarizeInput,
        TokenUsage,
    )
    from worker.ratsmonitor.source import source_metadata


@workflows.workflow.define(
    name=WORKFLOW_NAME,
    on_behalf_of=True,
    execution_timeout=timedelta(minutes=30),
)
class RatsmonitorWorkflow:
    @workflows.workflow.entrypoint
    async def run(self, request: ReportRequest) -> ReportResult:
        imported = await import_documents(request)
        summarized = await summarize_documents(
            SummarizeInput(
                title=imported.title,
                documents=imported.documents,
                warnings=imported.warnings,
            )
        )
        geocoded = await geocode_map_locations(
            GeocodeInput(locations=summarized.summary.map_locations)
        )
        return ReportResult(
            request_url=request.url,
            title=imported.title,
            summary=summarized.summary,
            sources=[source_metadata(document) for document in imported.documents],
            map_locations=geocoded.locations,
            usage=TokenUsage(
                input_tokens=summarized.input_tokens,
                output_tokens=summarized.output_tokens,
                input_budget=INPUT_TOKEN_BUDGET,
                output_budget=OUTPUT_TOKEN_BUDGET,
                tokens_estimated=summarized.tokens_estimated,
                cache_hits=summarized.cache_hits,
                cached_input_tokens=summarized.cached_input_tokens,
                cached_output_tokens=summarized.cached_output_tokens,
            ),
            warnings=[*summarized.warnings, *geocoded.warnings],
            omitted_documents=imported.omitted_documents,
        )
