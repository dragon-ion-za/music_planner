# Implementation Plan: Congregation Schedule CSV Import

## Overview

Build the import bottom-up. First the models and pure parsing and planning functions (fully testable without Angular), then the `ScheduleImportService` that reads the file and calls `ServicesApiService`, then the two dialogs, and finally the button and flow in `MonthlyServicesViewComponent`. All paths are under `music-planner-app/src/app/monthly-services-view/` unless stated. Implementation language is TypeScript (Angular 17 standalone components, Karma/Jasmine, fast-check 4.x for property tests).

## Tasks

- [x] 1. Add import models and sample test data
  - Create `models/schedule-import.model.ts` with `CongregationSlotKey`, `ImportRow`, `RowIssue`, `ParseResult`, `ImportOperation`, `ImportPlan`, `ImportPreview` and `ImportResult` as in the design
  - Copy `.data/2027-congregation-schedule.csv` to `services/testdata/2027-congregation-schedule.csv` so tests do not depend on `.data/`, and make sure the test build can load it (or inline it in the spec as a string constant)
  - _Requirements: 4.4, 9.1, 9.2, 9.5_

- [x] 2. Implement CSV parsing functions
  - [x] 2.1 Implement parsing in `services/schedule-import.util.ts`
    - Export `CONGREGATION_COLUMNS`, `parseCsvDate`, `parseHymnCell`, `defaultServiceType`, `parseScheduleCsv` and `dateRange`
    - `parseCsvDate`: regex plus `Date.UTC`, fixed English month table, no time zone shift, reject non-calendar dates and weekday mismatches
    - `parseHymnCell`: regex `^\s*(?:\(v-\d+\)\s+)?EH\s+(\d+)\s*$` giving `E<n>`, blank gives `null`, verse number never captured
    - `parseScheduleCsv`: strip leading BOM, use `parseCsv`, match headers by trimmed lower-case name, report all missing required columns in one file error, report an empty file as "no services", drop all-empty rows, ignore `After Service` and unknown columns, treat `Festive day` as optional, number rows with the header as row 1, reject duplicate dates (first wins), reject a row as a whole when any cell is invalid
    - _Requirements: 1.3, 2.1, 2.2, 2.3, 2.4, 2.5, 2.6, 2.7, 2.8, 3.1, 3.2, 3.3, 3.4, 3.5, 4.1, 4.2, 4.3, 4.4, 4.5, 5.1, 5.2, 5.3, 9.1_

  - [ ]* 2.2 Write property test for the CSV round trip
    - Create `services/schedule-import.util.spec.ts` with the shared generators (valid rows, sample-layout CSV formatter)
    - **Property 1: CSV round trip**
    - **Validates: Requirements 2.3, 3.1, 3.2, 4.2, 4.3, 5.1, 5.2, 5.3, 9.3**

  - [ ]* 2.3 Write property tests for verse, BOM and header invariance
    - **Property 2: Verse markers do not change the result**
    - **Validates: Requirements 4.1, 4.4, 4.6**
    - **Property 3: Leading BOM does not change the result**
    - **Validates: Requirements 1.3**
    - **Property 4: Header matching ignores case and whitespace**
    - **Validates: Requirements 2.2**

  - [ ]* 2.4 Write property tests for ignored content and missing columns
    - **Property 5: Extra columns and blank rows are ignored**
    - **Validates: Requirements 2.6, 2.7**
    - **Property 6: Missing required columns are reported**
    - **Validates: Requirements 2.4**

  - [ ]* 2.5 Write property tests for row rejection
    - **Property 7: Invalid dates are rejected**
    - **Validates: Requirements 3.3, 3.4**
    - **Property 8: Duplicate dates are rejected**
    - **Validates: Requirements 3.5**
    - **Property 9: Malformed hymn cells are rejected**
    - **Validates: Requirements 4.5**

  - [ ]* 2.6 Write unit tests for parsing examples
    - Sample file gives 60 rows, 11 with a festive day, no rejections
    - `"Wednesday, 6 January 2027"` with `(v-2) EH 307` gives `congregationRP = E307`; Good Friday keeps its festive name as service type
    - Header-only file and empty text give the "no services" file error
    - `dateRange` returns the earliest and latest date, and `null` for no rows
    - _Requirements: 2.5, 3.1, 4.1, 5.1, 9.5_

- [ ] 3. Implement import planning
  - [~] 3.1 Implement `planImport` in `services/schedule-import.util.ts`
    - Skip rows with a song not in `knownSongs` (reason `Unknown hymn <number>`) and rows whose date matches more than one existing service
    - Zero matches gives a `create` with `null` in the nine orchestra and choir slots; one match gives an `update` carrying the service id and the existing orchestra and choir values from `slotsFromService`
    - Build payloads with `buildServicePayload` so they have 14 slots in template order; empty hymn cells become `null`
    - _Requirements: 6.1, 6.2, 6.3, 6.4, 6.5, 6.8, 9.2_

  - [ ]* 3.2 Write property test for plan matching
    - **Property 10: Plan matches rows against existing services**
    - **Validates: Requirements 6.1, 6.2, 6.3, 6.4**

  - [ ]* 3.3 Write property tests for skips and idempotence
    - **Property 11: Skips are reported and counts add up**
    - **Validates: Requirements 6.5, 6.8, 8.1**
    - **Property 12: Re-importing the same file changes nothing**
    - **Validates: Requirements 9.4**

- [~] 4. Checkpoint - Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

- [ ] 5. Implement `ScheduleImportService`
  - [~] 5.1 Create `services/schedule-import.service.ts`
    - `readFile(file)` reads UTF-8 text and rejects on read error
    - `prepare(file)` reads, parses, calls `getServices` once with `dateRange` before any write, runs `planImport` with known songs from `src/assets/repertoire.json`, and returns an `ImportPreview`; file-level errors surface as `ScheduleImportFileError`; with no valid rows it skips `getServices`
    - `apply(plan)` runs operations in order with `concatMap`, catches errors per row, and builds an `ImportResult` including `plan.skipped`
    - _Requirements: 1.3, 1.4, 2.4, 2.5, 6.1, 6.2, 6.6, 6.7, 8.1, 8.3_

  - [ ]* 5.2 Write property test for failure isolation
    - Create `services/schedule-import.service.spec.ts` with a stubbed `ServicesApiService` that fails for a generated subset
    - **Property 13: A failing row does not stop the import**
    - **Validates: Requirements 6.7, 8.1, 8.3**

  - [ ]* 5.3 Write unit tests for the service
    - `getServices` is called once with the earliest and latest dates before any write
    - An unreadable file rejects and makes no API calls
    - No valid rows skips `getServices`
    - _Requirements: 1.4, 6.6, 7.3_

- [ ] 6. Build the confirmation and summary dialogs
  - [x] 6.1 Create `components/import-confirm-dialog/` (ts, html, css)
    - Standalone component with `MAT_DIALOG_DATA: ImportPreview`
    - Show counts to create, to update, skipped and rejected, and a scrollable list of rejected and skipped rows with row number and message
    - Cancel and Import buttons; Import is disabled when there are no operations; confirm closes with `true`
    - _Requirements: 7.1, 7.2, 7.3, 7.4, 7.5_

  - [-] 6.2 Create `components/import-summary-dialog/` (ts, html, css)
    - Standalone component with `MAT_DIALOG_DATA: ImportResult`
    - Show created, updated, skipped and failed counts, and list each skipped or failed date with its reason
    - _Requirements: 8.1, 8.3_

  - [ ]* 6.3 Write unit tests for both dialogs
    - Confirm dialog shows counts and rejected rows, disables Import with no operations, closes with `true` on confirm
    - Summary dialog shows counts and lists affected dates with reasons
    - _Requirements: 7.1, 7.4, 7.5, 8.1, 8.3_

- [ ] 7. Wire the import into the Monthly_View
  - [~] 7.1 Update `MonthlyServicesViewComponent` (ts, html)
    - Add an "Import CSV" toolbar button and a hidden `<input type="file" accept=".csv">`; clear the input value after each selection
    - Add an `importing` flag that disables the button and shows the existing spinner while preparing and applying
    - `onImportFileSelected`: call `prepare`, show a snackbar for file errors and read errors, open the confirm dialog, on confirm call `apply`, open the summary dialog, then reload the displayed month so conflict markers refresh; on cancel make no writes
    - _Requirements: 1.1, 1.2, 1.4, 1.5, 2.4, 2.5, 7.1, 7.2, 7.3, 8.1, 8.2, 8.4_

  - [ ]* 7.2 Write component tests for the import flow
    - Button is present, accepts `.csv`, and is disabled while importing; spinner is shown
    - Unreadable file shows the error and writes nothing
    - Cancelling the dialog makes no write calls
    - Month reloads after the summary closes
    - _Requirements: 1.1, 1.2, 1.4, 1.5, 7.3, 8.2, 8.4_

- [~] 8. Final checkpoint - Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

## Notes

- Tasks marked with `*` are optional and can be skipped for a faster MVP
- Each task references specific requirements for traceability
- Property tests use fast-check with at least 100 runs and a `Feature: congregation-schedule-csv-import, Property N` comment
- Run tests with `npm test -- --watch=false --browsers=ChromeHeadless` from `music-planner-app`

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1"] },
    { "id": 1, "tasks": ["2.1", "6.1", "6.2"] },
    { "id": 2, "tasks": ["2.2", "3.1", "6.3"] },
    { "id": 3, "tasks": ["2.3"] },
    { "id": 4, "tasks": ["2.4"] },
    { "id": 5, "tasks": ["2.5"] },
    { "id": 6, "tasks": ["2.6"] },
    { "id": 7, "tasks": ["3.2"] },
    { "id": 8, "tasks": ["3.3"] },
    { "id": 9, "tasks": ["4"] },
    { "id": 10, "tasks": ["5.1"] },
    { "id": 11, "tasks": ["5.2", "7.1"] },
    { "id": 12, "tasks": ["5.3", "7.2"] },
    { "id": 13, "tasks": ["8"] }
  ]
}
```
