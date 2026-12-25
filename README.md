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
- Strukturierte Zusammenfassung mit Mistral 5 Flash, vier modellseitig erzeugten Highlights und validierten Quellen-URLs; ältere Berichte nutzen weiterhin die Satz-Fallback-Ansicht
- Aufklappbare Belegstellen mit wörtlichen Zitaten und geprüften PDF-Seitenlinks
- Versionierter Dokument-Cache für erfolgreiche Zusammenfassungsblöcke; Cache-Treffer verbrauchen keine neuen Modell-Tokens und werden separat ausgewiesen
- Interaktive Erlangen-Karte mit lazy geladener lokaler Vektorgrafik, Status-/Quellen-/Textfiltern, Ortsliste, Popups und gruppierten Themen-Markern; Markierungen sind Dokumentthemen, nicht automatisch bestätigte Baustellen oder Sperrungen
- Stadtratskalender direkt aus Ratsinfo mit Monatsnavigation, Originalterminen und direktem Start einer Zusammenfassung
- Stapelverarbeitung langer Sitzungen in Blöcken von höchstens 8.000 Zeichen; Restplätze werden durch das Aufteilen von Dokumenten mit erhaltenen Text- und PDF-Seiten-Offsets aufgefüllt, damit alle ausgewählten Dokumente verarbeitet werden können
- Harte Gesamtlimits von 300.000 Input- und 50.000 Output-Token pro Lauf über alle Stapel; Kürzungen und ausgelassene Dokumente werden angezeigt
- Postgres-Speicherung von Status, Ergebnis, Quellenmetadaten, Token-Verbrauch, Geocoding-Cache und Dokument-Cache
- Manuelle Workflows mit `on_behalf_of=True`: Modellaufrufe laufen über die angemeldete Mistral-Identität und deren Abo-Kontingent

Der Dokument-Cache verwendet einen internen SHA256-Schlüssel aus Modell, Promptversion und Dokumentinhalt; die jeweilige Request-Obergrenze ist nicht Teil des Schlüssels. Erfolgreiche Blöcke werden 30 Tage in Postgres gehalten; bei einem Treffer werden die ursprünglich vermiedenen Input- und Output-Tokens getrennt vom tatsächlichen Neuverbrauch angezeigt. Es wird kein API-`prompt_cache_key` gesetzt. Die Modellausgabe ist pro Block schema-seitig auf zwei Highlights, je einen Eintrag in den übrigen Kategorien, kurze Texte und ein Zitat mit höchstens 200 Zeichen begrenzt, bevor sie in die vollständige Berichtsstruktur übernommen wird. Die Output-Obergrenze beträgt höchstens 8.000 Tokens pro Block und zusätzlich nie mehr als das verbleibende Gesamtbudget; ungenutzte Tokens stehen späteren Blöcken zur Verfügung. Modellantworten werden nach 120 Sekunden mit einer klaren Fehlermeldung abgebrochen; auch Netzwerkfehler werden als WorkflowError gemeldet, ohne automatische Wiederholungen mit unbekanntem Tokenverbrauch. Blocknummer, Limit und tatsächlicher Tokenverbrauch werden protokolliert.

Für die Geocodierung werden ausschließlich öffentliche Straßen- und Ortsnamen aus den Ratsunterlagen an [Photon](https://photon.komoot.io/) gesendet. Pro Bericht sind höchstens acht neue Geocoding-Anfragen mit mindestens 1,1 Sekunden Abstand vorgesehen; positive und negative Treffer werden 30 Tage in Postgres zwischengespeichert. Mehrdeutige Treffer und Orte außerhalb des geprüften Erlanger Bereichs bleiben ohne Marker. Personenbezogene Daten aus Dokumenten werden nicht an Photon gesendet.

Der Kartengrund ist lokal unter `app/apps/web/src/components/erlangenPlan.json` gebündelt; beim Verschieben oder Zoomen werden keine OSM-Kacheln nachgeladen. Die Vektordaten stammen aus der bereitgestellten Datei `Ratskalender offline.html`, deren Karte auf [OpenStreetMap-Mitwirkende](https://www.openstreetmap.org/copyright) und [Overture Maps](https://overturemaps.org/) verweist. Diese Quellenangabe zeigt die App auch in der Karte an. Es gelten die Bedingungen der Datenanbieter, insbesondere die [Open Database License](https://opendatacommons.org/licenses/odbl/1-0/) und die [ODC-Attribution-Lizenz](https://opendatacommons.org/licenses/by/1-0/).

Es gibt bewusst **keinen täglichen Zeitplan**. Scheduled Workflows können kein OBO verwenden und würden stattdessen über die Deployment-Identität abgerechnet. Berichte enthalten nur öffentliche Ratsinformationen und sind für den Workspace sichtbar.

## Projektstruktur

Das Mistral-App-Projekt liegt in [`app/`](app/):

- `app/apps/web`: TanStack-Start-Frontend
- `app/apps/api`: FastAPI und Berichtsverwaltung
- `app/apps/worker`: Ratsinfo-Import und OBO-Workflow
- `app/packages/py/db`: SQLModel und Alembic-Migration

## Lokal starten

Voraussetzungen: GitHub CLI (`gh`), aktuelle Mistral-CLI, Bun, uv und Docker Desktop. Starte Docker vor `mistral dev`.

Klone das Repository und checke den zu prüfenden Stand aus. Für den aktuellen Pull Request:

```bash
gh repo clone MunibAgha/erlangen-ratsmonitor
cd erlangen-ratsmonitor
gh pr checkout 1
cd app
bun run install-all
```

Nach einem Update mit einer neuen Datenbankmigration Docker Desktop und anschließend `mistral dev` neu starten. Beim Start werden die Migrationen `ratsmonitor_0002` für den Geocoding-Cache und `ratsmonitor_0003` für den Dokument-Cache angewendet; die bisherige `.env` kann unverändert bleiben.

Nach einem Merge kann statt `gh pr checkout 1` der `main`-Branch verwendet werden.

### `.env` nach einem frischen Klon anlegen

`.env` ist in `.gitignore` eingetragen und fehlt deshalb nach einem frischen Klon. Der Worker benötigt die Datei für seine Registrierung und die Modellaufrufe. Erstelle unter [Studio → API Keys](https://console.mistral.ai/home?profile_dialog=api-keys) einen **persönlichen Studio-Key** für den Workspace `Default Workspace`, keinen Service-Account-Key. Der Key ist geheim und darf nicht committed oder weitergegeben werden.

Lege im Verzeichnis `app` die Datei `.env` an, beispielsweise mit `nano .env`:

```dotenv
APP_NAME=erlangen-ratsmonitor
DEPLOYMENT_NAME=erlangen-ratsmonitor-worker
MISTRAL_API_KEY=DEIN_PERSOENLICHER_API_KEY
MISTRAL_BASE_URL=https://api.mistral.ai
MISTRAL_SECRETS_ENABLED=false
```

Bei mehreren lokalen Installationen sollte jede eine eigene `DEPLOYMENT_NAME` verwenden. Starte danach die Anwendung:

```bash
mistral login
mistral dev
```

Die CLI zeigt die lokale URL an. Für OBO ist ein hardened Deployment erforderlich; bei einer neuen lokalen Deployment-Bezeichnung wird es durch die erste Registrierung eines berechtigten persönlichen Keys automatisch angelegt.

Bei einem `404` für `/v1/workflows/ratsmonitor_summarize/execute` zuerst prüfen, ob `.env` vorhanden ist und der Worker `ratsmonitor_summarize` ohne Authentifizierungsfehler registriert. Die allgemeine Fehlermeldung im Browser allein enthält die Ursache nicht.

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
