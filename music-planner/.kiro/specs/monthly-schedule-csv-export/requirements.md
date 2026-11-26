# Requirements Document

## Introduction

This document defines the requirements for exporting one month's schedule to a CSV file from the Monthly Services View (`/monthly`). The export covers the month currently displayed. Each row describes one song slot of one service and carries the slot type, slot number, hymn number, hymn name, translation, service date and service type. The export is produced in the browser from the services already loaded for the displayed month, so no API change is needed.

## Glossary

- **Monthly_Services_View**: The existing Angular page at `/monthly` that displays the services of the selected month.
- **Displayed_Month**: The calendar month currently selected in the Month_Navigator, whose services are shown in the Monthly_Services_View.
- **Displayed_Services**: The services of the Displayed_Month currently held by the Monthly_Services_View (the `displayServices` list, not the ±12 month conflict window).
- **Export_Button**: The control in the Monthly_Services_View toolbar that starts the CSV export.
- **CSV_Exporter**: The component of the app that builds the CSV text and triggers the file download.
- **CSV_Parser**: The function used to read CSV text produced by the CSV_Exporter back into rows (used to verify the round trip).
- **Export_Row**: One CSV data row, describing one occupied ServiceSlot of one Service.
- **Slot_Type**: The `slotTemplate.category` of the slot, written as `orchestra`, `choir` or `congregation`.
- **Slot_Number**: The Slot_Label of the slot as defined by the existing Slot_Label_Table (`1` to `5` for orchestra, `1` to `4` for choir, and `Before Service`, `Opening Hymn`, `Repentance`, `Communion 1`, `Communion 2` for congregation). An unknown `slotKey` is written as the raw `slotKey`.
- **Hymn_Number**: The `song.number` of the slot (e.g. `A10`).
- **Hymn_Name**: The `song.name` of the slot, or empty when the song has no name.
- **Translation**: The `song.translationOf.number` of the slot (e.g. `E7`), or empty when the song has no translation.
- **Service_Date**: The `serviceDate` of the service in `YYYY-MM-DD` format.
- **Service_Type**: The `serviceType` of the service.
- **Header_Row**: The first CSV line, containing the column names.

## Requirements

### Requirement 1: Export Control

**User Story:** As a music planner, I want an export control on the monthly page, so that I can start a CSV export of the month I am looking at.

#### Acceptance Criteria

1. THE Monthly_Services_View SHALL display the Export_Button in the toolbar next to the Add Service button.
2. WHEN the user activates the Export_Button, THE CSV_Exporter SHALL generate a CSV file from the Displayed_Services and start a browser download of that file.
3. WHILE services are loading, THE Monthly_Services_View SHALL disable the Export_Button.
4. WHILE the Displayed_Services list is empty, THE Monthly_Services_View SHALL disable the Export_Button.
5. WHILE an authentication error or a loading error is displayed, THE Monthly_Services_View SHALL disable the Export_Button.

---

### Requirement 2: Export Scope

**User Story:** As a music planner, I want the export to match the month shown on screen, so that the file contains exactly the services I reviewed.

#### Acceptance Criteria

1. THE CSV_Exporter SHALL include every Service in the Displayed_Services and no Service outside the Displayed_Month.
2. THE CSV_Exporter SHALL write one Export_Row for each ServiceSlot that has an assigned song (`songId` is not null) in each included Service.
3. WHEN a ServiceSlot has no assigned song, THE CSV_Exporter SHALL omit that slot from the file.
4. WHEN the user changes the Displayed_Month and activates the Export_Button, THE CSV_Exporter SHALL export the services of the newly Displayed_Month.
5. WHEN a drag-and-drop swap or an edit has changed the Displayed_Services, THE CSV_Exporter SHALL export the updated song assignments.

---

### Requirement 3: CSV Content and Columns

**User Story:** As a music planner, I want each row to carry the slot, hymn and service details, so that I can filter and share the schedule in a spreadsheet.

#### Acceptance Criteria

1. THE CSV_Exporter SHALL write a Header_Row with the columns `Slot Type`, `Slot Number`, `Hymn Number`, `Hymn Name`, `Translation`, `Service Date`, `Service Type`, in that order.
2. THE CSV_Exporter SHALL write each Export_Row with the Slot_Type, Slot_Number, Hymn_Number, Hymn_Name, Translation, Service_Date and Service_Type of its slot, in the column order of the Header_Row.
3. WHEN a song has no `name`, THE CSV_Exporter SHALL write an empty Hymn_Name field.
4. WHEN a song has no `translationOf` reference, THE CSV_Exporter SHALL write an empty Translation field.
5. THE CSV_Exporter SHALL write the Service_Date in `YYYY-MM-DD` format.
6. THE CSV_Exporter SHALL write the Slot_Number using the Slot_Label_Table so that the value matches the label displayed in the Monthly_Services_View.

---

### Requirement 4: Row Ordering

**User Story:** As a music planner, I want the rows in the same order as the screen, so that the file reads like the schedule.

#### Acceptance Criteria

1. THE CSV_Exporter SHALL order Export_Rows by Service_Date ascending.
2. WHEN two Services have the same Service_Date, THE CSV_Exporter SHALL order their Export_Rows in the order the Services appear in the Displayed_Services.
3. THE CSV_Exporter SHALL order the Export_Rows of one Service by Slot_Type in the order `orchestra`, `choir`, `congregation`, then by `slotTemplate.displayOrder` ascending.

---

### Requirement 5: CSV Format and Escaping

**User Story:** As a music planner, I want the file to open correctly in a spreadsheet, so that hymn names with commas, quotes or accents are not corrupted.

#### Acceptance Criteria

1. THE CSV_Exporter SHALL separate fields with a comma and separate lines with a carriage return and line feed (RFC 4180).
2. WHEN a field contains a comma, a double quote, a carriage return or a line feed, THE CSV_Exporter SHALL enclose the field in double quotes and double each double quote inside the field.
3. THE CSV_Exporter SHALL encode the file as UTF-8 with a leading byte order mark so that spreadsheet applications display non-ASCII hymn names correctly.
4. THE CSV_Parser SHALL parse CSV text produced by the CSV_Exporter into rows of fields.
5. FOR ALL lists of Export_Rows, writing them with the CSV_Exporter and then parsing the text with the CSV_Parser SHALL produce rows equal to the original Export_Rows (round-trip property).

---

### Requirement 6: File Naming

**User Story:** As a music planner, I want the downloaded file named after the month, so that I can tell the files apart.

#### Acceptance Criteria

1. WHEN the CSV_Exporter starts a download, THE CSV_Exporter SHALL name the file `schedule-YYYY-MM.csv`, where `YYYY-MM` is the year and month of the Displayed_Month.

---

### Requirement 7: Feedback

**User Story:** As a music planner, I want to know when the export worked or failed, so that I do not assume a file exists when it does not.

#### Acceptance Criteria

1. WHEN the CSV_Exporter starts the download, THE Monthly_Services_View SHALL display a confirmation message in a snackbar that includes the file name.
2. IF generating or downloading the file fails, THEN THE Monthly_Services_View SHALL display an error message in a snackbar.
3. WHEN the Displayed_Services contain services but none of their slots has an assigned song, THE Monthly_Services_View SHALL display a message that no songs are scheduled to export, and THE CSV_Exporter SHALL NOT start a download.
