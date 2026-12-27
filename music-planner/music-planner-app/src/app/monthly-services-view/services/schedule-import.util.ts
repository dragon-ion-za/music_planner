import {
  CongregationSlotKey,
  ImportRow,
  ParseResult,
  RowIssue,
} from '../models/schedule-import.model';
import { parseCsv } from './csv.util';

export const CONGREGATION_COLUMNS: ReadonlyArray<{
  header: string;
  slotKey: CongregationSlotKey;
}> = [
  { header: 'Congregation Before Service', slotKey: 'congregationBS' },
  { header: 'Opening Hymn', slotKey: 'congregationOH' },
  { header: 'Hymn of Repentance', slotKey: 'congregationRP' },
  { header: 'Holy Communion 1', slotKey: 'congregationCM1' },
  { header: 'Holy Communion 2', slotKey: 'congregationCM2' },
];

const DATE_HEADER = 'Date';
const FESTIVE_HEADER = 'Festive day';

const MONTHS = [
  'january',
  'february',
  'march',
  'april',
  'may',
  'june',
  'july',
  'august',
  'september',
  'october',
  'november',
  'december',
];

const WEEKDAYS = [
  'sunday',
  'monday',
  'tuesday',
  'wednesday',
  'thursday',
  'friday',
  'saturday',
];

const DATE_PATTERN = /^\s*([A-Za-z]+)\s*,\s*(\d{1,2})\s+([A-Za-z]+)\s+(\d{4})\s*$/;
const HYMN_PATTERN = /^\s*(?:\(v-\d+\)\s+)?EH\s+(\d+)\s*$/;

/** Parses "Sunday, 3 January 2027" to "2027-01-03". Returns an error string instead of throwing. */
export function parseCsvDate(cell: string): { date: string } | { error: string } {
  const match = DATE_PATTERN.exec(cell);
  if (!match) {
    return { error: `Invalid date "${cell}"` };
  }
  const weekday = WEEKDAYS.indexOf(match[1].toLowerCase());
  const day = Number(match[2]);
  const month = MONTHS.indexOf(match[3].toLowerCase());
  const year = Number(match[4]);
  if (weekday < 0 || month < 0) {
    return { error: `Invalid date "${cell}"` };
  }
  const utc = new Date(Date.UTC(year, month, day));
  if (
    utc.getUTCFullYear() !== year ||
    utc.getUTCMonth() !== month ||
    utc.getUTCDate() !== day
  ) {
    return { error: `Invalid date "${cell}"` };
  }
  if (utc.getUTCDay() !== weekday) {
    return { error: `Weekday does not match the date "${cell}"` };
  }
  const mm = String(month + 1).padStart(2, '0');
  const dd = String(day).padStart(2, '0');
  return { date: `${String(year).padStart(4, '0')}-${mm}-${dd}` };
}

/** Parses "(v-2) EH 307" or "EH 307" to "E307"; blank to null. The verse number is dropped. */
export function parseHymnCell(cell: string): { song: string | null } | { error: true } {
  if (cell.trim() === '') {
    return { song: null };
  }
  const match = HYMN_PATTERN.exec(cell);
  if (!match) {
    return { error: true };
  }
  return { song: `E${match[1]}` };
}

export function defaultServiceType(date: string): 'Sunday Service' | 'Midweek Service' {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay() === 0
    ? 'Sunday Service'
    : 'Midweek Service';
}

/** Strips a leading BOM, parses with parseCsv, validates headers, converts each row. */
export function parseScheduleCsv(text: string): ParseResult {
  const clean = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
  const table = parseCsv(clean);
  if (table.length === 0) {
    return { fileError: 'The file has no services.' };
  }

  const headerIndex = new Map<string, number>();
  table[0].forEach((h, i) => {
    const key = h.trim().toLowerCase();
    if (!headerIndex.has(key)) {
      headerIndex.set(key, i);
    }
  });

  const required = [DATE_HEADER, ...CONGREGATION_COLUMNS.map((c) => c.header)];
  const missing = required.filter((h) => !headerIndex.has(h.toLowerCase()));
  if (missing.length > 0) {
    return { fileError: `Missing required columns: ${missing.join(', ')}.` };
  }

  const dateCol = headerIndex.get(DATE_HEADER.toLowerCase())!;
  const festiveCol = headerIndex.get(FESTIVE_HEADER.toLowerCase());
  const cell = (row: string[], col: number | undefined): string =>
    col === undefined ? '' : (row[col] ?? '');

  const rows: ImportRow[] = [];
  const rejected: RowIssue[] = [];
  const seenDates = new Set<string>();
  let dataRows = 0;

  for (let i = 1; i < table.length; i++) {
    const raw = table[i];
    if (raw.every((c) => c.trim() === '')) {
      continue;
    }
    dataRows++;
    const rowNumber = i + 1;
    const dateCell = cell(raw, dateCol);

    const parsedDate = parseCsvDate(dateCell);
    if ('error' in parsedDate) {
      rejected.push({ rowNumber, message: `Row ${rowNumber}: ${parsedDate.error}` });
      continue;
    }
    const serviceDate = parsedDate.date;

    const songs = {} as Record<CongregationSlotKey, string | null>;
    let bad: string | null = null;
    for (const col of CONGREGATION_COLUMNS) {
      const value = cell(raw, headerIndex.get(col.header.toLowerCase()));
      const parsed = parseHymnCell(value);
      if ('error' in parsed) {
        bad = `Row ${rowNumber}: Invalid hymn "${value.trim()}" in column "${col.header}"`;
        break;
      }
      songs[col.slotKey] = parsed.song;
    }
    if (bad) {
      rejected.push({ rowNumber, serviceDate, message: bad });
      continue;
    }

    if (seenDates.has(serviceDate)) {
      rejected.push({
        rowNumber,
        serviceDate,
        message: `Row ${rowNumber}: Duplicate date ${serviceDate}`,
      });
      continue;
    }
    seenDates.add(serviceDate);

    const festive = cell(raw, festiveCol).trim();
    rows.push({
      rowNumber,
      serviceDate,
      serviceType: festive !== '' ? festive : defaultServiceType(serviceDate),
      songs,
      festiveDay: festive !== '' ? festive : null,
    });
  }

  if (dataRows === 0) {
    return { fileError: 'The file has no services.' };
  }
  return { rows, rejected };
}

/** Smallest and largest date in the rows, for the single getServices call. */
export function dateRange(rows: ImportRow[]): { from: string; to: string } | null {
  if (rows.length === 0) {
    return null;
  }
  const dates = rows.map((r) => r.serviceDate).sort();
  return { from: dates[0], to: dates[dates.length - 1] };
}
