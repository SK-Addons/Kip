import { Component, inject, Type, ViewChild, ViewContainerRef, effect, ComponentRef, OnDestroy, OnInit, untracked, ElementRef, input, inputBinding, computed, Signal } from '@angular/core';
import { WidgetStaleOverlayComponent } from '../widget-stale-overlay/widget-stale-overlay.component';
import { OuterStaleGroup, StaleGroup } from '../../../widget-kit/stale/stale-group';
import { toSignal } from '@angular/core/rxjs-interop';
import { MatCardModule } from '@angular/material/card';
import { GestureDirective, WIDGET_EDIT_LONG_PRESS_MS } from '../../../core/input/gesture.directive';
import { TwoFingerTapDirective } from '../../../core/input/two-finger-tap.directive';
import { IWidget, IWidgetSvcConfig } from '../../../core/interfaces/widgets-interface';
import type { NgCompInputs, NgGridStackWidget } from 'gridstack/dist/angular';
import { BaseWidget } from 'gridstack/dist/angular';
import { WidgetDataDirective } from '../../../core/widget/widget-data.directive';
import { WidgetRuntimeDirective } from '../../../core/widget/widget-runtime.directive';
import { unitColorVar } from '../../../core/theme/theme-colors.util';
import { DialogService } from '../../../core/ui/dialog.service';
import { DashboardService } from '../../../core/dashboard/dashboard.service';
import { WidgetEditService } from '../../../core/dashboard/widget-edit.service';
import { WidgetService } from '../../../core/dashboard/widget.service';
import { ThemeService, ITheme } from '../../../core/theme/theme.service';
import { WidgetHistorySeriesService } from '../../../core/history/widget-history-series.service';
import { getElectricalWidgetFamilyDescriptor } from '../../../core/contracts/electrical-widget-family.contract';
import cloneDeep from 'lodash-es/cloneDeep';
import { ConfigService } from '../../../core/config/config.service';

// Base shape expected from view components (optional defaultConfig)
// NOTE: Widgets should expose a static DEFAULT_CONFIG to avoid temporary instantiation.
// If absent, Host2 will create & immediately destroy a temp instance to read instance.defaultConfig.
interface WidgetViewComponentBase { defaultConfig?: IWidgetSvcConfig }

@Component({
  selector: 'widget-host2',
  imports: [MatCardModule, GestureDirective, TwoFingerTapDirective, WidgetStaleOverlayComponent],
  templateUrl: './widget-host2.component.html',
  styleUrl: './widget-host2.component.scss',
  hostDirectives: [
    { directive: WidgetDataDirective },
    { directive: WidgetRuntimeDirective }
  ],
  // The widget's stale readings and groups join the card: when all its data is stale, the card
  // carries the only marker.
  providers: [{ provide: StaleGroup, useFactory: wholeWidgetStaleGroup }],
})

/**
 * Host2 is the parent component for all dashboard widgets. It's objective
 * is to abstract away the complexities of widget instantiation and management
 * and make widget creation seamless as much as possible.
 *
 * Host2 is responsible for:
 * 1. Discovering the concrete widget view component from `WidgetService`.
 * 2. Obtaining default configuration (prefers static DEFAULT_CONFIG, else ephemeral instance).
 * 3. Initializing runtime directive with (default + saved passed by gridstack)
 *    config BEFORE child creation so the data directive can diff/attach immediately.
 * 4. Creating the child component and supplying minimal structural inputs.
 * 5. Applying config changes as diffs (no wholesale resets) through the data directive.
 * 6. Persisting the merged runtime config during serialize for Gridstack state.
 */
export class WidgetHost2Component extends BaseWidget implements OnInit, OnDestroy {
  /** Set by gridstack from the widget's saved `props`. */
  protected readonly widgetProperties = input.required<IWidget>();
  protected readonly longPressMs = WIDGET_EDIT_LONG_PRESS_MS;
  @ViewChild('childOutlet', { read: ViewContainerRef, static: true }) private outlet!: ViewContainerRef;
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly dialog = inject(DialogService);
  protected readonly dashboard = inject(DashboardService);
  private readonly widgetEdit = inject(WidgetEditService);
  private readonly streams = inject(WidgetDataDirective, { optional: true });
  private readonly runtime = inject(WidgetRuntimeDirective, { optional: true });
  private readonly widgetService = inject(WidgetService);
  private readonly themeService = inject(ThemeService);
  private readonly widgetHistory = inject(WidgetHistorySeriesService);

  private readonly settings = inject(ConfigService).settings;
  /** The widget's staleness when all its data is stale: the card greys its content and shows the stale marker and message. */
  protected readonly staleAll = computed(() => {
    const staleness = this.streams?.staleness();
    return staleness?.level === 'all' ? staleness : null;
  });

  protected theme = toSignal(this.themeService.cssThemeColorRoles$, { requireSync: true }) as Signal<ITheme>;
  /** Colour of the unit symbols in the widget: the dim shade of the widget colour. */
  protected readonly unitColor = computed(() => unitColorVar(this.runtime?.options()?.color));
  private childRef: ComponentRef<WidgetViewComponentBase> | null = null;
  private compType: Type<WidgetViewComponentBase> | undefined;
  private _hasInitialized = false;
  private _destroyed = false;
  private historyOpen = false;

  constructor() {
    super();

    // React to dashboard cancel events: restore saved config without destroying the widget
    effect(() => {
      const tick = this.dashboard.layoutEditCanceled();
      // Ignore before init or if no cancel tick yet
      if (!this._hasInitialized || !tick) return;
      untracked(() => {
        this.reinitFromSavedConfig();
      });
    });
  }

  ngOnInit(): void {
    const type = this.widgetProperties().type;
    if (!type) return;
    // Widget components are lazy-loaded, so resolution is async. Kick it off; the child is created
    // once its chunk resolves (instant for an already-loaded type, a fetch on first use).
    void this.loadAndCreateChild(type);
  }

  /**
   * Resolve (lazy-import) the widget component, initialize the runtime/streams from its default +
   * saved config, and create the child view. Awaiting the import means this runs after the initial
   * render, so it guards against the host being destroyed mid-load and explicitly renders the child.
   */
  private async loadAndCreateChild(type: string): Promise<void> {
    const resolvedCompType = await this.widgetService.getComponentType(type) as Type<WidgetViewComponentBase> | undefined;
    if (this._destroyed || !resolvedCompType) return; // host was torn down while the chunk loaded
    this.compType = resolvedCompType;

    // Resolve default configuration for this component type using helper
    const defaultCfg = this.getDefaultConfig();

    // Initialize runtime with merged config prior to creating the visual component so streams can bind early.
    this.runtime?.initialize?.(defaultCfg, this.widgetProperties().config);
    const merged = this.runtime?.options();
    if (merged) this.widgetProperties().config = merged;
    // Initial diff-based streams wiring (registrations occur when child calls observe)
    this.streams?.applyDataConfigDiff?.(merged);

    if (this.outlet && this.compType) {
      this.childRef = this.outlet.createComponent(this.compType, {
        bindings: [
          inputBinding('id', () => this.widgetProperties().uuid),
          inputBinding('type', () => this.widgetProperties().type),
          inputBinding('theme', this.theme)
        ]
      });
      // Created outside the initial CD pass (after the import resolved), so render it now.
      this.childRef.changeDetectorRef.detectChanges();
    }
    this._hasInitialized = true;
  }

  ngOnDestroy(): void {
    this._destroyed = true;
    this.childRef?.destroy();
    this.childRef = null;
  }

  /**
   * Gridstack persistence hook. Ensures we always write the merged runtime options
   * (default + user) so external dashboard storage stays in sync.
   * Falls back to an empty object to avoid Gridstack serializing `undefined`.
   * @returns Gridstack props containing updated `widgetProperties`.
   */
  public override serialize(): NgCompInputs {
    const merged = this.runtime?.options();
    if (merged) {
      this.widgetProperties().config = merged;
    } else if (!this.widgetProperties().config) {
      // As a final fallback ensure config is at least an empty object to avoid Gridstack persisting undefined
      this.widgetProperties().config = {} as IWidgetSvcConfig;
    }
    return { widgetProperties: this.widgetProperties() } as NgCompInputs;
  }

  /**
   * Apply a new user-edited config (e.g., from options dialog):
   * - Updates runtime merged options
   * - Triggers diff-based reconfiguration for streams & metadata
   * @param cfg New user configuration fragment (already validated) or undefined to re-emit existing.
   */
  private applyRuntimeConfig(cfg?: IWidgetSvcConfig): void {
    if (cfg) {
      this.runtime?.setRuntimeConfig?.(cfg);
    }
    const runtimeCfg = this.runtime?.options();
    if (runtimeCfg) {
      this.widgetProperties().config = runtimeCfg;
    }

    this.streams?.applyDataConfigDiff?.(runtimeCfg);
  }

  /**
   * Reinitialize runtime from the dashboard's saved config for this widget.
   * Runs during dashboard cancel flow to restore pre-edit UI state.
   */
  private reinitFromSavedConfig(): void {
    try {
      const saved = this.getSavedConfigForSelf();
      // Resolve defaults for this component type
      const defaultCfg = this.getDefaultConfig();
      this.runtime?.initialize?.(defaultCfg, cloneDeep(saved));
      const merged = this.runtime?.options();
      if (merged) this.widgetProperties().config = merged;
      this.streams?.applyDataConfigDiff?.(merged);
      // console.debug('[Host2] cancel revert applied', this.widgetProperties().uuid, { found: !!saved });
    } catch (error) {
      console.error('[Host2] failed to reinitialize saved config', {
        widgetId: this.widgetProperties().uuid,
        error
      });
    }
  }

  /**
   * Lookup the saved configuration for this widget from the active dashboard.
   * Looks inside group widgets too.
   */
  private getSavedConfigForSelf(): IWidgetSvcConfig | undefined {
    try {
      const dashboards = this.dashboard.dashboards();
      const activeIdx = this.dashboard.activeDashboard();
      if (activeIdx == null || activeIdx < 0) {
        return undefined;
      }
      const uuid = this.widgetProperties().uuid;
      const findSelf = (nodes: NgGridStackWidget[]): NgGridStackWidget | undefined => {
        for (const node of nodes) {
          if (node?.id === uuid) return node;
          const nested = findSelf((node?.subGridOpts?.children ?? []) as NgGridStackWidget[]);
          if (nested) return nested;
        }
        return undefined;
      };
      const saved = findSelf((dashboards?.[activeIdx]?.configuration ?? []) as NgGridStackWidget[]);
      return saved?.props?.widgetProperties?.config as IWidgetSvcConfig | undefined;
    } catch {
      return undefined;
    }
  }

  /**
   * Obtain default configuration for the current component type.
   * Prefers static DEFAULT_CONFIG; falls back to an ephemeral instance if needed.
   */
  private getDefaultConfig(): IWidgetSvcConfig | undefined {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    let defaultCfg: IWidgetSvcConfig | undefined = this.compType && (this.compType as any).DEFAULT_CONFIG;
    if (!defaultCfg && this.compType && this.outlet) {
      const tempRef = this.outlet.createComponent(this.compType);
      defaultCfg = (tempRef.instance as WidgetViewComponentBase).defaultConfig;
      tempRef.destroy();
    }
    return defaultCfg;
  }

  /**
   * Opens the widget's options in edit mode, and applies them when the user saves. The options start from the
   * config the widget runs with, its type's defaults included: a config saved before a key existed has every field.
   */
  public openOptions(): void {
    this.widgetEdit.openOptions(this.runtime?.options() ?? this.widgetProperties().config, saved => this.applyRuntimeConfig(saved));
  }

  /** Opens the widget's menu in edit mode. */
  public openMenu(): void {
    this.widgetEdit.openMenu(this.host.nativeElement, this.widgetProperties().uuid);
  }

  /**
   * Opens the locked-mode history chart dialog using the widget's resolved historical series.
   *
   * @param {MouseEvent} event Browser context menu event.
   * @returns {void}
   *
   * @example
   * this.openWidgetHistoryDialog(event);
   */
  public openWidgetHistoryDialog(event: MouseEvent): void {
    event.preventDefault();
    event.stopPropagation();

    void this.openWidgetHistoryDialogInternal();
  }

  /**
   * Handles a two-finger tap gesture and opens the locked-mode history dialog.
   *
   * @param event Pointer event emitted by TwoFingerTapDirective.
   * @returns void
   *
   * @example
   * this.onHistoryTwoFingerTap(event);
   */
  public onHistoryTwoFingerTap(event: PointerEvent): void {
    event.preventDefault();
    event.stopPropagation();

    void this.openWidgetHistoryDialogInternal();
  }

  private async openWidgetHistoryDialogInternal(): Promise<void> {

    if (this.settings.widgetHistoryDisabled()) {
      return;
    }

    if (this.dashboard.isEditMode() || this.historyOpen) {
      return;
    }
    this.historyOpen = true;

    try {
      const seriesDefinitions = await this.widgetHistory.seriesOf(this.widgetProperties());
      if (!seriesDefinitions.length) {
        this.historyOpen = false;
        return;
      }

      const familyDescriptor = getElectricalWidgetFamilyDescriptor(this.widgetProperties().type);
      const title = this.widgetProperties().config?.displayName
        || familyDescriptor?.displayTitle
        || 'Widget Data History';

      const dialogRef = await this.dialog.openWidgetHistoryDialog({
        title,
        widget: this.widgetProperties(),
        seriesDefinitions
      });
      dialogRef.afterClosed().subscribe(() => {
        this.historyOpen = false;
      });
      // Edit mode may have started while the series and the dialog were loading.
      if (this.dashboard.isEditMode()) dialogRef.close();
    } catch (error) {
      this.historyOpen = false;
      console.error('[Host2] failed to open history dialog', {
        widgetId: this.widgetProperties().uuid,
        error
      });
    }
  }
}

/** The host's stale group: marked while all the widget's data is stale. */
function wholeWidgetStaleGroup(): StaleGroup {
  const streams = inject(WidgetDataDirective, { optional: true });
  return new OuterStaleGroup(computed(() => streams?.staleness().level === 'all'));
}
