import { Component, inject, ViewChild, ViewContainerRef, Input, computed, effect, ComponentRef, OnInit, OnDestroy } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { MatCardModule } from '@angular/material/card';
import { IWidget } from '../../../core/interfaces/widgets-interface';
import { WidgetDataDirective } from '../../../core/widget/widget-data.directive';
import { WidgetRuntimeDirective } from '../../../core/widget/widget-runtime.directive';
import { unitColorVar } from '../../../core/theme/theme-colors.util';
import { WidgetService } from '../../../core/widget/widget.service';
import { ThemeService, ITheme } from '../../../core/theme/theme.service';
import { Signal } from '@angular/core';

@Component({
  selector: 'widget-embedded',
  imports: [MatCardModule],
  templateUrl: './widget-embedded.component.html',
  styleUrl: './widget-embedded.component.scss',
  hostDirectives: [
    { directive: WidgetDataDirective },
    { directive: WidgetRuntimeDirective }
  ]
})

/**
 * Embedded widget host (lightweight, no dashboard chrome)
 *
 * Responsibilities:
 * 1. Resolve the concrete widget view component from WidgetService (by type).
 * 2. Accept a static widgetProperties object (no persistence writes).
 * 3. Initialize WidgetRuntimeDirective as the dashboard host does: the given config over the widget's `DEFAULT_CONFIG`,
 *    each path described by its `PATHS`.
 * 4. Apply streams + metadata diff configs before the child component is created so its
 *    observe(...) calls succeed immediately.
 * 5. Create the child component and supply the minimal structural inputs: id, type, theme.
 *
 * REQUIRED INPUT: [widgetProperties] as IWidget
 * {
 *   uuid: string;          // unique stable id for this embedded instance
 *   type: string;          // widget type key (must be registered in WidgetService)
 *   config: WidgetConfig;  // what differs from the widget's defaults; of a path, what a user would set
 * }
 *
 * IMPORTANT:
 * - Options / bottom sheet / drag / resize / gestures features are intentionally not present.
 *
 * SIMPLE USAGE:
 *
 *   protected readonly xte: IWidget = {
 *     uuid: 'ap-xte',
 *     type: 'widget-numeric',
 *     config: {
 *       displayName: 'XTE',
 *       paths: { numericPath: { path: 'self.navigation.course.calcValues.crossTrackError', source: 'default', sampleTime: 500, convertUnitTo: 'm' } }
 *     }
 *   };
 *
 * In the parent component template use:
 *   <widget-embedded [widgetProperties]="xte" />
 */
export class WidgetEmbeddedComponent implements OnInit, OnDestroy {
  @Input({ required: true }) protected widgetProperties!: IWidget;
  // Mark static:true so the outlet is available during ngOnInit allowing
  // runtime initialization + child creation before the first stability check.
  @ViewChild('childOutlet', { read: ViewContainerRef, static: true }) private outlet!: ViewContainerRef;
  private readonly _streams = inject(WidgetDataDirective, { optional: true });
  private readonly _runtime = inject(WidgetRuntimeDirective, { optional: true });
  private readonly _widgetService = inject(WidgetService);
  private readonly themeService = inject(ThemeService);
  protected theme = toSignal(this.themeService.cssThemeColorRoles$, { requireSync: true }) as Signal<ITheme>;
  /** Colour of the unit symbols in the widget: the dim shade of the widget colour. */
  protected readonly unitColor = computed(() => unitColorVar(this._runtime?.options()?.color));
  private childRef: ComponentRef<unknown> | null = null;
  private _destroyed = false;

  constructor() {
    effect(() => {
      const theme = this.theme();
      if (this.childRef) {
        this.childRef.setInput('theme', theme);
      }
    });
  }

  ngOnInit(): void {
    const type = this.widgetProperties.type;
    if (!type) return;
    // Widget components are lazy-loaded, so resolution is async.
    void this.loadAndCreateChild(type);
  }

  ngOnDestroy(): void {
    this._destroyed = true;
  }

  private async loadAndCreateChild(type: string): Promise<void> {
    const component = await this._widgetService.getComponentType(type);
    if (this._destroyed || !component) return; // host torn down while the chunk loaded

    // Initialize runtime
    this._runtime?.initialize?.(this._widgetService.getDefinition(type)?.config, this.widgetProperties.config);
    const merged = this._runtime?.options();
    if (merged) this.widgetProperties.config = merged;
    // Initial diff-based streams wiring (registrations occur when child calls observe)
    this._streams?.applyDataConfigDiff?.(merged && this._widgetService.followedConfig(type, merged));

    if (this.outlet) {
      this.childRef = this.outlet.createComponent(component);
      this.childRef.setInput('id', this.widgetProperties.uuid);
      this.childRef.setInput('type', this.widgetProperties.type);
      // Pass current theme value; ongoing updates handled by effect in ctor.
      this.childRef.setInput('theme', this.theme());
      // Created after the import resolved (outside the initial CD pass), so render it now.
      this.childRef.changeDetectorRef.detectChanges();
    }
  }
}
