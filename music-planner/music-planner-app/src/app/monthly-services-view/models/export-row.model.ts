export interface ExportRow {
  slotType: 'orchestra' | 'choir' | 'congregation';
  /** On-screen slot label, e.g. "Opening Hymn" or "3". */
  slotNumber: string;
  hymnNumber: string;
  /** Empty string when the song has no name. */
  hymnName: string;
  /** Translated hymn number; empty string when there is no translation. */
  translation: string;
  /** YYYY-MM-DD */
  serviceDate: string;
  serviceType: string;
}
