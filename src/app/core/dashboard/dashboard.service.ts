import { DestroyRef, effect, inject, signal, untracked, Service } from '@angular/core';
import { ActivatedRouteSnapshot, NavigationEnd, Router } from '@angular/router';
import { NgGridStackWidget } from 'gridstack/dist/angular';
import { Subject, distinctUntilChanged, filter, map, shareReplay, skip, take } from 'rxjs';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import cloneDeep from 'lodash-es/cloneDeep';
import { ConfigService } from '../config/config.service';
import { DEFAULT_DASHBOARD_ICON, emptyDashboard, withNewWidgetIds } from '../config/config-dashboards';

export interface Dashboard {
  id: string
  name?: string;
  icon?: string;
  collapseSplitShell?: boolean;
  configuration?: NgGridStackWidget[] | [];
}

export type widgetOperation =
  | { id: string; operation: 'delete' | 'duplicate' | 'copy' | 'cut' }
  | { id: string; operation: 'add' | 'paste'; point: TGroupPlace };

/**
 * Where a widget goes in a group: at a press, in pixels from the top left corner of the window, or, from the keyboard,
 * wherever there is room.
 */
export type TGroupPlace = { x: number; y: number } | 'anywhere';

/** What a key asks of the edit in progress. */
export type TEditRequest = 'add' | 'save' | 'cancel';

/** Marks a navigation, for `lastCycle`. The router keeps it through a redirect. */
const CYCLE = 'cycle-dashboards';

@Service({ autoProvided: false })
export class DashboardService {
  private readonly _config = inject(ConfigService);
  private readonly _router = inject(Router);
  private readonly _destroyRef = inject(DestroyRef);
  /** The saved dashboards (`ConfigService`). They change only through this service's methods. */
  public readonly dashboards = this._config.dashboards;
  public readonly activeDashboard = signal<number | null>(null);
  private readonly _widgetAction = new Subject<widgetOperation>();
  public widgetAction$ = this._widgetAction.asObservable();
  private readonly _editRequest = new Subject<TEditRequest>();
  /** What the keyboard asks of the edit in progress: the dashboard shown does it. */
  public readonly editRequest$ = this._editRequest.asObservable();
  /** The active dashboard is being edited. Its widgets take no input: see `WidgetHost2Component`. */
  public isEditMode = signal<boolean>(false);
  /**
   * While a dashboard is edited: its widgets as the grid has them, not saved yet. Their datasets record from now
   * (`WidgetDatasetOrchestratorService`). Null outside an edit.
   */
  public readonly draft = signal<{ id: string; widgets: NgGridStackWidget[] } | null>(null);
  /** Counts the changes of the edited widgets that the grid does not tell (options saved): the draft follows. */
  public readonly draftChanged = signal(0);
  public widgetClipboard = signal<NgGridStackWidget | null>(null);
  /** The page shows a dashboard, alone or next to the Chartplotter. False until the first page is open. */
  public readonly isDashboardPage = toSignal(
    this._router.events.pipe(filter(event => event instanceof NavigationEnd), map(() => this.isDashboardUrl())),
    { initialValue: this._router.navigated && this.isDashboardUrl() }
  );
  /**
   * The user came to the page shown by going to the next or previous dashboard (a swipe, or its keyboard shortcut): an id,
   * new for each one. Null when the page was opened in any other way.
   */
  public readonly lastCycle = toSignal(
    this._router.events.pipe(
      filter(event => event instanceof NavigationEnd),
      map(() => {
        const navigation = this._router.currentNavigation();
        return navigation?.extras.info === CYCLE ? navigation.id : null;
      })
    ),
    { initialValue: null }
  );

  public readonly layoutEditSaved = signal<number>(0);
  public readonly layoutEditCanceled = signal<number>(0);

  constructor() {
    // Best-effort immediate init.
    // If the Router has already completed initial navigation, the snapshot has the param.
    // If not, we avoid defaulting to 0 prematurely and wait for the first NavigationEnd.
    this.applyDashboardParam(this.getRouteParam('id'), false);

    const navEnd$ = this._router.events.pipe(
      filter((e): e is NavigationEnd => e instanceof NavigationEnd),
      shareReplay({ bufferSize: 1, refCount: true }),
      takeUntilDestroyed(this._destroyRef)
    );

    // Initialize active dashboard after the first navigation completes.
    navEnd$
      .pipe(
        take(1),
        map(() => this.getRouteParam('id'))
      )
      .subscribe(raw => this.applyDashboardParam(raw, true));

    // Update active dashboard on subsequent URL changes.
    navEnd$
      .pipe(
        skip(1),
        map(() => this.getRouteParam('id')),
        distinctUntilChanged()
      )
      .subscribe(raw => this.applyDashboardParam(raw, false));

    // Fewer dashboards (one deleted, or another configuration): the active one stays within the list.
    effect(() => {
      const count = this.dashboards().length;
      untracked(() => {
        const active = this.activeDashboard();
        if (active !== null && active >= count) this.activeDashboard.set(Math.max(0, count - 1));
      });
    });
  }

  private isDashboardUrl(): boolean {
    const [firstSegment] = this._router.url.slice(1).split(/[/?#]/);
    return ['', 'dashboard', 'chartplotter'].includes(firstSegment);
  }

  private getRouteParam(paramName: string): string | null {
    let route: ActivatedRouteSnapshot | null = this._router.routerState.snapshot.root;
    while (route) {
      if (route.paramMap.has(paramName)) return route.paramMap.get(paramName);
      route = route.firstChild ?? null;
    }
    return null;
  }

  private applyDashboardParam(raw: string | null, defaultToZero: boolean): void {
    if (raw === null || raw === '') {
      if (defaultToZero) this.setActiveDashboardIndex(0);
      return;
    }

    const parsed = Number(raw);
    if (Number.isNaN(parsed)) {
      if (defaultToZero) this.setActiveDashboardIndex(0);
      return;
    }

    this.setActiveDashboardIndex(parsed);
  }

  /**
   * Sets the active dashboard index in the service.
   * This only updates the internal state and does NOT trigger navigation or URL changes.
   * @param itemIndex The index of the dashboard to activate.
   */
  public setActiveDashboardIndex(itemIndex: number): void {
    if (itemIndex === this.activeDashboard()) return;
    // No change if the same dashboard is selected to prevent unnecessary cascading updates

    if (itemIndex >= 0 && itemIndex < this.dashboards().length) {
      this.activeDashboard.set(itemIndex);
    } else {
      console.error(`[Dashboard Service] Invalid dashboard ID: ${itemIndex}`);
    }
  }

  /**
   * Adds a new dashboard at the end.
   *
   * collapseSplitShell: when the split shell is on, true keeps the Freeboard panel collapsed and locked on this
   * dashboard; false keeps the panel as the user left it.
   *
   * @param name  Display name of the dashboard.
   * @param configuration Initial Gridstack widget configuration (empty array for blank).
   * @param icon Optional icon key (defaults to 'dashboard-dashboard').
   * @param collapseSplitShell Optional per-dashboard forced shell collapse flag (defaults to false).
   * @returns Index (0-based) of the newly inserted dashboard.
   */
  public add(name: string, configuration: NgGridStackWidget[], icon?: string, collapseSplitShell?: boolean): number {
    this._config.addDashboard({ ...emptyDashboard(name, { icon, collapseSplitShell }), configuration });
    return this.dashboards().length - 1;
  }

  /**
   * Changes a dashboard's name, icon and split shell flag (see `add`). Its id and widgets stay.
   *
   * @param id The dashboard.
   * @param name New display name.
   * @param icon New icon key (fallback to 'dashboard-dashboard').
   * @param collapseSplitShell Per-dashboard forced collapse flag.
   */
  public update(id: string, name: string, icon: string, collapseSplitShell: boolean): void {
    this._config.updateDashboard(id, { name, icon: icon || DEFAULT_DASHBOARD_ICON, collapseSplitShell: collapseSplitShell ?? false });
  }

  /**
   * Deletes a dashboard; the datasets of its widgets stop with it. The last dashboard is replaced by an empty one.
   * The active dashboard stays the same one, unless it is the one deleted.
   * @param id The dashboard.
   */
  public delete(id: string): void {
    this.keepActive(() => this._config.removeDashboard(id));
  }

  /**
   * Duplicates a dashboard at the end of the list. Every widget of the copy, group children included, gets a new
   * id: datasets and history series follow widget ids, so the copy shares none with its original.
   *
   * @param id The dashboard to duplicate.
   * @param newName Display name for the duplicated dashboard.
   * @param newIcon Optional icon key (defaults to 'dashboard-dashboard' if falsy).
   * @param collapseSplitShell Per-dashboard forced Freeboard panel collapse flag for the duplicate (see `add`).
   * @returns The new dashboard's index, or -1 when the dashboard is gone.
   */
  public duplicate(id: string, newName: string, newIcon: string, collapseSplitShell: boolean): number {
    const original = this.dashboards().find(dashboard => dashboard.id === id);
    if (!original) return -1;
    return this.add(newName, withNewWidgetIds(original.configuration ?? []), newIcon, collapseSplitShell);
  }

  /**
   * Moves a dashboard to another position. The active dashboard stays the same one.
   *
   * @param from Its position now.
   * @param to Its new position.
   * @example dashboard.move(event.previousIndex, event.currentIndex);
   */
  public move(from: number, to: number): void {
    const moved = this.dashboards()[from];
    if (!moved) return;
    this.keepActive(() => this._config.moveDashboard(moved.id, to));
  }

  /** Makes a change that moves dashboards in the list, and follows the active one to its new position. */
  private keepActive(change: () => void): void {
    const active = this.dashboards()[this.activeDashboard() ?? -1]?.id;
    change();
    const index = this.dashboards().findIndex(dashboard => dashboard.id === active);
    if (index >= 0) this.activeDashboard.set(index);
  }

  /**
   * Saves the widgets of a dashboard, as one edit. Nothing is saved when they are the same, or the dashboard is gone.
   * @param id The dashboard.
   * @param configuration The new widget configuration array.
   */
  public saveLayout(id: string, configuration: NgGridStackWidget[]): void {
    this._config.saveLayout(id, cloneDeep(configuration ?? []));
  }

  /**
   * Navigates the router to the currently active dashboard, or to the first one when none is active yet
   * (KIP was opened or reloaded on another page).
   * This updates the browser URL and triggers Angular routing.
   */
  public navigateToActive(): void {
    this._router.navigate(['/dashboard', this.activeDashboard() ?? 0]);
  }

  /**
   * Opens the first dashboard, whatever the page shown.
   *
   * @example this.dashboard.openFirst(); // the whole configuration was replaced
   */
  public openFirst(): void {
    this.activeDashboard.set(0);
    this.navigateToActive();
  }

  /**
   * Navigates the router to the dashboard at the specified index.
   * This updates the browser URL and triggers Angular routing.
   * @param itemIndex The index of the dashboard to navigate to.
   */
  public navigateTo(itemIndex: number): void {
    if (itemIndex >= 0 && itemIndex < this.dashboards().length) {
      this._router.navigate(['/dashboard', itemIndex]);
    } else {
      console.error(`[Dashboard Service] Invalid dashboard ID: ${itemIndex}`);
    }
  }

  /**
   * Navigates to the next dashboard in the list.
   * If the current dashboard is the first one, wraps around to the last dashboard. Does nothing in edit mode.
   * This updates the browser URL and triggers Angular routing.
   */
  public navigateToNextDashboard(): void {
    this.cycle(-1);
  }

  /**
   * Navigates to the previous dashboard in the list.
   * If the current dashboard is the last one, wraps around to the first dashboard. Does nothing in edit mode.
   * This updates the browser URL and triggers Angular routing.
   */
  public navigateToPreviousDashboard(): void {
    this.cycle(1);
  }

  private cycle(step: 1 | -1): void {
    const count = this.dashboards().length;
    if (this.isEditMode() || !count) return;
    const next = ((this.activeDashboard() ?? 0) + step + count) % count;
    this._router.navigate(['/dashboard', next], { info: CYCLE });
  }

  /**
   * Emits a widget delete operation for the widget with the given ID.
   * @param id The widget ID to delete.
   */
  public deleteWidget(id: string): void {
    this._widgetAction.next({ id: id, operation: 'delete' });
  }

  /**
   * Emits a widget duplicate operation for the widget with the given ID.
   * @param id The widget ID to duplicate.
   */
  public duplicateWidget(id: string): void {
    this._widgetAction.next({ id: id, operation: 'duplicate' });
  }

  /**
   * Emits a widget copy operation for the widget with the given ID.
   * @param id The widget ID to copy.
   */
  public copyWidget(id: string): void {
    this._widgetAction.next({ id: id, operation: 'copy' });
  }

  /**
   * Emits a widget cut operation for the widget with the given ID.
   * @param id The widget ID to cut.
   */
  public cutWidget(id: string): void {
    this._widgetAction.next({ id: id, operation: 'cut' });
  }

  /**
   * Emits an operation that puts a new or the copied widget in an empty area of a group.
   * @param groupId The ID of the group.
   * @param operation `add` to choose a new widget, `paste` for the copied one.
   * @param point Where it goes.
   * @example
   * dashboardService.fillGroup(groupUuid, 'paste', { x: 120, y: 80 });
   */
  public fillGroup(groupId: string, operation: 'add' | 'paste', point: TGroupPlace): void {
    this._widgetAction.next({ id: groupId, operation, point });
  }

  /**
   * Asks the dashboard shown to add a widget, or to save or cancel its edit. Does nothing outside an edit.
   * @param request What to do.
   * @example
   * dashboardService.requestInEdit('add');
   */
  public requestInEdit(request: TEditRequest): void {
    if (this.isEditMode()) this._editRequest.next(request);
  }

  /**
   * Stores a sanitized widget snapshot for cross-dashboard paste. A group keeps its widgets.
   * @param node The Gridstack widget node to copy.
   */
  public setWidgetClipboardFromNode(node: NgGridStackWidget): void {
    const snapshot = this.snapshotWidget(node);
    if (snapshot) this.widgetClipboard.set(snapshot);
  }

  /**
   * Copies a widget, with new UUIDs for itself and, for a group, for all its widgets.
   * @param source The widget to copy: a Gridstack node or the clipboard's content.
   * @returns The copy, without a position, or `null` when the source is not a widget.
   * @example
   * const copy = dashboardService.createWidgetCopy(clipboard);
   */
  public createWidgetCopy(source: NgGridStackWidget): NgGridStackWidget | null {
    const copy = this.snapshotWidget(source);
    return copy ? withNewWidgetIds([copy])[0] : null;
  }

  private snapshotWidget(node: NgGridStackWidget): NgGridStackWidget | null {
    const widgetProps = node?.props?.widgetProperties;
    const type = widgetProps?.type;
    if (!type) return null;

    return {
      w: node.w,
      h: node.h,
      ...(node.minW && { minW: node.minW }),
      ...(node.minH && { minH: node.minH }),
      component: node.component,
      props: {
        widgetProperties: {
          type,
          uuid: 'clipboard',
          config: cloneDeep(widgetProps.config)
        }
      },
      ...(node.subGridOpts && { subGridOpts: { children: cloneDeep(node.subGridOpts.children ?? []) } })
    } as NgGridStackWidget;
  }

  /**
   * Clears the widget clipboard.
   */
  public clearWidgetClipboard(): void {
    this.widgetClipboard.set(null);
  }

  /**
   * Starts or ends the editing of the active dashboard.
   * @param isEditMode `true` to unlock the dashboard, `false` to lock it.
   */
  public setEditMode(isEditMode: boolean): void {
    this.isEditMode.set(isEditMode);
    // Saved or cancelled, the edit is over: the saved dashboards count again.
    if (!isEditMode) this.draft.set(null);
  }

  public notifyLayoutEditSaved(): void {
     this.layoutEditSaved.update(v => v + 1);
   }

  public notifyLayoutEditCanceled(): void {
    this.layoutEditCanceled.update(v => v + 1);
  }
}
