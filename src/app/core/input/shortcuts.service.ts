import { OverlayContainer } from '@angular/cdk/overlay';
import { computed, DestroyRef, effect, inject, Service, signal } from '@angular/core';
import { ThemeService } from '../theme/theme.service';
import { DashboardService } from '../dashboard/dashboard.service';
import { SidebarsService } from '../ui/sidebars.service';
import { ScreenService } from '../platform/screen.service';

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

/** The part of the `CloseWatcher` API that KIP uses. TypeScript does not describe it yet. */
interface CloseWatcher {
  onclose: (() => void) | null;
  destroy(): void;
}
type CloseWatcherConstructor = new () => CloseWatcher;

/** Dialogs, menus and bottom sheets put one between them and what is under them, and close when it is tapped. */
const BACKDROP = '.cdk-overlay-backdrop';

/** Where Ctrl and the arrows move the cursor by word or by paragraph. */
const TEXT_FIELDS = 'textarea, [contenteditable], input:not([type=range], [type=checkbox], [type=radio])';

/**
 * The keyboard shortcuts of the app, and the close requests. A shortcut only says which action a key asks for, and
 * where. Whether the action is allowed at that time is up to the service that does it.
 *
 * A close request is the back gesture or button of Android, or Escape on a computer. It closes what is in front: the
 * dialog or menu, else the side bar. With nothing open, it does what the browser does without KIP. Browsers without
 * `CloseWatcher` (Safari) keep their own behaviour.
 *
 * It listens from its creation: `AppComponent` injects it. A page in an iframe has its own key events: what listens to
 * them gives them to `handle()`.
 */
@Service({ autoProvided: false })
export class ShortcutsService {
  private readonly sidebars = inject(SidebarsService);
  private readonly dashboard = inject(DashboardService);
  private readonly themeService = inject(ThemeService);
  private readonly screen = inject(ScreenService);
  private readonly overlays = inject(OverlayContainer);

  private readonly shortcuts: readonly Shortcut[] = [
    { key: 'arrowleft', scope: 'anywhere', run: () => this.sidebars.toggleActions() },
    { key: 'arrowright', scope: 'anywhere', run: () => this.sidebars.toggleNotifications() },
    { key: 'arrowup', scope: 'dashboard', run: () => this.dashboard.navigateToNextDashboard() },
    { key: 'arrowdown', scope: 'dashboard', run: () => this.dashboard.navigateToPreviousDashboard() },
    { key: 'e', shift: true, scope: 'dashboard', run: () => this.runFromMenu(() => this.dashboard.setEditMode(true)) },
    { key: 'f', shift: true, scope: 'anywhere', run: () => this.runFromMenu(() => this.screen.toggleFullScreen()) },
    { key: 'n', shift: true, scope: 'anywhere', run: () => this.runFromMenu(() => this.themeService.toggleNightMode()) }
  ];

  constructor() {
    const listeners = new AbortController();
    document.addEventListener('keydown', event => this.handle(event), { signal: listeners.signal });
    inject(DestroyRef).onDestroy(() => listeners.abort());
    this.listenToCloseRequests();
  }

  /**
   * Runs the shortcut of a key, if it has one that works here.
   *
   * @param event A `keydown`, from KIP or from a page in an iframe.
   * @returns Whether KIP took the key. If not, it is for what has the focus.
   */
  public handle(event: KeyboardEvent): boolean {
    if (!event.ctrlKey) return false;
    const key = event.key.toLowerCase();
    const shortcut = this.shortcuts.find(candidate => candidate.key === key && (!candidate.shift || event.shiftKey));
    if (!shortcut || this.movesTextCursor(event)) return false;
    if (shortcut.scope === 'dashboard' && !this.isDashboardInFront()) return false;
    shortcut.run();
    return true;
  }

  private movesTextCursor({ key, target }: KeyboardEvent): boolean {
    // No `instanceof`: an element of an iframe is of the Element class of its own window.
    return key.startsWith('Arrow') && !!(target as Partial<Element> | null)?.closest?.(TEXT_FIELDS);
  }

  /** What keeps the pointer from the dashboard is a backdrop: dialogs and menus have one, toasts do not. */
  private isDashboardInFront(): boolean {
    return this.dashboard.isDashboardPage() && !document.querySelector(BACKDROP);
  }

  /**
   * The browser gives a close request to the newest close watcher. One is kept only while something is open, so that
   * with nothing open, back goes back as usual.
   */
  private listenToCloseRequests(): void {
    const Watcher = (window as Window & { CloseWatcher?: CloseWatcherConstructor }).CloseWatcher;
    if (!Watcher) return;

    const container = this.overlays.getContainerElement();
    const backdrops = signal(0);
    const observer = new MutationObserver(() => backdrops.set(container.querySelectorAll(BACKDROP).length));
    observer.observe(container, { childList: true, subtree: true });
    const isSomethingOpen = computed(() =>
      backdrops() > 0 || this.sidebars.actionsOpen() || this.sidebars.notificationsOpen());

    // After a request, what is still open needs a new watcher: the browser has ended the one that got it.
    const requests = signal(0);
    let watcher: CloseWatcher | null = null;
    const stopWatching = () => {
      watcher?.destroy();
      watcher = null;
    };
    effect(() => {
      requests();
      if (!isSomethingOpen()) stopWatching();
      else if (!watcher) {
        watcher = new Watcher();
        watcher.onclose = () => {
          watcher = null;
          this.closeFront(container);
          requests.update(count => count + 1);
        };
      }
    });
    inject(DestroyRef).onDestroy(() => {
      observer.disconnect();
      stopWatching();
    });
  }

  /** A tap on the backdrop in front closes its dialog or menu, as each of them allows. Under them are the side bars. */
  private closeFront(container: HTMLElement): void {
    const backdrop = Array.from(container.querySelectorAll<HTMLElement>(BACKDROP)).at(-1);
    if (backdrop) backdrop.click();
    else this.sidebars.close();
  }

  /** The action also has a button in the actions side bar, which closes when one is used. */
  private runFromMenu(action: () => void): void {
    this.sidebars.actionsOpen.set(false);
    action();
  }
}
