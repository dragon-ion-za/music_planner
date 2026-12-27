import { Injectable } from '@angular/core';
import { Observable, defer, from, of, throwError } from 'rxjs';
import { catchError, concatMap, map, switchMap, toArray } from 'rxjs/operators';
import {
  ImportOperation,
  ImportPlan,
  ImportPreview,
  ImportResult,
  RowIssue,
} from '../models/schedule-import.model';
import { Service } from '../models/service.model';
import { ServicesApiService } from './services-api.service';
import { dateRange, parseScheduleCsv, planImport } from './schedule-import.util';
import repertoireData from '../../../assets/repertoire.json';

/** Raised when the file as a whole cannot be imported (unreadable, missing columns, no services). */
export class ScheduleImportFileError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ScheduleImportFileError';
    Object.setPrototypeOf(this, ScheduleImportFileError.prototype);
  }
}

type Outcome =
  | { ok: true; kind: 'create' | 'update' }
  | { ok: false; issue: RowIssue };

@Injectable({ providedIn: 'root' })
export class ScheduleImportService {
  private readonly knownSongs: ReadonlySet<string> = new Set(
    ((repertoireData as any).songs as { number: string }[]).map((s) => s.number)
  );

  constructor(private api: ServicesApiService) {}

  /** Reads the file as UTF-8 text. Rejects when the file cannot be read. */
  readFile(file: File): Promise<string> {
    return new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result ?? ''));
      reader.onerror = () => reject(reader.error ?? new Error('The file could not be read.'));
      reader.readAsText(file, 'UTF-8');
    });
  }

  /** Reads, parses, loads existing services for the file's date range and plans the import. */
  prepare(file: File): Observable<ImportPreview> {
    return defer(() => from(this.readFile(file))).pipe(
      catchError(() => throwError(() => new ScheduleImportFileError('The file could not be read.'))),
      switchMap((text) => {
        const parsed = parseScheduleCsv(text);
        if ('fileError' in parsed) {
          return throwError(() => new ScheduleImportFileError(parsed.fileError));
        }
        const range = dateRange(parsed.rows);
        if (!range) {
          return of<ImportPreview>({
            plan: { operations: [], skipped: [] },
            rejected: parsed.rejected,
          });
        }
        return this.api.getServices(range.from, range.to).pipe(
          map((existing: Service[]): ImportPreview => ({
            plan: planImport(parsed.rows, existing, this.knownSongs),
            rejected: parsed.rejected,
          }))
        );
      })
    );
  }

  /** Runs the operations one at a time in order. A failed row does not stop later rows. */
  apply(plan: ImportPlan, rejectedCount = 0): Observable<ImportResult> {
    return from(plan.operations).pipe(
      concatMap((op) =>
        this.call(op).pipe(
          map((): Outcome => ({ ok: true, kind: op.kind })),
          catchError((err) =>
            of<Outcome>({
              ok: false,
              issue: {
                rowNumber: op.rowNumber,
                serviceDate: op.serviceDate,
                message: this.errorText(err),
              },
            })
          )
        )
      ),
      toArray(),
      map((outcomes): ImportResult => {
        let created = 0;
        let updated = 0;
        const failed: RowIssue[] = [];
        for (const o of outcomes) {
          if (!o.ok) {
            failed.push(o.issue);
          } else if (o.kind === 'create') {
            created++;
          } else {
            updated++;
          }
        }
        return { created, updated, skipped: [...plan.skipped], failed, rejected: rejectedCount };
      })
    );
  }

  private call(op: ImportOperation): Observable<Service> {
    return op.kind === 'create'
      ? this.api.createService(op.payload)
      : this.api.updateService(op.serviceId, op.payload);
  }

  private errorText(err: any): string {
    const body = err?.error;
    if (typeof body === 'string' && body) return body;
    return body?.message ?? body?.error ?? err?.message ?? 'Request failed';
  }
}
