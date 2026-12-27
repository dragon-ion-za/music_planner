import { Component, Inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { MatDialogModule, MAT_DIALOG_DATA } from '@angular/material/dialog';
import { MatButtonModule } from '@angular/material/button';
import { ImportResult, RowIssue } from '../../models/schedule-import.model';

@Component({
  selector: 'app-import-summary-dialog',
  standalone: true,
  imports: [CommonModule, MatDialogModule, MatButtonModule],
  templateUrl: './import-summary-dialog.component.html',
  styleUrl: './import-summary-dialog.component.css',
})
export class ImportSummaryDialogComponent {
  constructor(@Inject(MAT_DIALOG_DATA) public data: ImportResult) {}

  get createdCount(): number {
    return this.data.created;
  }

  get updatedCount(): number {
    return this.data.updated;
  }

  get skippedCount(): number {
    return this.data.skipped.length;
  }

  get failedCount(): number {
    return this.data.failed.length;
  }

  get hasIssues(): boolean {
    return this.skippedCount > 0 || this.failedCount > 0;
  }

  issueLabel(issue: RowIssue): string {
    return issue.serviceDate ?? `Row ${issue.rowNumber}`;
  }

  trackByIssue(_index: number, issue: RowIssue): string {
    return `${issue.rowNumber}:${issue.serviceDate ?? ''}:${issue.message}`;
  }
}
