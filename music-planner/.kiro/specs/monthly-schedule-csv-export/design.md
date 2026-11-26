# Design Document: Monthly Schedule CSV Export

## Overview

This feature adds a CSV export of the currently displayed month to the Monthly Services View (`/monthly`). An **Export_Button** in the toolbar builds a CSV file directly from the services already loaded in the browser (`displayServices`) and triggers a browser download — no new API endpoint is needed.

The CSV logic is implemented as pure functions (`buildExportRows`, `encodeCsv`, `parseCsv`) so they can be unit- and property-tested independently of the DOM. The component layer is a thin wrapper: it computes a button-disabled flag, calls the pure functions, and triggers the download + snackbar feedback.

Three points were confirmed with the user before writing this design:
- **Slot Type** is `slotTemplate.category` (`orchestra` / `choir` / `congregation`); **Slot Number** is the on-screen label already produced by `getSlotLabel` (e.g. `"Opening Hymn"`, `"3"`).
- Slots with no assigned song (`songId === null`) are omitted entirely — there is no placeholder row.
- **Translation** is the translated hymn's number only (`song.translationOf.number`), not its name.

---

## Architecture

```mermaid
graph TD
    MSV[MonthlyServicesViewComponent] -->|displayServices, selectedMonth| Exporter[CsvExportService]
    MSV --> Button[Export_Button in toolbar]
    Button -->|click| MSV
    Exporter --> BuildRows[buildExportRows: ServiceViewModel[] -> ExportRow[]]
    Exporter --> Encode[encodeCsv: ExportRow[] -> string]
    Exporter --> FileName[buildExportFileName: Moment -> string]
    Exporter --> Download[triggerDownload: Blob + filename -> browser download]
    BuildRows --> SlotLabels[getSlotLabel, from slot-labels.ts]
    Encode -.round trip.-> Parse[parseCsv: string -> string fields rows]
    MSV --> SnackBar[MatSnackBar feedback]
```

### File Structure

```
src/app/monthly-services-view/
  monthly-services-view.component.ts      # CHANGED: exportDisabled getter, onExportClicked()
  monthly-services-view.component.html    # CHANGED: Export_Button next to Add Service
  services/
    csv-export.service.ts                 # NEW: buildExportRows, buildExportFileName, triggerDownload
    csv-export.service.spec.ts            # NEW: unit + property tests
    csv.util.ts                            # NEW: encodeCsv, parseCsv (pure, framework-free)
    csv.util.spec.ts                       # NEW: unit + property tests (round trip)
  models/
    export-row.model.ts                   # NEW: ExportRow interface
```

No backend changes. No changes to `service.model.ts`'s existing interfaces (the exporter reads `ServiceViewModel`/`ServiceSlotViewModel`, already fully populated by `toViewModel`).

---

## Components and Interfaces

### CsvExportService

A new injectable service, pure except for `triggerDownload`, which performs the one browser side effect (creating an `<a>` element and clicking it).

```typescript
@Injectable({ providedIn: 'root' })
export class CsvExportService {
  /** Req 2, 3, 4: build ordered rows from the services currently on screen. */
  buildExportRows(services: ServiceViewModel[]): ExportRow[];

  /** Req 6: "schedule-YYYY-MM.csv" for the displayed month. */
  buildExportFileName(month: moment.Moment): string;

  /** Req 1.2, 5.3, 7: encode rows to CSV, prepend BOM, and start the browser download. */
  exportToCsv(services: ServiceViewModel[], month: moment.Moment): { fileName: string; rowCount: number };

  private triggerDownload(blob: Blob, fileName: string): void;
}
```

`exportToCsv` is the single entry point the component calls. It:
1. Calls `buildExportRows`. If the result is empty, throws a dedicated `NoSongsScheduledError` (Req 7.3) instead of downloading — the component catches this to show the "no songs scheduled" message rather than the generic error snackbar.
2. Calls `encodeCsv` (from `csv.util.ts`) to get the CSV text, prepends the UTF-8 BOM (`'\uFEFF'`), wraps it in a `Blob` with type `text/csv;charset=utf-8`.
3. Calls `buildExportFileName` and `triggerDownload`.
4. Returns `{ fileName, rowCount }` so the component can show the confirmation snackbar with the file name.

### csv.util.ts (pure CSV codec)

Framework-free so it can be tested without Angular's TestBed and reused for both encode and (test-only) decode.

```typescript
/** RFC 4180: comma-separated fields, CRLF line endings, quote-and-double escaping. */
export function encodeCsv(rows: string[][]): string;

/** Inverse of encodeCsv, used by tests to verify the round trip (Req 5.4, 5.5). */
export function parseCsv(csvText: string): string[][];
```

`parseCsv` ships in production code (not just test helpers) because Requirement 5.4 states it as a system capability (`CSV_Parser SHALL parse...`), and keeping it alongside `encodeCsv` keeps the round-trip property colocated with the code it tests.

### ExportRow model

```typescript
export interface ExportRow {
  slotType: 'orchestra' | 'choir' | 'congregation';
  slotNumber: string;   // getSlotLabel(slot.slotTemplate.slotKey)
  hymnNumber: string;   // song.number
  hymnName: string;     // song.name ?? ''
  translation: string;  // song.translationOf?.number ?? ''
  serviceDate: string;  // YYYY-MM-DD
  serviceType: string;
}
```

`buildExportRows` maps each occupied `ServiceSlotViewModel` (`songId !== null`) to one `ExportRow`, in the order described in Requirement 4:
1. By the owning service's `serviceDate`, ascending.
2. Services sharing a date keep the relative order they have in the input `services` array (stable sort).
3. Within one service, by category in the fixed order `orchestra`, `choir`, `congregation`, then by `slotTemplate.displayOrder` ascending — the same grouping `toViewModel` already produces via `slotGroups`, so `buildExportRows` can iterate `service.slotGroups` directly rather than re-deriving the order.

The header row (Requirement 3.1) is produced separately by `CsvExportService.exportToCsv` as a fixed `string[]` prepended to the encoded rows; it is not an `ExportRow`.

### MonthlyServicesViewComponent changes

```typescript
get exportDisabled(): boolean {
  return this.loading || this.displayServices.length === 0 || this.authError || !!this.error;
}

onExportClicked(): void {
  try {
    const { fileName } = this.csvExportService.exportToCsv(this.displayServices, this.selectedMonth);
    this.snackBar.open(`Exported ${fileName}`, 'Dismiss', { duration: 4000 });
  } catch (e) {
    if (e instanceof NoSongsScheduledError) {
      this.snackBar.open('No songs are scheduled to export.', 'Dismiss', { duration: 4000 });
    } else {
      this.snackBar.open('Failed to export CSV. Please try again.', 'Dismiss', { duration: 4000 });
    }
  }
}
```

Template: the Export_Button sits next to the existing Add Service button and binds `[disabled]="exportDisabled"`.

```html
<button mat-raised-button color="primary" (click)="openAddServiceDialog()">Add Service</button>
<button mat-raised-button (click)="onExportClicked()" [disabled]="exportDisabled">Export CSV</button>
```

Because `displayServices` is mutated in place by `onSlotDropped` and reassigned by `loadServices`/`onMonthChange`, `onExportClicked` always reads the current state — satisfying Requirements 2.4 and 2.5 without extra wiring.

---

## Data Models

No persisted data model changes. The export operates entirely on the existing in-memory `ServiceViewModel` / `ServiceSlotViewModel` (see `service.model.ts`, read above) and introduces one new transient model:

```typescript
export interface ExportRow {
  slotType: 'orchestra' | 'choir' | 'congregation';
  slotNumber: string;
  hymnNumber: string;
  hymnName: string;
  translation: string;
  serviceDate: string;
  serviceType: string;
}
```

`ExportRow` is never persisted or sent over the network; it exists only to carry data from `buildExportRows` to `encodeCsv`.

---

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system — essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

### Property 1: Export rows correspond exactly to occupied slots

*For any* list of services (each with any number of service slots, some with `songId` set and a `song`, some with `songId` null), `buildExportRows` SHALL return exactly one `ExportRow` for every slot with a non-null `songId`, and SHALL return no row for any slot with a null `songId`. Every service referenced by a returned row SHALL be one of the input services.

**Validates: Requirements 2.1, 2.2, 2.3**

### Property 2: Export row fields are mapped correctly from the slot and service

*For any* occupied service slot (with a song whose `name` may be null, blank, or non-blank, and whose `translationOf` may be present or absent) belonging to a service with any `serviceDate` and `serviceType`, the corresponding `ExportRow` SHALL have `slotType` equal to the slot's `slotTemplate.category`, `slotNumber` equal to `getSlotLabel(slotTemplate.slotKey)`, `hymnNumber` equal to `song.number`, `hymnName` equal to `song.name` when non-blank or `''` otherwise, `translation` equal to `song.translationOf.number` when present or `''` otherwise, `serviceDate` equal to the service's `serviceDate` unchanged, and `serviceType` equal to the service's `serviceType` unchanged.

**Validates: Requirements 3.2, 3.3, 3.4, 3.5, 3.6**

### Property 3: Export rows are totally ordered by date, input order, then category and slot order

*For any* list of services with arbitrary (possibly repeated) `serviceDate` values and arbitrary occupied slots, the rows returned by `buildExportRows` SHALL be sorted so that: rows from services with an earlier `serviceDate` always precede rows from services with a later `serviceDate`; among services sharing one `serviceDate`, rows are grouped in the same relative order the services appear in the input list; and within one service, rows appear ordered first by category in the sequence `orchestra`, `choir`, `congregation`, then by `slotTemplate.displayOrder` ascending.

**Validates: Requirements 4.1, 4.2, 4.3**

### Property 4: CSV encode/parse round trip

*For any* list of `ExportRow`-shaped string tuples — including values containing commas, double quotes, carriage returns, line feeds, and non-ASCII characters, and including empty strings for optional fields — encoding the rows with `encodeCsv` and then parsing the resulting text with `parseCsv` SHALL return rows equal to the original input.

**Validates: Requirements 5.1, 5.2, 5.4, 5.5**

### Property 5: Export file name is derived from the displayed month

*For any* valid year and month, `buildExportFileName` SHALL return `schedule-YYYY-MM.csv` where `YYYY` is the four-digit year and `MM` is the two-digit, zero-padded month of the given value.

**Validates: Requirements 6.1**

### Property 6: Export button disabled state is the combination of all four blocking conditions

*For any* combination of the boolean flags `loading`, `displayServices.length === 0`, `authError`, and `error !== null`, `exportDisabled` SHALL equal the logical OR of those four flags.

**Validates: Requirements 1.3, 1.4, 1.5**

---

## Error Handling

- **No occupied slots (Req 7.3):** `buildExportRows` returning an empty array is not treated as a generic failure. `exportToCsv` throws `NoSongsScheduledError`, a small dedicated error class, before any Blob or download is created. The component catches it specifically and shows "No songs are scheduled to export." without calling `triggerDownload`. This keeps the "empty but valid" case distinct from a real encode/download failure (Req 7.2) in both the service's and the component's error handling, rather than overloading a generic empty check in the component.
- **Blob creation / download failure (Req 7.2):** Any other exception thrown by `encodeCsv`, `Blob` construction, or `triggerDownload` (e.g. `document.createElement` throwing in an unusual environment) propagates out of `exportToCsv`, is caught by the component's `catch`, and produces the generic "Failed to export CSV. Please try again." snackbar. No partial download is triggered because `triggerDownload` is the last step.
- **Button already disabled:** `onExportClicked` is only reachable when `exportDisabled` is `false` (the button is disabled otherwise), so the loading/empty/auth-error/error states described in Requirement 1 never reach the export pipeline — there is no separate guard needed inside `onExportClicked`.
- **Unknown `slotKey`:** `getSlotLabel` already falls back to the raw `slotKey` for unrecognized keys (existing behavior reused as-is per Requirement 3.6 and the Slot_Number glossary entry), so `buildExportRows` never needs its own fallback logic.

---

## Testing Strategy

### Dual Testing Approach

- **Unit tests** (Karma + Jasmine): fixed examples, the header row, BOM presence, file naming for a specific month, snackbar wiring, the `NoSongsScheduledError` path, and the Export_Button's disabled binding in the template.
- **Property-based tests** (`fast-check`, already a dev dependency — see `music-planner-app/package.json`): the six universal properties above, each with ≥ 100 iterations.

### Unit / Example Tests

- `monthly-services-view.component.spec.ts`:
  - Export_Button renders next to Add Service (Req 1.1).
  - Clicking Export_Button with services present calls `CsvExportService.exportToCsv` and shows a snackbar containing the returned file name (Req 1.2, 7.1).
  - Changing the displayed month and exporting passes the new month's `displayServices` (Req 2.4) — simulate `onMonthChange` then `onExportClicked`, assert the spy received the updated list.
  - A drag-drop swap followed by export reflects the swapped `songId`s (Req 2.5) — simulate `onSlotDropped` then `onExportClicked`.
  - `exportToCsv` throwing `NoSongsScheduledError` shows the "no songs scheduled" snackbar and does not call `triggerDownload` (Req 7.3).
  - `exportToCsv` throwing any other error shows the generic failure snackbar (Req 7.2).
- `csv-export.service.spec.ts`:
  - Header row equals `['Slot Type', 'Slot Number', 'Hymn Number', 'Hymn Name', 'Translation', 'Service Date', 'Service Type']` (Req 3.1).
  - Encoded output (before parsing) begins with the UTF-8 BOM character `'\uFEFF'` (Req 5.3).
  - A simple fixed CSV string parses into the expected rows via `parseCsv` (Req 5.4, supporting the round-trip property).
  - `buildExportFileName` for a specific month (e.g. March 2025) returns `schedule-2025-03.csv`.

### Property-Based Tests (fast-check)

Each test is tagged with a comment referencing its design property and configured for a minimum of 100 iterations.

| Property | Generator sketch | Assertion |
|---|---|---|
| P1: Rows correspond to occupied slots | Arbitrary list of services, each with a list of slots where `songId`/`song` are independently `null` or populated | Row count equals occupied-slot count; every row traces back to an input slot; no row traces to a null-`songId` slot |
| P2: Field mapping | Arbitrary occupied slot + service, with `song.name` ∈ {null, blank, non-blank} and `translationOf` ∈ {present, absent} | Each `ExportRow` field matches the expected derivation |
| P3: Ordering | Arbitrary list of services with repeated/arbitrary dates and multiple slots per category | Output rows are sorted date-ascending, input-stable within a date, category-then-displayOrder within a service |
| P4: CSV round trip | Arbitrary `string[][]`, including strings with `,`, `"`, `\r`, `\n`, Unicode | `parseCsv(encodeCsv(rows))` deep-equals `rows` |
| P5: File name | Arbitrary `{ year: 1970–2999, month: 0–11 }` built into a `moment` | Result matches `/^schedule-\d{4}-\d{2}\.csv$/` with the correct year/month |
| P6: Button disabled logic | Arbitrary 4-tuple of booleans | `exportDisabled` equals the OR of the tuple |

Tag format used in each test:
```typescript
// Feature: monthly-schedule-csv-export, Property 1: Export rows correspond exactly to occupied slots
```

P1–P5 run in Karma with `fast-check` against `csv-export.service.ts` / `csv.util.ts` directly (no TestBed needed — both are plain functions). P6 runs against the component instance with `TestBed` to read the `exportDisabled` getter after setting the four flags.
