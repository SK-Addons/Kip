import { Component, inject, output, signal } from '@angular/core';
import { MAT_SNACK_BAR_DATA, MatSnackBarRef } from '@angular/material/snack-bar';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';

export type ToastSeverity = 'error' | 'warning' | 'completed' | 'info' | 'question' | 'disconnected';

export interface ToastSnackbarData {
  message: string;
  action?: string;
  severity: ToastSeverity;
  /** A Cancel button beside the action, which only closes the toast. */
  cancellable?: boolean;
  /** False for no close button, on a toast without an action. */
  closable?: boolean;
}

/** The title of each severity. Its icon is `toast-<severity>`, in `icons.svg`. */
const TITLES: Readonly<Record<ToastSeverity, string>> = {
  error: 'Error',
  warning: 'Warning',
  completed: 'Completed',
  info: 'Information',
  question: 'Question',
  disconnected: 'Connection lost'
};

@Component({
  selector: 'toast-snackbar',
  templateUrl: './toast-snackbar.component.html',
  styleUrl: './toast-snackbar.component.scss',
  imports: [MatButtonModule, MatIconModule]
})
export class ToastSnackbarComponent {
  private readonly ref = inject(MatSnackBarRef<ToastSnackbarComponent>);
  protected readonly data = inject<ToastSnackbarData>(MAT_SNACK_BAR_DATA);
  /** The text shown. `ToastService` changes it in place while the toast stays. */
  public readonly message = signal(this.data.message);
  /** The user closes the toast. Material tells it closed only once its exit animation is over. */
  public readonly closing = output<void>();

  protected readonly closable = !this.data.action && this.data.closable !== false;
  protected readonly title = TITLES[this.data.severity];

  protected onActionClick(): void {
    this.ref.dismissWithAction();
  }

  protected dismiss(): void {
    this.closing.emit();
    this.ref.dismiss();
  }
}
