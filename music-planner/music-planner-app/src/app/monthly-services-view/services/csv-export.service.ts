import { Injectable } from '@angular/core';
import moment from 'moment';

import { ExportRow } from '../models/export-row.model';
import { ServiceViewModel } from '../models/service.model';
import { getSlotLabel } from '../models/slot-labels';
import { encodeCsv } from './csv.util';

const UTF8_BOM = '\uFEFF';

const HEADER_ROW: string[] = [
  'Slot Type',
  'Slot Number',
  'Hymn Number',
  'Hymn Name',
  'Translation',
  'Service Date',
  'Service Type',
];

/** Thrown by exportToCsv when no slot in the given services has a song. */
export class NoSongsScheduledError extends Error {
  constructor() {
    super('No songs are scheduled to export.');
    this.name = 'NoSongsScheduledError';
    Object.setPrototypeOf(this, NoSongsScheduledError.prototype);
  }
}

@Injectable({ providedIn: 'root' })
export class CsvExportService {
  /** Rows for occupied slots, ordered by date, then input order, then category and slot order. */
  buildExportRows(services: ServiceViewModel[]): ExportRow[] {
    // Array.prototype.sort is stable, so services sharing a date keep input order.
    const sorted = [...services].sort((a, b) =>
      a.serviceDate < b.serviceDate ? -1 : a.serviceDate > b.serviceDate ? 1 : 0
    );

    const rows: ExportRow[] = [];
    for (const service of sorted) {
      for (const group of service.slotGroups) {
        for (const slot of group.slots) {
          if (slot.songId === null || !slot.song) {
            continue;
          }
          const song = slot.song;
          rows.push({
            slotType: slot.slotTemplate.category,
            slotNumber: getSlotLabel(slot.slotTemplate.slotKey),
            hymnNumber: song.number,
            hymnName: song.name && song.name.trim() !== '' ? song.name : '',
            translation: song.translationOf?.number ?? '',
            serviceDate: service.serviceDate,
            serviceType: service.serviceType,
          });
        }
      }
    }
    return rows;
  }

  /** "schedule-YYYY-MM.csv" for the displayed month. */
  buildExportFileName(month: moment.Moment): string {
    return `schedule-${month.format('YYYY-MM')}.csv`;
  }

  exportToCsv(
    services: ServiceViewModel[],
    month: moment.Moment
  ): { fileName: string; rowCount: number } {
    const rows = this.buildExportRows(services);
    if (rows.length === 0) {
      throw new NoSongsScheduledError();
    }

    const records = rows.map((r) => [
      r.slotType,
      r.slotNumber,
      r.hymnNumber,
      r.hymnName,
      r.translation,
      r.serviceDate,
      r.serviceType,
    ]);
    const csv = UTF8_BOM + encodeCsv([HEADER_ROW, ...records]);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const fileName = this.buildExportFileName(month);
    this.triggerDownload(blob, fileName);
    return { fileName, rowCount: rows.length };
  }

  private triggerDownload(blob: Blob, fileName: string): void {
    const url = URL.createObjectURL(blob);
    try {
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = fileName;
      document.body.appendChild(anchor);
      anchor.click();
      document.body.removeChild(anchor);
    } finally {
      URL.revokeObjectURL(url);
    }
  }
}
