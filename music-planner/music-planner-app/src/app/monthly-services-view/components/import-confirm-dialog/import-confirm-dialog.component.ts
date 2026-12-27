import { Component, Inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { MatDialogModule, MAT_DIALOG_DATA } from '@angular/material/dialog';
import { MatButtonModule } from '@angular/material/button';
import { ImportPreview, RowIssue } from '../../models/schedule-import.model';

@Component({
  selector: 'app-import-confirm-dialog',
  standalone: true,
  imports: [CommonModule, MatDialogModule, MatButtonModule],
  templateUrl: './import-confirm-dialog.component.html',
  styleUrl: './import-confirm-dialog.component.css',
})
export class ImportConfirmDialogComponent {
  constructor(@Inject(MAT_DIALOG_DATA) public data: ImportPreview) {}

  get createCount(): number {
    return this.data.plan.operations.filter(o => o.kind === 'create').length;
  }

  get updateCount(): number {
    return this.data.plan.operations.filter(o => o.kind === 'update').length;
  }

  get skippedCount(): number {
    return this.data.plan.skipped.length;
  }

  get rejectedCount(): number {
    return this.data.rejected.length;
  }

  get hasOperations(): boolean {
    return this.data.plan.operations.length > 0;
  }

  get hasIssues(): boolean {
    return this.skippedCount > 0 || this.rejectedCount > 0;
  }

  trackByIssue(_index: number, issue: RowIssue): string {
    return `${issue.rowNumber}:${issue.message}`;
  }
}
