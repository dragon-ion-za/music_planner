import moment from 'moment';

import { ServiceSlotViewModel, ServiceViewModel } from '../models/service.model';
import { CsvExportService, NoSongsScheduledError } from './csv-export.service';

function makeSlot(slotKey: string, withSong: boolean): ServiceSlotViewModel {
  return {
    id: `slot-${slotKey}`,
    serviceId: 'svc-1',
    slotTemplateId: `tpl-${slotKey}`,
    songId: withSong ? 'song-1' : null,
    slotTemplate: { slotKey, category: 'orchestra', displayOrder: 1 },
    song: withSong ? { number: 'E7', hymnal: 'E', name: 'Hymn' } : null,
    canonicalNumber: 'E7',
    slotLabel: '1',
    hymnDisplayText: null,
  };
}

function makeService(withSong: boolean): ServiceViewModel {
  const slots = [makeSlot('orchestra1', withSong)];
  return {
    id: 'svc-1',
    congregationId: 'c-1',
    serviceDate: '2025-03-02',
    serviceType: 'Sunday AM',
    serviceSlots: slots,
    slotGroups: [{ category: 'orchestra', slots }],
  };
}

describe('CsvExportService', () => {
  let service: CsvExportService;
  let downloadSpy: jasmine.Spy;

  beforeEach(() => {
    service = new CsvExportService();
    downloadSpy = spyOn<any>(service, 'triggerDownload');
  });

  async function exportedText(): Promise<string> {
    service.exportToCsv([makeService(true)], moment('2025-03-01'));
    const blob: Blob = downloadSpy.calls.mostRecent().args[0];
    return await blob.text();
  }

  it('writes the seven expected column names as the header row', async () => {
    const text = await exportedText();
    expect(text.split('\r\n')[0].split(',')).toEqual([
      'Slot Type',
      'Slot Number',
      'Hymn Number',
      'Hymn Name',
      'Translation',
      'Service Date',
      'Service Type',
    ]);
  });

  it('starts the encoded output with the UTF-8 BOM', async () => {
    service.exportToCsv([makeService(true)], moment('2025-03-01'));
    const blob: Blob = downloadSpy.calls.mostRecent().args[0];
    const bytes = new Uint8Array(await blob.arrayBuffer());
    expect(Array.from(bytes.slice(0, 3))).toEqual([0xef, 0xbb, 0xbf]);
  });

  it('builds schedule-2025-03.csv for March 2025', () => {
    expect(service.buildExportFileName(moment('2025-03-15'))).toBe('schedule-2025-03.csv');
  });

  it('throws NoSongsScheduledError and does not download when no slot has a song', () => {
    expect(() => service.exportToCsv([makeService(false)], moment('2025-03-01'))).toThrowError(
      NoSongsScheduledError
    );
    expect(downloadSpy).not.toHaveBeenCalled();
  });
});
