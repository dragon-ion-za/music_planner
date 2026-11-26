/** RFC 4180: comma-separated fields, CRLF line endings, quote-and-double escaping. */
export function encodeCsv(rows: string[][]): string {
  return rows.map(encodeRow).join('\r\n');
}

function encodeRow(row: string[]): string {
  // A row with a single empty field would otherwise encode to an empty line,
  // which parseCsv cannot distinguish from "no row".
  if (row.length === 1 && row[0] === '') {
    return '""';
  }
  return row.map(encodeField).join(',');
}

function encodeField(field: string): string {
  return /[",\r\n]/.test(field) ? `"${field.replace(/"/g, '""')}"` : field;
}

/** Inverse of encodeCsv. A single trailing line break is ignored. */
export function parseCsv(csvText: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;
  let i = 0;

  const endField = () => {
    row.push(field);
    field = '';
  };
  const endRow = () => {
    endField();
    rows.push(row);
    row = [];
  };

  while (i < csvText.length) {
    const ch = csvText[i];
    if (inQuotes) {
      if (ch === '"') {
        if (csvText[i + 1] === '"') {
          field += '"';
          i += 2;
          continue;
        }
        inQuotes = false;
      } else {
        field += ch;
      }
      i++;
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
      i++;
    } else if (ch === ',') {
      endField();
      i++;
    } else if (ch === '\r' || ch === '\n') {
      endRow();
      i += ch === '\r' && csvText[i + 1] === '\n' ? 2 : 1;
      if (i >= csvText.length) {
        return rows;
      }
    } else {
      field += ch;
      i++;
    }
  }

  if (csvText.length > 0) {
    endRow();
  }
  return rows;
}
