import { DestroyRef, inject, Service } from '@angular/core';
import { AppService } from './app-service';
import { DashboardService } from './dashboard.service';
import { SidebarsService } from './sidebars.service';
import { uiEventService } from './uiEvent.service';

/** A key that asks for an action, always with Ctrl. */
interface Shortcut {
  /** `KeyboardEvent.key`, in lower case. */
  key: string;
  /** Needs Shift too. Without it, Shift makes no difference. */
  shift?: true;
  /**
   * Where the key works. A gesture or a button has a place on the screen, a key does not.
   * - `dashboard`: a dashboard is shown, with no dialog or menu over it.
   * - `anywhere`: on every page, also over a dialog.
   */
  scope: 'dashboard' | 'anywhere';
  run: () => void;
}

/** Where Ctrl and the arrows move the cursor by word or by paragraph. */
const TEXT_FIELDS = 'textarea, [contenteditable], input:not([type=range], [type=checkbox], [type=radio])';

/**
 * The keyboard shortcuts of the app. A shortcut only says which action a key asks for, and where. Whether the action
 * is allowed at that time is up to the service that does it.
 *
 * It listens from its creation: `AppComponent` injects it.
 */
@Service()
export class ShortcutsService {
  private readonly sidebars = inject(SidebarsService);
  private readonly dashboard = inject(DashboardService);
  private readonly app = inject(AppService);
  private readonly uiEvent = inject(uiEventService);

  private readonly shortcuts: readonly Shortcut[] = [
    { key: 'arrowleft', scope: 'anywhere', run: () => this.sidebars.toggleActions() },
    { key: 'arrowright', scope: 'anywhere', run: () => this.sidebars.toggleNotifications() },
    { key: 'arrowup', scope: 'dashboard', run: () => this.dashboard.navigateToNextDashboard() },
    { key: 'arrowdown', scope: 'dashboard', run: () => this.dashboard.navigateToPreviousDashboard() },
    { key: 'e', shift: true, scope: 'dashboard', run: () => this.runFromMenu(() => this.dashboard.setEditMode(true)) },
    { key: 'f', shift: true, scope: 'anywhere', run: () => this.runFromMenu(() => this.uiEvent.toggleFullScreen()) },
    { key: 'n', shift: true, scope: 'anywhere', run: () => this.runFromMenu(() => this.app.toggleNightMode()) }
  ];

  constructor() {
    const listeners = new AbortController();
    document.addEventListener('keydown', this.onKeydown, { signal: listeners.signal });
    inject(DestroyRef).onDestroy(() => listeners.abort());
  }

  private readonly onKeydown = (event: KeyboardEvent): void => {
    if (!event.ctrlKey) return;
    const key = event.key.toLowerCase();
    const shortcut = this.shortcuts.find(candidate => candidate.key === key && (!candidate.shift || event.shiftKey));
    if (!shortcut || this.movesTextCursor(event)) return;
    if (shortcut.scope === 'dashboard' && !this.isDashboardInFront()) return;
    shortcut.run();
  };

  private movesTextCursor({ key, target }: KeyboardEvent): boolean {
    return key.startsWith('Arrow') && target instanceof Element && !!target.closest(TEXT_FIELDS);
  }

  /** What keeps the pointer from the dashboard is a backdrop: dialogs and menus have one, toasts do not. */
  private isDashboardInFront(): boolean {
    return this.dashboard.isDashboardPage() && !document.querySelector('.cdk-overlay-backdrop');
  }

  /** The action also has a button in the actions side bar, which closes when one is used. */
  private runFromMenu(action: () => void): void {
    this.sidebars.actionsOpen.set(false);
    action();
  }
}
