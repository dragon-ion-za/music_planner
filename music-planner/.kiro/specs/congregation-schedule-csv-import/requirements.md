# Requirements Document

## Introduction

The Monthly_View lets a planner view and edit services one month at a time. Congregation hymns for a full year are currently prepared in a spreadsheet (`.data/2027-congregation-schedule.csv`) and must be entered service by service. This feature adds a CSV upload to the Monthly_View that reads such a file and creates or updates one service per row, filling only the five congregation slots.

The CSV has one header row and one row per service. Its columns are `Date`, `Congregation Before Service`, `Opening Hymn`, `Hymn of Repentance`, `Holy Communion 1`, `Holy Communion 2`, `After Service` and `Festive day`. Dates look like `"Sunday, 3 January 2027"`. Hymn cells look like `EH 21`, optionally prefixed with a verse marker such as `(v-2) EH 307`. The sample file has 60 data rows (Sundays and Wednesdays, plus Good Friday, Ascension Day and one Thursday).

The import reuses `parseCsv` from `csv.util.ts` (built for the monthly-schedule-csv-export spec) and the existing `ServicesApiService` create and update calls. No new API endpoint is required.

## Glossary

- **Monthly_View**: The Angular component `MonthlyServicesViewComponent` that shows services for one month.
- **Import_Control**: The toolbar button in the Monthly_View that opens a file chooser for a CSV file.
- **Schedule_Importer**: The client-side service that parses a congregation schedule CSV into Import_Rows and applies them through the Services_API.
- **Services_API**: The existing `ServicesApiService` (`getServices`, `createService`, `updateService`).
- **Import_Row**: One parsed CSV data row: a service date, up to five congregation hymn numbers, and an optional Festive_Day.
- **Congregation_Slot**: One of `congregationBS`, `congregationOH`, `congregationRP`, `congregationCM1`, `congregationCM2`.
- **Column_Mapping**: The fixed mapping from CSV column to Congregation_Slot: `Congregation Before Service` to `congregationBS`, `Opening Hymn` to `congregationOH`, `Hymn of Repentance` to `congregationRP`, `Holy Communion 1` to `congregationCM1`, `Holy Communion 2` to `congregationCM2`.
- **Hymn_Cell**: A CSV cell in a mapped column. It is empty, or it holds an optional Verse_Marker followed by a hymnal prefix, a space and a number.
- **Verse_Marker**: A leading token of the form `(v-N)`, where N is one or more digits, followed by a space.
- **Song_Number**: The canonical song identifier stored by the system, for example `E21`.
- **EH_Prefix**: The CSV hymnal prefix `EH`, which maps to the `E` hymnal in the Song_Number.
- **Festive_Day**: The value of the `Festive day` column, for example `Palm Sunday`.
- **Service_Type**: The `serviceType` string of a service.
- **Default_Service_Type**: The Service_Type used when an Import_Row has no Festive_Day. `Sunday Service` for a Sunday date and `Midweek Service` for any other weekday.
- **Import_Summary**: The message shown after an import with the counts of services created, updated, skipped and rows rejected.
- **After_Service_Column**: The `After Service` CSV column, which has no matching Congregation_Slot.

## Requirements

### Requirement 1: Choose a CSV file

**User Story:** As a planner, I want to choose a CSV file from the Monthly_View, so that I can start an import without leaving the page.

#### Acceptance Criteria

1. THE Monthly_View SHALL display the Import_Control in the toolbar.
2. WHEN the planner activates the Import_Control, THE Monthly_View SHALL open a file chooser that accepts `.csv` files.
3. WHEN the planner selects a file, THE Schedule_Importer SHALL read the file as UTF-8 text and ignore a leading byte-order mark.
4. IF the planner selects a file that cannot be read, THEN THE Monthly_View SHALL display an error message stating that the file could not be read and SHALL leave all services unchanged.
5. WHILE an import is running, THE Monthly_View SHALL disable the Import_Control.

### Requirement 2: Map columns to congregation slots

**User Story:** As a planner, I want the CSV columns to match the congregation slots, so that each hymn lands in the right place.

#### Acceptance Criteria

1. THE Schedule_Importer SHALL parse the file text with `parseCsv` from `csv.util.ts`.
2. THE Schedule_Importer SHALL locate columns by matching header names, ignoring letter case and surrounding whitespace.
3. THE Schedule_Importer SHALL apply the Column_Mapping to assign each Hymn_Cell to a Congregation_Slot.
4. IF the header row lacks the `Date` column or any column named in the Column_Mapping, THEN THE Schedule_Importer SHALL reject the file with a message naming each missing column and SHALL leave all services unchanged.
5. IF the file contains no data rows, THEN THE Schedule_Importer SHALL reject the file with a message stating that the file has no services and SHALL leave all services unchanged.
6. THE Schedule_Importer SHALL ignore the After_Service_Column and any other column not named in the Column_Mapping or equal to `Festive day`.
7. THE Schedule_Importer SHALL skip data rows in which every cell is empty.
8. THE Schedule_Importer SHALL treat `Festive day` as an optional column.

### Requirement 3: Convert dates

**User Story:** As a planner, I want the date column converted to a service date, so that each row maps to the right calendar day.

#### Acceptance Criteria

1. WHEN a Date cell has the form `<weekday name>, <day> <month name> <year>`, THE Schedule_Importer SHALL convert the cell to a service date in `YYYY-MM-DD` format.
2. THE Schedule_Importer SHALL convert dates without applying any time zone offset, so that the calendar day in the CSV equals the stored `serviceDate`.
3. IF a Date cell cannot be parsed as a calendar date, THEN THE Schedule_Importer SHALL reject that row with a message containing the row number and the cell text.
4. IF the weekday name in a Date cell differs from the weekday of the parsed calendar date, THEN THE Schedule_Importer SHALL reject that row with a message containing the row number and the cell text.
5. IF two rows in the file have the same service date, THEN THE Schedule_Importer SHALL reject the second row with a message containing the row number and the duplicated date.

### Requirement 4: Ignore verses and convert hymn numbers

**User Story:** As a planner, I want verse markers ignored and hymn numbers converted, so that the CSV hymns match the songs stored in the system.

#### Acceptance Criteria

1. WHEN a Hymn_Cell begins with a Verse_Marker, THE Schedule_Importer SHALL discard the Verse_Marker before reading the hymn.
2. WHEN a Hymn_Cell holds the EH_Prefix followed by a number N, THE Schedule_Importer SHALL produce the Song_Number `E` followed by N.
3. WHEN a Hymn_Cell is empty or contains only whitespace, THE Schedule_Importer SHALL produce an empty value for that Congregation_Slot.
4. THE Schedule_Importer SHALL discard any verse information so that no verse value is stored, displayed or sent to the Services_API.
5. IF a Hymn_Cell is not empty and does not match the form of an optional Verse_Marker, the EH_Prefix, a space and a number, THEN THE Schedule_Importer SHALL reject the row with a message containing the row number, the column name and the cell text.
6. FOR ALL Hymn_Cell values X in the supported form, parsing `(v-N) X` and parsing `X` SHALL produce the same Song_Number.

### Requirement 5: Set service type from festive day

**User Story:** As a planner, I want a festive day to set the service type, so that special services are labelled correctly.

#### Acceptance Criteria

1. WHEN an Import_Row has a non-empty Festive_Day, THE Schedule_Importer SHALL use the Festive_Day, with surrounding whitespace removed, as the Service_Type.
2. WHEN an Import_Row has an empty Festive_Day and a Sunday date, THE Schedule_Importer SHALL use `Sunday Service` as the Service_Type.
3. WHEN an Import_Row has an empty Festive_Day and a non-Sunday date, THE Schedule_Importer SHALL use `Midweek Service` as the Service_Type.

### Requirement 6: Create or update services

**User Story:** As a planner, I want imported rows to create or update services, so that I do not enter 60 services by hand.

#### Acceptance Criteria

1. WHEN an Import_Row has a service date with no existing service, THE Schedule_Importer SHALL create a service through the Services_API with the Import_Row Service_Type and the five Congregation_Slot values.
2. WHEN an Import_Row has a service date that matches exactly one existing service, THE Schedule_Importer SHALL update that service through the Services_API with the Import_Row Service_Type and the five Congregation_Slot values.
3. WHEN the Schedule_Importer updates an existing service, THE Schedule_Importer SHALL send the existing orchestra and choir slot values unchanged.
4. WHEN an Import_Row has an empty Hymn_Cell, THE Schedule_Importer SHALL send an empty value for that Congregation_Slot so that the slot becomes empty.
5. IF an Import_Row has a service date that matches more than one existing service, THEN THE Schedule_Importer SHALL skip that row and report the date in the Import_Summary.
6. THE Schedule_Importer SHALL load existing services for the full date range covered by the file before applying any row.
7. IF the Services_API returns an error for one row, THEN THE Schedule_Importer SHALL record the row as failed, report the service date and error message in the Import_Summary, and continue with the remaining rows.
8. IF a Song_Number does not exist in the repertoire, THEN THE Schedule_Importer SHALL report the service date and the Song_Number in the Import_Summary as an unknown hymn.

### Requirement 7: Confirm before importing

**User Story:** As a planner, I want to review what the import will do before it changes anything, so that I do not overwrite data by mistake.

#### Acceptance Criteria

1. WHEN the file has been parsed without file-level errors, THE Monthly_View SHALL display a confirmation dialog stating the number of services to create, the number to update and the number of rows rejected.
2. WHEN the planner confirms the dialog, THE Schedule_Importer SHALL apply the valid Import_Rows.
3. WHEN the planner cancels the dialog, THE Schedule_Importer SHALL leave all services unchanged.
4. IF every data row is rejected, THEN THE Monthly_View SHALL display the rejection messages and SHALL disable the confirm action.
5. THE confirmation dialog SHALL list each rejected row with its row number and rejection message.

### Requirement 8: Report the result

**User Story:** As a planner, I want a clear result after the import, so that I know which services changed and which need attention.

#### Acceptance Criteria

1. WHEN an import finishes, THE Monthly_View SHALL display the Import_Summary with the counts of services created, services updated, rows skipped and rows failed.
2. WHEN an import finishes, THE Monthly_View SHALL reload the services for the displayed month and refresh conflict markers.
3. IF an import produced skipped or failed rows, THEN THE Import_Summary SHALL list each affected service date with its reason.
4. WHILE an import is running, THE Monthly_View SHALL display a progress indicator.

### Requirement 9: Testable parsing logic

**User Story:** As a developer, I want the parsing logic separated from the UI, so that it can be tested without a browser or a server.

#### Acceptance Criteria

1. THE Schedule_Importer SHALL expose a pure function that converts CSV text into Import_Rows and row-level rejections without calling the Services_API.
2. THE Schedule_Importer SHALL expose a pure function that converts Import_Rows, a set of existing services and a set of known Song_Numbers into a list of create and update operations.
3. FOR ALL generated sets of valid Import_Rows, formatting the rows as CSV in the sample file layout and parsing the result SHALL produce Import_Rows equal to the originals, apart from the discarded Verse_Marker (round-trip property).
4. THE Schedule_Importer SHALL produce the same list of operations when the same file is processed twice against the services resulting from the first run (idempotence property).
5. WHEN the sample file `.data/2027-congregation-schedule.csv` is parsed, THE Schedule_Importer SHALL produce 60 Import_Rows, 11 of which have a Festive_Day, and no rejections.
