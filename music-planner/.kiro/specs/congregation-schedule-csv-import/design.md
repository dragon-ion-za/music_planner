# Design Document

## Overview

The Monthly_View gets an "Import CSV" button. The planner picks a congregation schedule CSV (one row per service, five hymn columns). The app parses it, shows a confirmation dialog with counts and rejected rows, then creates or updates one service per row through the existing `ServicesApiService`. Only the five congregation slots change. Orchestra and choir slots of existing services are sent back unchanged. A summary dialog reports the result and the month is reloaded.

The work splits into three layers:

1. Pure functions (`schedule-import.util.ts`): parse CSV text into `ImportRow`s and rejections, and plan create/update operations from rows and existing services. No Angular, no HTTP, no clock.
2. `ScheduleImportService`: reads the file, loads existing services for the file's date range, and runs the planned operations one at a time, collecting results.
3. UI: an import button in `MonthlyServicesViewComponent`, plus `ImportConfirmDialogComponent` and `ImportSummaryDialogComponent`.

No backend change is needed. The existing POST and PUT endpoints already take `{ serviceDate, serviceType, slots[14] }`.

### Research findings

- `parseCsv` (`services/csv.util.ts`) handles quoted fields with embedded commas (needed for `"Sunday, 3 January 2027"`) and CRLF/LF. It does not strip a BOM and keeps an empty trailing cell, so the BOM strip and header matching happen in the importer.
- `buildServicePayload` (`services/service-form.util.ts`) already builds the 14-slot payload in `SLOT_TEMPLATES` order with `null` for empty slots, and `slotsFromService` maps an existing service to `{ slotKey: songNumber }`. The importer reuses both.
- The repertoire is `src/assets/repertoire.json`, imported directly by the add-service dialog. `E21` and every hymn in the sample file exist in it, so the known-song set is `new Set(songs.map(s => s.number))`. A check of `.data/2027-congregation-schedule.csv` found 60 data rows, 11 with a festive day, and no hymn missing from the repertoire.
- `getServices(from, to)` returns services for a date range, so one call covering the file's earliest to latest date provides all existing services.
- fast-check 4.x is already a devDependency and is used with Karma/Jasmine, so property tests use it.

### Design decisions

| Decision | Rationale |
|---|---|
| Date parsing uses a regex plus `Date.UTC`, not moment or `new Date(string)` | Avoids time zone shifts (Req 3.2) and locale-dependent parsing. Month names are a fixed English table. A parsed date is accepted only if `Date.UTC` round-trips to the same day, month and year, which rejects `31 February`. |
| Row numbers count CSV lines, with the header as row 1 | Matches the row numbers shown in a spreadsheet, so the planner can find the cell. |
| A row with an unknown hymn is skipped, not sent | The requirements say to report it but not what to send. Sending an unknown number would fail on the server, and sending `null` would silently erase an existing slot. Skipped rows appear in the confirmation dialog and the summary. |
| Operations run sequentially (`concatMap`) | Keeps the result order equal to file order and avoids 60 parallel requests. A failed request is caught per row so later rows still run (Req 6.7). |
| Existing services are matched by `serviceDate` only | Req 6.2 and 6.5 define the match that way. Zero matches means create, one means update, more than one means skip. |
| Idempotence is stated as "no creates, and every update payload equals the stored state" | Run one creates services, so a literal "same operations" cannot hold for run two. The plan is still deterministic. See Property 12. |

## Architecture

```mermaid
flowchart TD
    A[Import button] --> B[hidden file input .csv]
    B --> C[ScheduleImportService.readFile]
    C -->|text| D[parseScheduleCsv - pure]
    D -->|file error| E[snackbar error]
    D -->|rows + rejections| F[getServices over file date range]
    F --> G[planImport - pure]
    G --> H[ImportConfirmDialog]
    H -->|cancel| I[no changes]
    H -->|confirm| J[ScheduleImportService.apply - sequential create/update]
    J --> K[ImportSummaryDialog]
    K --> L[reload month + conflict map]
```

```mermaid
sequenceDiagram
    participant U as Planner
    participant V as MonthlyServicesView
    participant S as ScheduleImportService
    participant API as ServicesApiService
    U->>V: choose file
    V->>S: prepare(file)
    S->>S: read text, parseScheduleCsv
    S->>API: getServices(minDate, maxDate)
    S->>S: planImport(rows, existing, knownSongs)
    S-->>V: ImportPreview
    V->>U: confirm dialog
    U->>V: confirm
    V->>S: apply(plan)
    loop each operation
        S->>API: createService / updateService
    end
    S-->>V: ImportResult
    V->>U: summary dialog, reload month
```

## Components and Interfaces

### File layout (under `src/app/monthly-services-view/`)

```
models/schedule-import.model.ts
services/schedule-import.util.ts          (pure functions)
services/schedule-import.util.spec.ts
services/schedule-import.service.ts       (file read + orchestration)
services/schedule-import.service.spec.ts
components/import-confirm-dialog/import-confirm-dialog.component.{ts,html,css,spec.ts}
components/import-summary-dialog/import-summary-dialog.component.{ts,html,css,spec.ts}
```

`MonthlyServicesViewComponent` gains the button, a hidden `<input type="file" accept=".csv">`, an `importing` flag and `onImportFileSelected`. The sample CSV is copied to `src/app/monthly-services-view/services/testdata/2027-congregation-schedule.csv` (or inlined in the spec) so the 60-row test does not depend on `.data/`.

### Pure functions: `schedule-import.util.ts`

```ts
export const CONGREGATION_COLUMNS: ReadonlyArray<{ header: string; slotKey: CongregationSlotKey }> = [
  { header: 'Congregation Before Service', slotKey: 'congregationBS' },
  { header: 'Opening Hymn',                slotKey: 'congregationOH' },
  { header: 'Hymn of Repentance',          slotKey: 'congregationRP' },
  { header: 'Holy Communion 1',            slotKey: 'congregationCM1' },
  { header: 'Holy Communion 2',            slotKey: 'congregationCM2' },
];

/** Strips a leading BOM, parses with parseCsv, validates headers, converts each row. */
export function parseScheduleCsv(text: string): ParseResult;

/** Parses "Sunday, 3 January 2027" to "2027-01-03". Returns an error string instead of throwing. */
export function parseCsvDate(cell: string): { date: string } | { error: string };

/** Parses "(v-2) EH 307" or "EH 307" to "E307"; "" or whitespace to null. */
export function parseHymnCell(cell: string): { song: string | null } | { error: true };

export function defaultServiceType(date: string): 'Sunday Service' | 'Midweek Service';

/** Matches rows to existing services and builds payloads. Pure. */
export function planImport(
  rows: ImportRow[],
  existing: Service[],
  knownSongs: ReadonlySet<string>
): ImportPlan;

/** Smallest and largest date in the rows, for the single getServices call. */
export function dateRange(rows: ImportRow[]): { from: string; to: string } | null;
```

Parsing rules:

- Header matching: `trim().toLowerCase()` on both sides. Required headers are `Date` plus the five mapped columns. `Festive day` is optional. Missing required headers produce one `FileError` naming all of them (Req 2.4).
- A data row whose cells are all empty or whitespace is dropped before validation (Req 2.7).
- Hymn cell regex: `^\s*(?:\(v-\d+\)\s+)?EH\s+(\d+)\s*$`, result `E` + digits. Any other non-blank text is a rejection carrying the row number, column header and cell text (Req 4.5). The verse number is never captured.
- Service type: trimmed `Festive day` if non-empty, otherwise `defaultServiceType(date)` using `getUTCDay()` (0 means Sunday).
- Duplicate dates: the first row wins; each later row with the same date is rejected (Req 3.5).
- A row with any rejected cell is rejected as a whole. Valid rows still import.

Planning rules (`planImport`):

1. Rows with a song number not in `knownSongs` go to `skipped` with reason `Unknown hymn E999` (Req 6.8).
2. Group `existing` by `serviceDate`. Zero matches yields a `create`. Two or more yields `skipped` with reason `Multiple services on this date` (Req 6.5). One match yields an `update` that carries the existing service id.
3. For `create`, the payload has the five congregation values and `null` for the nine orchestra and choir slots.
4. For `update`, the payload takes orchestra and choir values from `slotsFromService(existing)` and the five congregation values from the row, with `null` for empty cells (Req 6.3, 6.4).
5. Payloads are built with `buildServicePayload`, so they always have 14 slots in template order.

### `ScheduleImportService`

```ts
@Injectable({ providedIn: 'root' })
export class ScheduleImportService {
  readFile(file: File): Promise<string>;                       // UTF-8 text; rejects on read error
  prepare(file: File): Observable<ImportPreview>;              // read, parse, load existing, plan
  apply(plan: ImportPlan): Observable<ImportResult>;           // sequential create/update
}
```

- `prepare` emits a `FileError` (as an error notification of type `ScheduleImportFileError`) for unreadable files and header/empty-file problems. If there are no valid rows it skips `getServices` and returns a preview with an empty plan.
- `apply` uses `from(plan.operations).pipe(concatMap(op => call(op).pipe(map(ok), catchError(err => of(failed)))), toArray())`. `ImportResult` is built from the collected outcomes plus `plan.skipped`.
- Known songs come from `repertoire.json`, wrapped in a set once per service instance.

### UI components

- **Toolbar** (`monthly-services-view.component.html`): `<button mat-raised-button (click)="fileInput.click()" [disabled]="importing || loading">Import CSV</button>` and a hidden `<input #fileInput type="file" accept=".csv" (change)="onImportFileSelected($event)">`. The input value is cleared after each use so the same file can be chosen twice. `importing` also shows the existing `mat-spinner` (Req 8.4).
- **ImportConfirmDialogComponent** (`MAT_DIALOG_DATA: ImportPreview`): shows "N to create, N to update, N skipped, N rejected", a scrollable list of rejections and skipped rows with row number and message, and Cancel and Import buttons. Import is disabled when `operations.length === 0` (Req 7.4). It closes with `true` on confirm.
- **ImportSummaryDialogComponent** (`MAT_DIALOG_DATA: ImportResult`): shows created, updated, skipped and failed counts, and lists each skipped or failed date with its reason (Req 8.1, 8.3).
- After the summary closes, `loadServices(selectedMonth)` runs, which rebuilds the conflict map (Req 8.2).

## Data Models

```ts
export type CongregationSlotKey =
  'congregationBS' | 'congregationOH' | 'congregationRP' | 'congregationCM1' | 'congregationCM2';

export interface ImportRow {
  rowNumber: number;                                   // CSV line, header = 1
  serviceDate: string;                                 // YYYY-MM-DD
  serviceType: string;
  songs: Record<CongregationSlotKey, string | null>;   // "E21" or null; no verse field
  festiveDay: string | null;                           // trimmed, null when empty
}

export interface RowIssue {
  rowNumber: number;
  serviceDate?: string;
  message: string;
}

export type ParseResult =
  | { fileError: string }                              // missing columns, no data rows
  | { rows: ImportRow[]; rejected: RowIssue[] };

export type ImportOperation =
  | { kind: 'create'; rowNumber: number; serviceDate: string; payload: CreateServicePayload }
  | { kind: 'update'; rowNumber: number; serviceDate: string; serviceId: string; payload: UpdateServicePayload };

export interface ImportPlan {
  operations: ImportOperation[];
  skipped: RowIssue[];
}

export interface ImportPreview {
  plan: ImportPlan;
  rejected: RowIssue[];
}

export interface ImportResult {
  created: number;
  updated: number;
  skipped: RowIssue[];
  failed: RowIssue[];                                  // message holds the API error text
  rejected: number;
}
```

`rows.length` always equals `created + updated + skipped + failed` for the rows that passed parsing, which gives the count invariant in Property 11.

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system-essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

Prework reflection: date conversion (3.1, 3.2), hymn conversion (4.2, 4.3), service type (5.1 to 5.3) and column mapping (2.3) are all covered by the CSV round trip, so they do not get separate properties. Verse invariance (4.1, 4.6) and BOM handling (1.3) are kept as separate metamorphic properties because the round trip discards verse markers by construction. Create (6.1), update (6.2), preserved slots (6.3) and cleared slots (6.4) merge into one planning property.

### Property 1: CSV round trip

For any list of valid `ImportRow`s (distinct dates, weekday names matching the dates, hymns `E<n>` or null, optional festive day), formatting them as CSV in the sample file layout (with the `After Service` column and optional verse markers) and parsing the result produces the same rows, with no rejections.

**Validates: Requirements 2.3, 3.1, 3.2, 4.2, 4.3, 5.1, 5.2, 5.3, 9.3**

### Property 2: Verse markers do not change the result

For any valid CSV text, adding `(v-N) ` (any N) in front of any non-empty hymn cell produces the same parse result.

**Validates: Requirements 4.1, 4.4, 4.6**

### Property 3: Leading BOM does not change the result

For any CSV text, parsing `"\uFEFF" + text` gives the same result as parsing `text`.

**Validates: Requirements 1.3**

### Property 4: Header matching ignores case and whitespace

For any valid CSV text, changing the case of header names and padding them with spaces gives the same parse result.

**Validates: Requirements 2.2**

### Property 5: Extra columns and blank rows are ignored

For any valid CSV text, changing the contents of `After Service`, adding unrelated columns, or inserting all-empty rows leaves the parsed rows unchanged (row numbers excepted).

**Validates: Requirements 2.6, 2.7**

### Property 6: Missing required columns are reported

For any non-empty subset of required headers removed from a valid CSV, parsing returns a file error that names every removed header and returns no rows.

**Validates: Requirements 2.4**

### Property 7: Invalid dates are rejected

For any row whose date cell is not a calendar date (such as `31 February 2027` or arbitrary text), or whose weekday name differs from the real weekday, the row is rejected with a message containing the row number and cell text, and the other rows are unaffected.

**Validates: Requirements 3.3, 3.4**

### Property 8: Duplicate dates are rejected

For any CSV where a date appears more than once, the first occurrence is kept and each later occurrence is rejected with a message containing its row number and the date.

**Validates: Requirements 3.5**

### Property 9: Malformed hymn cells are rejected

For any non-blank hymn cell that does not match an optional verse marker, `EH`, a space and digits, the row is rejected with a message containing the row number, column header and cell text.

**Validates: Requirements 4.5**

### Property 10: Plan matches rows against existing services

For any import rows (known hymns only) and any existing services with at most one service per date: each row with no service on its date becomes a `create`; each row with one becomes an `update` for that service id. Every payload has 14 slots in template order, the five congregation slots equal the row's songs (null for empty), and in an `update` the nine orchestra and choir slots equal the existing service's songs.

**Validates: Requirements 6.1, 6.2, 6.3, 6.4**

### Property 11: Skips are reported and counts add up

For any rows and existing services (with arbitrary duplicate dates) and a known-song set, each row on a date with more than one existing service, or containing a song not in the known set, appears in `skipped` with its date and reason and not in `operations`. For every plan, `operations.length + skipped.length` equals the number of input rows.

**Validates: Requirements 6.5, 6.8, 8.1**

### Property 12: Re-importing the same file changes nothing

For any valid rows and existing services, applying the plan to the existing services in memory and planning the same rows again produces no `create` operations, and every `update` payload equals the state of the service it targets.

**Validates: Requirements 9.4**

### Property 13: A failing row does not stop the import

For any plan and any subset of operations whose API call fails, `apply` attempts every operation in order, `failed` contains exactly the failed operations with their date and error message, and `created + updated + failed.length` equals `operations.length`.

**Validates: Requirements 6.7, 8.1, 8.3**

## Error Handling

| Situation | Behavior |
|---|---|
| File cannot be read | Snackbar "The file could not be read." Nothing is sent. (Req 1.4) |
| Missing columns | Snackbar naming the missing columns. No confirmation dialog. (Req 2.4) |
| No data rows | Snackbar "The file has no services." (Req 2.5) |
| Row-level problems (date, hymn, duplicate) | Row rejected, listed in the confirmation dialog. Other rows still import. (Req 3, 4, 7.5) |
| All rows rejected | Confirmation dialog lists the rejections and the Import button is disabled. (Req 7.4) |
| `getServices` fails when preparing | Snackbar "Could not load existing services (status)." Nothing is written. A 401 uses the existing auth error banner path. |
| One create/update fails | Recorded as failed with date and error text. Remaining rows continue. (Req 6.7) |
| Same file chosen again | The input value is reset after each selection, so the change event fires again. |

## Testing Strategy

Property-based testing applies: the parsing and planning logic are pure functions over large input spaces. UI rendering and the HTTP orchestration use example-based tests.

**Property tests** (fast-check 4.x, Karma/Jasmine, in `schedule-import.util.spec.ts` and `schedule-import.service.spec.ts`):

- At least 100 runs per property (`fc.assert(..., { numRuns: 100 })`).
- Each property is one test, tagged with a comment `Feature: congregation-schedule-csv-import, Property N: <title>`.
- Shared generators: valid import rows (distinct dates drawn from a year range, weekday name derived from the date, hymns `E1` to `E600` or null, festive day from a small word list or null); a CSV formatter in the sample layout; existing-service builder with the 14 slots.
- Property 13 uses a stubbed `ServicesApiService` whose `createService` and `updateService` fail for a generated subset.

**Example tests**:

- Sample file: parse `2027-congregation-schedule.csv` and expect 60 rows, 11 with a festive day, no rejections, and no skips against the real repertoire (Req 9.5).
- Specific rows from the sample: `"Wednesday, 6 January 2027"` with `(v-2) EH 307` gives `congregationRP = E307`; Good Friday keeps its festive name as service type.
- Header-only file and empty text give the "no services" file error (Req 2.5).
- Service: `getServices` is called once with the earliest and latest dates before any write (Req 6.6); cancelling the dialog makes no write calls (Req 7.3).
- Component: button present and accepts `.csv`; disabled while importing; spinner shown (Req 1.1, 1.2, 1.5, 8.4). Unreadable file shows the error and writes nothing (Req 1.4). Confirm dialog shows counts and rejected rows and disables Import when no operations (Req 7.1, 7.4, 7.5). Month reloads after the summary (Req 8.2).

Run with `npm test -- --watch=false --browsers=ChromeHeadless` from `music-planner-app`.
