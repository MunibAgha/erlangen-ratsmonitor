# Erlangen Ratsmonitor

Eine Mistral-App, die öffentliche Unterlagen des [Ratsinformationssystems der Stadt Erlangen](https://ratsinfo.erlangen.de/info.asp) zusammenfasst. Sie legt besondere Schwerpunkte auf:

- Finanzbeträge, Deckung, Einsparungen sowie einmalige und Folgekosten
- Stadtplanung, größere Projekte, Verkehrs- und Klimafolgen
- Beschlüsse, offene Punkte und direkt verlinkte Originalquellen

Die Oberfläche verwendet Ultramarin, Zinnober und Alabaster sowie Archivo und Source Sans 3 aus dem hochgeladenen Corporate-Design-Manual.

## Aktueller Umfang

- Manueller Import über einen Ratsinfo-Link zur Startseite, Sitzung, Vorlage oder PDF-Datei
- Ausschließlich öffentlicher HTTPS-Zugriff auf `ratsinfo.erlangen.de`
- Kanonisierung von SessionNet-Linkvarianten und Entfernung exakter Dokumentduplikate
- HTML- und Text-PDF-Verarbeitung mit `pypdf`; OCR ist deaktiviert und bildbasierte PDFs werden gekennzeichnet
- Strukturierte Zusammenfassung mit Mistral 5 Flash und validierten Quellen-URLs
- Harte Limits von 300.000 Input- und 50.000 Output-Token pro Lauf; Kürzungen und ausgelassene Dokumente werden angezeigt
- Postgres-Speicherung von Status, Ergebnis, Quellenmetadaten und Token-Verbrauch
- Manuelle Workflows mit `on_behalf_of=True`: Modellaufrufe laufen über die angemeldete Mistral-Identität und deren Abo-Kontingent

Es gibt bewusst **keinen täglichen Zeitplan**. Scheduled Workflows können kein OBO verwenden und würden stattdessen über die Deployment-Identität abgerechnet. Berichte enthalten nur öffentliche Ratsinformationen und sind für den Workspace sichtbar.

## Projektstruktur

Das Mistral-App-Projekt liegt in [`app/`](app/):

- `app/apps/web`: TanStack-Start-Frontend
- `app/apps/api`: FastAPI und Berichtsverwaltung
- `app/apps/worker`: Ratsinfo-Import und OBO-Workflow
- `app/packages/py/db`: SQLModel und Alembic-Migration

## Lokal starten

Voraussetzungen: die aktuelle Mistral-CLI, Bun, uv und eine Anmeldung bei Mistral. Für Postgres wird ein laufender Docker-Daemon benötigt.

```bash
cd app
bun run install-all
mistral dev
```

Die CLI ist in dieser Session bereits auf die Organisation `Munib Agha` und den Workspace `Default Workspace` eingestellt. `.env` wird nicht committed.

## Checks

```bash
cd app
bun run check
bunx nx run worker:typecheck
bunx nx run worker:semgrep
bash tools/uv.sh run --no-sync ty check --project apps/api apps/api/src
bash tools/uv.sh run --no-sync pytest -q apps/api/tests --ignore=apps/api/tests/test_metrics.py
bash tools/uv.sh run --no-sync pytest -q packages/py/db/tests/test_ratsmonitor_model.py packages/py/db/tests/test_migration_set.py
cd apps/web && bun test --preload ./src/test/setup.js
```

Die drei Tests in `apps/api/tests/test_metrics.py` benötigen Fixtures aus einem nicht installierten Testing-Capability und sind deshalb im obigen API-Kommandos bewusst ausgenommen.

## Abrechnung und Deployment

Für die aktuelle Code/PR-Phase ist kein Deployment vorgesehen. Verwaltete Apps benötigen bei Mistral später Pay-as-you-go oder Enterprise; das vorhandene Pro-Abo allein schaltet das App-Kontingent nicht frei.

Das gewünschte Limit von **20 USD pro Monat** kann in diesem Setup nicht über die verfügbaren Mistral-Werkzeuge geschrieben werden. Es wird im [Mistral Admin Panel unter Limits](https://admin.mistral.ai/organization/spending-limits) für den Workspace eingestellt. Pay-as-you-go bleibt bis zu einer ausdrücklichen späteren Deployment-Entscheidung deaktiviert.
