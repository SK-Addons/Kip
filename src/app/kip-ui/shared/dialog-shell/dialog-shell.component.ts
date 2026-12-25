import { BreakpointObserver, Breakpoints } from '@angular/cdk/layout';
import { NgComponentOutlet } from '@angular/common';
import { Component, computed, inject, Injector, signal, type Signal, type StaticProvider, type Type, viewChild } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatDividerModule } from '@angular/material/divider';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { filter, map, merge } from 'rxjs';

/** What a dialog shows in KIP's dialog shell: a title, and a component for its body with that component's inputs. */
export interface DialogShellData {
  title: string;
  /** An image before the title, such as the icon of an AIS target. */
  iconHref?: string;
  /** The component of the body. */
  content: Type<unknown>;
  /** The inputs of the body's component, by name. */
  inputs?: Record<string, unknown>;
  /** What the body's component injects, for what it needs as soon as it is created. */
  providers?: StaticProvider[];
  /** The label of the main action, such as Save: the shell then shows Cancel and this action. The body is a `DialogShellContent`. */
  action?: string;
  /** Called by the back arrow before the title, which shows only with it: the way to the step before, in the same dialog. */
  back?: () => void;
  /**
   * On a phone, the dialog takes the whole screen (`DialogService` sizes it), and the shell shows a top bar instead of
   * its header and bottom row: ✕ (or ← with `back`), the title, and the main action. Taken from the first step, for
   * the whole dialog.
   */
  fullScreenOnPhone?: boolean;
  /**
   * Asks the user whether to lose the changes of a body that has some, before the dialog closes; settles with true to
   * close. Taken from the first step, for the whole dialog: with it, Escape and the backdrop come to the shell too.
   */
  confirmDiscard?: () => Promise<boolean>;
}


/** A body with a main action: the shell's action button calls `submit()`. */
export interface DialogShellContent {
  submit(): void;
  /** The user changed something: closing the dialog asks first (`DialogShellData.confirmDiscard`). */
  readonly dirty?: Signal<boolean>;
}

/**
 * KIP's dialog shell: a header with the title and a close button, a body that scrolls under it, and, when the dialog
 * has a main action, Cancel and that action at the bottom. The body is a component given by the caller, with its inputs.
 * The close button and Cancel close the dialog with `false`. A dialog of several steps shows the next one in the same
 * panel (`show()`), with a progress bar while it loads (`whileLoading()`).
 *
 * @example
 * dialog.open(DialogShellComponent, { data: { title: 'Target', content: DialogAisTargetComponent, inputs: { track } } });
 */
@Component({
  selector: 'dialog-shell',
  imports: [MatButtonModule, MatDialogModule, MatDividerModule, MatIconModule, MatProgressBarModule, NgComponentOutlet],
  templateUrl: './dialog-shell.component.html',
  styleUrl: './dialog-shell.component.scss',
  host: { '[class.compact]': 'compact()' }
})
export class DialogShellComponent {
  private readonly parent = inject(Injector);
  private readonly dialogRef = inject(MatDialogRef);

  private asking = false;
  private readonly phone = toSignal(inject(BreakpointObserver).observe(Breakpoints.XSmall).pipe(map(state => state.matches)), { initialValue: false });
  protected readonly step = signal(inject<DialogShellData>(MAT_DIALOG_DATA));
  private readonly confirmDiscard = this.step().confirmDiscard;
  private readonly fullScreenOnPhone = !!this.step().fullScreenOnPhone;
  protected readonly injector = computed(() => {
    const { providers } = this.step();
    return providers ? Injector.create({ providers, parent: this.parent }) : undefined;
  });
  protected readonly loading = signal(false);
  /** The phone's top bar instead of the header and the bottom row. */
  protected readonly compact = computed(() => this.fullScreenOnPhone && this.phone());

  constructor() {
    // Escape and the backdrop come here, to ask first as ✕ does, when there is a question to ask.
    if (this.confirmDiscard) {
      this.dialogRef.disableClose = true;
      merge(this.dialogRef.backdropClick(), this.dialogRef.keydownEvents().pipe(filter(event => event.key === 'Escape')))
        .pipe(takeUntilDestroyed())
        .subscribe(() => this.close());
    }
  }
  private readonly outlet = viewChild(NgComponentOutlet);
  private readonly content = computed(() => {
    this.step();
    return this.outlet()?.componentInstance as DialogShellContent | undefined;
  });

  /**
   * Shows another step in the same dialog: its title, body and action replace those of the step before.
   *
   * @param step What the step shows.
   * @example shell.show({ title: 'New Numeric', content: WidgetOptionsFormComponent, providers, action: 'Add', back });
   */
  public show(step: DialogShellData): void {
    this.step.set(step);
  }

  /**
   * Shows a progress bar under the header while some work runs, such as loading the code of the next step.
   *
   * @param work The work.
   * @returns Its result.
   * @example const component = await shell.whileLoading(widgets.getComponentType(selector));
   */
  public async whileLoading<T>(work: Promise<T>): Promise<T> {
    this.loading.set(true);
    try {
      return await work;
    } finally {
      this.loading.set(false);
    }
  }

  protected submit(): void {
    this.content()?.submit();
  }

  /** The first button of the phone's top bar: back to the step before, or close as canceled. */
  protected lead(): void {
    if (this.step().back) this.goBack();
    else this.close();
  }

  /** Back to the step before: a body with changes asks first, as closing does. */
  protected goBack(): void {
    const { back } = this.step();
    this.leave(() => back?.());
  }

  /**
   * Closes the dialog as canceled: from ✕, Cancel, Escape or the backdrop. A body with changes asks first, when the
   * opener gave the question; so does the back arrow.
   */
  protected close(): void {
    this.leave(() => this.dialogRef.close(false));
  }

  /** Leaves the step: at once without changes, else once the user discards them. */
  private leave(then: () => void): void {
    if (this.asking) return;
    if (!this.content()?.dirty?.() || !this.confirmDiscard) {
      then();
      return;
    }
    this.asking = true;
    void this.confirmDiscard()
      .then(discard => { if (discard) then(); })
      .finally(() => { this.asking = false; });
  }
}
