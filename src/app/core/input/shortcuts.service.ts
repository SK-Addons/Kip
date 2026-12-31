import { OverlayContainer } from '@angular/cdk/overlay';
import { computed, DestroyRef, effect, inject, Service, signal } from '@angular/core';
import { Router } from '@angular/router';
import { ToastService } from '../ui/toast.service';
import { ConfigService } from '../config/config.service';
import { ThemeService } from '../theme/theme.service';
import { DashboardService } from '../dashboard/dashboard.service';
import { DragStateService } from '../dashboard/drag-state.service';
import { SidebarsService } from '../ui/sidebars.service';
import { ScreenService } from '../platform/screen.service';

/** A key that asks for an action. */
interface Shortcut {
  /** `KeyboardEvent.key`, in lower case. */
  key: string;
  /** Works with Ctrl, or needs Shift too. With `ctrl`, Shift makes no difference. The only way over a page in an iframe. */
  combo?: 'ctrl' | 'ctrl+shift';
  /** Also works alone, unless what has the focus uses the key. */
  alone?: true;
  /**
   * Where the key works. A gesture or a button has a place on the screen, a key does not.
   * - `dashboard`: a locked dashboard is shown, with no dialog or menu over it.
   * - `bare-dashboard`: the same, with no side bar over it either.
   * - `edit`: a dashboard is edited, with no dialog, menu or side bar over it, and nothing is dragged.
   * - `page`: a page that is no dashboard is shown, such as Settings, with no dialog, menu or side bar over it.
   * - `anywhere`: on every page, also over a dialog.
   */
  scope: 'dashboard' | 'bare-dashboard' | 'edit' | 'page' | 'anywhere';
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

/** Where the user writes, as the browser knows it: every kind of field, and nothing else. */
const TEXT = ':read-write';

/** The browser's own controls, some of which use the arrows (a slider, radio buttons) without telling. */
const NATIVE_CONTROLS = 'input, select';

/** Lists of choices where a letter goes to a choice: Material does not tell that it takes it. By their ARIA roles. */
const TYPED_LISTS = '[role=combobox], [role=menu]';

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
  private readonly drag = inject(DragStateService);
  private readonly themeService = inject(ThemeService);
  private readonly screen = inject(ScreenService);
  private readonly overlays = inject(OverlayContainer);
  private readonly toast = inject(ToastService);
  private readonly router = inject(Router);
  private told = false;
  /** The letters work alone too: an option, as WCAG asks for (2.1.4), since dictated words can press them. */
  private readonly letters = inject(ConfigService).settings.singleKeyShortcuts;

  private readonly shortcuts: readonly Shortcut[] = [
    { key: 'arrowleft', combo: 'ctrl', alone: true, scope: 'dashboard', run: () => this.sidebars.toggleActions() },
    { key: 'arrowright', combo: 'ctrl', alone: true, scope: 'dashboard', run: () => this.sidebars.toggleAlerts() },
    { key: 'arrowup', combo: 'ctrl', alone: true, scope: 'bare-dashboard', run: () => this.dashboard.navigateToNextDashboard() },
    { key: 'arrowdown', combo: 'ctrl', alone: true, scope: 'bare-dashboard', run: () => this.dashboard.navigateToPreviousDashboard() },
    { key: 'e', combo: 'ctrl+shift', alone: true, scope: 'dashboard', run: () => this.startEdit() },
    { key: 'f', combo: 'ctrl+shift', alone: true, scope: 'anywhere', run: () => this.runFromMenu(() => this.screen.toggleFullScreen()) },
    { key: 'n', combo: 'ctrl+shift', alone: true, scope: 'anywhere', run: () => this.runFromMenu(() => this.themeService.toggleNightMode()) },
    { key: 'a', combo: 'ctrl+shift', alone: true, scope: 'edit', run: () => this.dashboard.requestInEdit('add') },
    { key: 'e', combo: 'ctrl+shift', alone: true, scope: 'edit', run: () => this.dashboard.requestInEdit('save') },
    { key: 'escape', alone: true, scope: 'edit', run: () => this.dashboard.requestInEdit('cancel') },
    { key: 'escape', alone: true, scope: 'page', run: () => this.dashboard.navigateToActive() },
    // As the back button of the page headers. On Settings itself, it goes nowhere.
    { key: 'arrowleft', alone: true, scope: 'page', run: () => void this.router.navigate(['/settings']) }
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
    // The browser sends keys without a name when it fills a form.
    const key = (event.key as string | undefined)?.toLowerCase();
    if (!key) return false;
    this.tellOfChange(key, event);
    const shortcut = this.shortcuts.find(candidate => candidate.key === key && this.isAsked(candidate, event) && this.worksHere(candidate));
    if (!shortcut) return false;
    shortcut.run();
    return true;
  }

  /** Once, to who still uses the combinations of KIP 4 where one key is enough: they may not know. They work all the same. */
  private tellOfChange(key: string, event: KeyboardEvent): void {
    const isArrow = key.startsWith('arrow');
    const isOld = isArrow || (event.shiftKey && this.letters() && ['e', 'f', 'n'].includes(key));
    if (this.told || !event.ctrlKey || !isOld || !(event.target instanceof Node) || this.isIn(event, TEXT)) return;
    this.told = true;
    this.toast.offer('The shortcut keys have changed: one key is now enough.', 'See the keys')
      .onAction().subscribe(() => void this.router.navigate(['/help', 'welcome.md']));
  }

  private isAsked({ key, combo, alone }: Shortcut, event: KeyboardEvent): boolean {
    // With Ctrl, the arrows move the cursor of a text by word or by paragraph.
    if (event.ctrlKey) return !!combo && (combo === 'ctrl' || event.shiftKey) && !(key.startsWith('arrow') && this.isIn(event, TEXT));
    if (!alone || !this.isFree(event)) return false;
    // It writes nothing, and closes what is in front from a field too.
    if (key === 'escape') return true;
    const isLetter = key.length === 1;
    return (isLetter ? this.letters() : !this.isIn(event, NATIVE_CONTROLS)) && !this.isIn(event, `${TEXT}, ${TYPED_LISTS}`);
  }

  /**
   * A key alone can be for something else: a page in an iframe, or a control, a dialog or a panel that has just used it
   * and says so with `preventDefault()`, as Material's do.
   */
  private isFree(event: KeyboardEvent): boolean {
    return event.target instanceof Node && !event.defaultPrevented && !event.repeat && !event.shiftKey && !event.altKey && !event.metaKey;
  }

  private isIn({ target }: KeyboardEvent, selector: string): boolean {
    // No `instanceof`: an element of an iframe is of the Element class of its own window.
    return !!(target as Partial<Element> | null)?.closest?.(selector);
  }

  private worksHere({ scope }: Shortcut): boolean {
    if (scope === 'anywhere') return true;
    // What keeps the pointer from the page is a backdrop: dialogs and menus have one, toasts do not.
    if (this.dashboard.isDashboardPage() === (scope === 'page') || document.querySelector(BACKDROP) || this.drag.isDragging()) return false;
    const underSideBar = this.sidebars.actionsOpen() || this.sidebars.alertsOpen();
    if (underSideBar && scope !== 'dashboard') return false;
    return scope === 'page' || this.dashboard.isEditMode() === (scope === 'edit');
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
      backdrops() > 0 || this.sidebars.actionsOpen() || this.sidebars.alertsOpen());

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

  /** The dashboard is edited with no side bar over it. */
  private startEdit(): void {
    this.sidebars.close();
    this.dashboard.setEditMode(true);
  }

  /** The action also has a button in the actions side bar, which closes when one is used. */
  private runFromMenu(action: () => void): void {
    this.sidebars.actionsOpen.set(false);
    action();
  }
}
