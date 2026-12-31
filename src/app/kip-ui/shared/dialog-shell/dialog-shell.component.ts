import { InteractivityChecker } from '@angular/cdk/a11y';
import { BreakpointObserver, Breakpoints } from '@angular/cdk/layout';
import { NgComponentOutlet, NgTemplateOutlet } from '@angular/common';
import { afterNextRender, Component, computed, ElementRef, inject, Injector, signal, type Signal, type StaticProvider, type Type, viewChild } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatDividerModule } from '@angular/material/divider';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { map } from 'rxjs';
import { InputInUseService } from '../../../core/input/input-in-use.service';

/** What can take the focus in a body. */
const CONTROLS = 'input, textarea, select, button, a[href], [tabindex]';

/** What a dialog shows in KIP's dialog shell: a title, and a component for its body with that component's inputs. */
export interface DialogShellData {
  title: string;
  /** What the dialog is about, before its title and a middle dot ("Depth · Options"): cut first when the bar is short. */
  subject?: string;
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
  /** The main action takes the focus when the dialog opens, rather than the body (CF-S2: a question, such as Delete). */
  focusAction?: boolean;
  /** No Cancel: the main action only, for a dialog that only tells, such as OK. */
  noCancel?: boolean;
  /** Called by the back arrow before the title, which shows only with it: the way to the step before, in the same dialog. */
  back?: () => void;
  /**
   * On a phone, the dialog takes the whole screen (`DialogService` sizes it), and the shell shows a top bar instead of
   * its header and bottom row: ✕ (or ← with `back`), the title, and the main action. Taken from the first step, for
   * the whole dialog.
   */
  fullScreenOnPhone?: boolean;
}

/** A body with a main action: the shell's action button calls `submit()`. */
export interface DialogShellContent {
  submit(): void;
  /** Whether the main action can be sent now: it is greyed while it cannot. Always, without it. */
  canSubmit?: Signal<boolean>;
  /** A second action, between Cancel and the main one, such as Replace. */
  alternative?(): void;
  /** The main action's label as it is now, when it changes with the body (Upload, Keep both). */
  actionLabel?: Signal<string>;
  /** The second action's label as it is now; none hides it. */
  alternativeLabel?: Signal<string | null>;
}

/**
 * KIP's dialog shell: a header with the title and a close button, a body that scrolls under it, and, when the dialog
 * has a main action, Cancel and that action at the bottom. The body is a component given by the caller, with its inputs.
 * The close button and Cancel close the dialog with `false`. A dialog of several steps shows the next one in the same
 * panel (`show()`), with a progress bar while it loads (`whileLoading()`). The focus starts in the body, not on the close
 * button: on what the body marks `cdkFocusInitial`, else on its first control.
 *
 * @example
 * dialog.open(DialogShellComponent, { data: { title: 'Target', content: DialogAisTargetComponent, inputs: { track } } });
 */
@Component({
  selector: 'dialog-shell',
  imports: [MatButtonModule, MatDialogModule, MatDividerModule, MatIconModule, MatProgressBarModule, NgComponentOutlet, NgTemplateOutlet],
  templateUrl: './dialog-shell.component.html',
  styleUrl: './dialog-shell.component.scss',
  host: { '[class.compact]': 'compact()' }
})
export class DialogShellComponent {
  private readonly parent = inject(Injector);
  private readonly dialogRef = inject(MatDialogRef);

  private readonly phone = toSignal(inject(BreakpointObserver).observe(Breakpoints.XSmall).pipe(map(state => state.matches)), { initialValue: false });
  protected readonly step = signal(inject<DialogShellData>(MAT_DIALOG_DATA));
  private readonly fullScreenOnPhone = !!this.step().fullScreenOnPhone;
  protected readonly injector = computed(() => {
    const { providers } = this.step();
    return providers ? Injector.create({ providers, parent: this.parent }) : undefined;
  });
  protected readonly loading = signal(false);
  /** The phone's top bar instead of the header and the bottom row. */
  protected readonly compact = computed(() => this.fullScreenOnPhone && this.phone());

  private readonly outlet = viewChild(NgComponentOutlet);
  private readonly bodyHost = viewChild.required<string, ElementRef<HTMLElement>>('bodyHost', { read: ElementRef });
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly checker = inject(InteractivityChecker);
  private readonly input = inject(InputInUseService);

  constructor() {
    // Before the dialog has finished opening: Material then gives the focus to what is marked.
    afterNextRender(() => this.markMain());
  }

  /** Marks where the focus starts in the body, for Material too: what the body marked itself, else its first control. */
  private markMain(): HTMLElement | undefined {
    if (this.step().focusAction) return undefined;
    const body = this.bodyHost().nativeElement;
    const main = body.querySelector<HTMLElement>('[cdkFocusInitial]')
      ?? Array.from(body.querySelectorAll<HTMLElement>(CONTROLS)).find(control => this.checker.isFocusable(control) && this.checker.isTabbable(control));
    main?.setAttribute('cdkFocusInitial', '');
    return main;
  }

  /**
   * Shows another step in the same dialog: its title, body and action replace those of the step before.
   *
   * @param step What the step shows.
   * @example shell.show({ title: 'New Numeric', content: WidgetOptionsFormComponent, providers, action: 'Add', back });
   */
  public show(step: DialogShellData): void {
    this.step.set(step);
    // What had the focus went with the step before: without this, it would leave the dialog.
    afterNextRender(() => {
      const main = this.markMain();
      const target = this.input.isTouch() ? undefined : main;
      (target ?? this.host.closest<HTMLElement>('mat-dialog-container'))?.focus();
    }, { injector: this.parent });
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

  private body(): DialogShellContent | undefined {
    return this.outlet()?.componentInstance as DialogShellContent | undefined;
  }

  /** Whether the main action can be sent now. */
  protected readonly canSubmit = computed(() => this.body()?.canSubmit?.() ?? true);
  protected readonly actionLabel = computed(() => this.body()?.actionLabel?.() ?? this.step().action);
  protected readonly alternativeLabel = computed(() => this.body()?.alternativeLabel?.() ?? null);

  protected submit(): void {
    if (this.canSubmit()) this.body()?.submit();
  }

  protected alternative(): void {
    this.body()?.alternative?.();
  }

  /** The first button of the phone's top bar: back to the step before, or close as canceled. */
  protected lead(): void {
    if (this.step().back) this.goBack();
    else this.close();
  }

  /** Back to the step before. */
  protected goBack(): void {
    this.step().back?.();
  }

  /** Closes the dialog as canceled: from ✕ or Cancel. */
  protected close(): void {
    this.dialogRef.close(false);
  }
}
