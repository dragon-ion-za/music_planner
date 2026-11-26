# Implementation Plan: Monthly Schedule CSV Export

## Overview

The export is built from pure functions first (CSV codec, row builder), then wrapped in an injectable `CsvExportService`, and finally wired into the Monthly Services View toolbar. All code is TypeScript under `music-planner-app/src/app/monthly-services-view/`. Property tests use `fast-check` (already a dev dependency) with at least 100 iterations each.

## Tasks

- [ ] 1. Create the CSV codec and export row model
  - [x] 1.1 Add `ExportRow` model and `csv.util.ts`
    - Create `models/export-row.model.ts` with the `ExportRow` interface
    - Create `services/csv.util.ts` with `encodeCsv(rows: string[][])` (comma separators, CRLF lines, quote fields containing `,`, `"`, CR or LF and double inner quotes) and `parseCsv(csvText)` as its inverse
    - _Requirements: 5.1, 5.2, 5.4_

  - [ ]* 1.2 Write property test for CSV round trip
    - **Property 4: CSV encode/parse round trip**
    - Generate arbitrary `string[][]` including `,`, `"`, `\r`, `\n`, Unicode and empty strings; assert `parseCsv(encodeCsv(rows))` equals `rows`
    - Put in `services/csv.util.spec.ts`
    - **Validates: Requirements 5.1, 5.2, 5.4, 5.5**

  - [x] 1.3 Write unit tests for csv.util
    - A fixed CSV string parses to the expected rows
    - Fields with commas, quotes and line breaks are quoted and escaped; plain fields are not
    - Lines are separated by CRLF
    - _Requirements: 5.1, 5.2, 5.4_

- [ ] 2. Implement CsvExportService
  - [x] 2.1 Implement `csv-export.service.ts`
    - Add `NoSongsScheduledError` class
    - Implement `buildExportRows(services)`: iterate `service.slotGroups`, skip slots with `songId === null`, map fields (`getSlotLabel` for slot number, empty string for missing name or translation), stable sort by `serviceDate` ascending
    - Implement `buildExportFileName(month)` returning `schedule-YYYY-MM.csv`
    - Implement `exportToCsv(services, month)`: throw `NoSongsScheduledError` when there are no rows; otherwise prepend the header row, encode, prepend BOM `\uFEFF`, create a `text/csv;charset=utf-8` Blob, call private `triggerDownload`, return `{ fileName, rowCount }`
    - _Requirements: 2.1, 2.2, 2.3, 3.1, 3.2, 3.3, 3.4, 3.5, 3.6, 4.1, 4.2, 4.3, 5.3, 6.1, 7.3_

  - [ ]* 2.2 Write property test for occupied-slot correspondence
    - **Property 1: Export rows correspond exactly to occupied slots**
    - Put in `services/csv-export.service.spec.ts`
    - **Validates: Requirements 2.1, 2.2, 2.3**

  - [ ]* 2.3 Write property test for field mapping
    - **Property 2: Export row fields are mapped correctly from the slot and service**
    - **Validates: Requirements 3.2, 3.3, 3.4, 3.5, 3.6**

  - [ ]* 2.4 Write property test for row ordering
    - **Property 3: Export rows are totally ordered by date, input order, then category and slot order**
    - **Validates: Requirements 4.1, 4.2, 4.3**

  - [ ]* 2.5 Write property test for file name
    - **Property 5: Export file name is derived from the displayed month**
    - **Validates: Requirements 6.1**

  - [x] 2.6 Write unit tests for CsvExportService
    - Header row equals the seven expected column names
    - Encoded output starts with the BOM
    - `buildExportFileName` for March 2025 returns `schedule-2025-03.csv`
    - `exportToCsv` throws `NoSongsScheduledError` and does not download when no slot has a song
    - _Requirements: 3.1, 5.3, 6.1, 7.3_

- [x] 3. Checkpoint - Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

- [ ] 4. Wire the export into the Monthly Services View
  - [x] 4.1 Add Export_Button and handler to the component
    - In `monthly-services-view.component.ts`: inject `CsvExportService`, add `exportDisabled` getter (loading, empty `displayServices`, `authError`, or `error`) and `onExportClicked()` with snackbar feedback (success with file name, "No songs are scheduled to export." for `NoSongsScheduledError`, generic failure otherwise)
    - In `monthly-services-view.component.html`: add the `Export CSV` button next to Add Service, bound to `exportDisabled`
    - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 2.4, 2.5, 7.1, 7.2, 7.3_

  - [ ]* 4.2 Write property test for button disabled state
    - **Property 6: Export button disabled state is the combination of all four blocking conditions**
    - Put in `monthly-services-view.component.spec.ts`
    - **Validates: Requirements 1.3, 1.4, 1.5**

  - [x] 4.3 Write component unit tests
    - Button renders next to Add Service
    - Click calls `exportToCsv` and shows a snackbar containing the file name
    - After `onMonthChange` and after `onSlotDropped`, the export receives the updated `displayServices`
    - `NoSongsScheduledError` shows the no-songs message; any other error shows the generic failure message
    - _Requirements: 1.1, 1.2, 2.4, 2.5, 7.1, 7.2, 7.3_

- [x] 5. Final checkpoint - Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

## Notes

- Tasks marked with `*` are optional and can be skipped for faster MVP
- Each task references specific requirements for traceability
- Property tests validate universal correctness properties; unit tests validate examples and edge cases
- Tasks that write to the same spec file are placed in separate waves

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1"] },
    { "id": 1, "tasks": ["1.2", "2.1"] },
    { "id": 2, "tasks": ["1.3", "2.2"] },
    { "id": 3, "tasks": ["2.3"] },
    { "id": 4, "tasks": ["2.4"] },
    { "id": 5, "tasks": ["2.5"] },
    { "id": 6, "tasks": ["2.6"] },
    { "id": 7, "tasks": ["3"] },
    { "id": 8, "tasks": ["4.1"] },
    { "id": 9, "tasks": ["4.2"] },
    { "id": 10, "tasks": ["4.3"] },
    { "id": 11, "tasks": ["5"] }
  ]
}
```
