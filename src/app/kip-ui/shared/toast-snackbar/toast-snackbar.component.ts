import { Component, computed, inject, signal } from '@angular/core';
import { MAT_SNACK_BAR_DATA, MatSnackBarRef } from '@angular/material/snack-bar';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';

export type ToastSeverity = 'message' | 'feedback' | 'issue' | 'problem' | 'confirmation' | 'disconnected';

export interface ToastSnackbarData {
  message: string;
  action?: string;
  severity?: ToastSeverity;
  title?: string;
  /** The action only closes the toast (OK): no Cancel beside it. */
  acknowledgeOnly?: boolean;
  /** False for no close button, on a toast without an action. */
  closable?: boolean;
}

@Component({
  selector: 'toast-snackbar',
  templateUrl: './toast-snackbar.component.html',
  styleUrl: './toast-snackbar.component.scss',
  imports: [MatButtonModule, MatIconModule],
  host: {
    '[class]': 'hostClass()'
  }
})
export class ToastSnackbarComponent {
  private readonly ref = inject(MatSnackBarRef<ToastSnackbarComponent>);
  protected readonly data = inject<ToastSnackbarData>(MAT_SNACK_BAR_DATA);
  /** The text shown. `ToastService` changes it in place while the toast stays. */
  public readonly message = signal(this.data.message);

  protected readonly severity = computed<ToastSeverity>(() => this.data.severity ?? 'message');
  protected readonly hasAction = computed(() => !!this.data.action);
  protected readonly closable = computed(() => !this.hasAction() && this.data.closable !== false);
  protected readonly title = computed(() => this.data.title ?? this.titleForSeverity(this.severity()));
  protected readonly icon = computed(() => this.iconForSeverity(this.severity()));
  protected readonly hostClass = computed(() => `toast-${this.severity()}`);

  protected onActionClick(): void {
    this.ref.dismissWithAction();
  }

  protected dismiss(): void {
    this.ref.dismiss();
  }

  private titleForSeverity(severity: ToastSeverity): string {
    switch (severity) {
      case 'confirmation':
        return 'Completed';
      case 'issue':
        return 'Warning';
      case 'problem':
        return 'Error';
      case 'feedback':
        return 'Information';
      case 'disconnected':
        return 'Connection Lost';
      default:
        return 'Message';
    }
  }

  private iconForSeverity(severity: ToastSeverity): string {
    switch (severity) {
      case 'confirmation':
        return 'list_alt_check';
      case 'issue':
        return 'breaking_news';
      case 'problem':
        return 'problem';
      case 'feedback':
        return 'toast';
      case 'disconnected':
        return 'signal_disconnected';
      default:
        return 'message';
    }
  }
}
