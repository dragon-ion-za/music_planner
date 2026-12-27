import { CreateServicePayload, UpdateServicePayload } from './service.model';

export type CongregationSlotKey =
  | 'congregationBS'
  | 'congregationOH'
  | 'congregationRP'
  | 'congregationCM1'
  | 'congregationCM2';

export interface ImportRow {
  rowNumber: number; // CSV line, header = 1
  serviceDate: string; // YYYY-MM-DD
  serviceType: string;
  songs: Record<CongregationSlotKey, string | null>; // "E21" or null; no verse field
  festiveDay: string | null; // trimmed, null when empty
}

export interface RowIssue {
  rowNumber: number;
  serviceDate?: string;
  message: string;
}

export type ParseResult =
  | { fileError: string } // missing columns, no data rows
  | { rows: ImportRow[]; rejected: RowIssue[] };

export type ImportOperation =
  | {
      kind: 'create';
      rowNumber: number;
      serviceDate: string;
      payload: CreateServicePayload;
    }
  | {
      kind: 'update';
      rowNumber: number;
      serviceDate: string;
      serviceId: string;
      payload: UpdateServicePayload;
    };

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
  failed: RowIssue[]; // message holds the API error text
  rejected: number;
}
