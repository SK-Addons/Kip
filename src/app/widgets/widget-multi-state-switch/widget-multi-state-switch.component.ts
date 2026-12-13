import { Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { DashboardService } from './../../core/services/dashboard.service';
import { ITheme } from '../../core/services/app-service';
import { ToastService } from '../../core/services/toast.service';
import type { IWidgetSvcConfig } from '../../core/interfaces/widgets-interface';
import { ISkPossibleValue } from '../../core/interfaces/signalk-interfaces';
import { controlColors } from '../shared/control-colors';
import { WidgetRuntimeDirective } from '../../core/directives/widget-runtime.directive';
import { WidgetStreamsDirective } from '../../core/directives/widget-streams.directive';
import { WidgetTitleComponent } from '../../core/components/widget-title/widget-title.component';
import { MatIconModule } from '@angular/material/icon';
import { SignalkRequestsService } from '../../core/services/signalk-requests.service';
import { WidgetMetadataDirective } from '../../core/directives/widget-metadata.directive';
import { createSwipeGuard } from '../../core/utils/pointer-swipe-guard.util';

interface NumComparable {
  kind: 'num';
  value: number;
}

interface StrComparable {
  kind: 'str';
  value: string;
}

type Comparable = NumComparable | StrComparable;

interface UiOption {
  raw: ISkPossibleValue;
  label: string;
  comparable: Comparable;
  index: number;
}

@Component({
  selector: 'widget-multi-state-switch',
  templateUrl: './widget-multi-state-switch.component.html',
  styleUrl: './widget-multi-state-switch.component.scss',
  imports: [WidgetTitleComponent, MatIconModule]
})
export class WidgetMultiStateSwitchComponent {
  public id = input.required<string>();
  public type = input.required<string>();
  public theme = input.required<ITheme>();

  public static readonly DEFAULT_CONFIG: IWidgetSvcConfig = {
    displayName: 'Switch Label',
    showLabel: true,
    filterSelfPaths: true,
    paths: {
      controlPath: {
        description: 'Multi-state control path',
        path: null,
        source: null,
        pathType: 'multiple',
        supportsPut: true,
        isPathConfigurable: true,
        pathRequired: true,
        showPathSkUnitsFilter: false,
        pathSkUnitsFilter: null,
        showConvertUnitTo: false,
        convertUnitTo: undefined,
        sampleTime: 500
      }
    },
    enableTimeout: false,
    dataTimeout: 5,
    color: 'contrast',
  };

  private readonly runtime = inject(WidgetRuntimeDirective);
  private readonly streams = inject(WidgetStreamsDirective);
  private readonly meta = inject(WidgetMetadataDirective);

  private readonly signalkRequestsService = inject(SignalkRequestsService);
  protected readonly dashboard = inject(DashboardService);
  private readonly toast = inject(ToastService);

  private readonly skRequest = toSignal(this.signalkRequestsService.subscribeRequest(), { initialValue: null });

  protected readonly cfg = computed<IWidgetSvcConfig>(() => this.runtime.options() ?? WidgetMultiStateSwitchComponent.DEFAULT_CONFIG);
  protected readonly displayName = computed(() => this.cfg().displayName ?? 'Switch Label');
  protected readonly showLabel = computed(() => this.cfg().showLabel ?? true);
  private readonly controlPath = computed(() => this.getControlPath(this.cfg()));

  /** Widget colours from the KIP theme palette: title, selected state and off state. */
  protected readonly colors = computed(() => controlColors(this.cfg().color, this.theme()));

  protected readonly currentValue = signal<unknown>(null);

  protected readonly sortedOptions = computed<UiOption[]>(() => {
    const opts = this.meta.possibleValues();
    if (!opts.length) return [];

    const mapped = opts.map(raw => ({
      raw,
      label: raw.title || raw.abbrev || String(raw.value),
      comparable: this.toComparable(raw.value)
    }));

    mapped.sort((a, b) => {
      const av = a.comparable;
      const bv = b.comparable;
      if (av.kind === 'num' && bv.kind === 'num') return av.value - bv.value;
      if (av.kind === 'str' && bv.kind === 'str') return av.value.localeCompare(bv.value);
      // Prefer numeric ordering when mixed types.
      return av.kind === 'num' ? -1 : 1;
    });

    return mapped.map((opt, index) => ({ ...opt, index }));
  });

  protected readonly optionsCount = computed(() => this.sortedOptions().length);
  protected readonly hasOptions = computed(() => this.meta.possibleValues().length > 0);
  protected readonly selectedValue = computed(() => this.currentValue());
  protected readonly canPut = computed(() => this.meta.supportsPut());
  private readonly swipeGuard = createSwipeGuard();


  constructor() {
    effect(() => {
      const path = this.controlPath();
      if (!path) {
        this.currentValue.set(null);
        return;
      }

      untracked(() => {
        this.streams.observe('controlPath', pkt => {
          this.currentValue.set(pkt?.data?.value ?? null);
        });
        this.meta.observe('controlPath');
      });
    });
  }

  protected select(option: ISkPossibleValue): void {
    const path = this.getControlPath(this.cfg());
    if (!path) return;
    this.signalkRequestsService.putRequest(path, option.value, this.id());
  }

  protected selectUi(option: UiOption): void {
    // Edit mode: options can still get keyboard focus; they must not operate devices.
    if (!this.dashboard.isDashboardStatic()) return;
    this.select(option.raw);
  }

  protected onOptionKey(event: Event, option: UiOption): void {
    event.preventDefault();
    // A held key repeats: select once per press.
    if ((event as KeyboardEvent).repeat || !this.canPut()) return;
    this.selectUi(option);
  }

  protected onPointerDown(event: PointerEvent): void {
    if (!this.canPut()) return;
    this.swipeGuard.onPointerDown(event);
  }

  protected onPointerMove(event: PointerEvent): void {
    if (!this.canPut()) return;
    this.swipeGuard.onPointerMove(event);
  }

  protected onPointerUp(event: PointerEvent, option: UiOption): void {
    if (!this.canPut()) return;
    if (!this.swipeGuard.onPointerUp(event)) return;
    this.selectUi(option);
  }

  protected onPointerCancel(event: PointerEvent): void {
    this.swipeGuard.onPointerCancel(event);
  }

  private getControlPath(cfg?: IWidgetSvcConfig): string | null {
    const paths = cfg?.paths;
    if (!paths || Array.isArray(paths)) return null;
    return paths.controlPath?.path ?? null;
  }

  protected isSelected(option: ISkPossibleValue): boolean {
    const current = this.selectedValue();
    if (typeof option.value === 'number' && typeof current === 'string') {
      return option.value === Number(current);
    }
    if (typeof option.value === 'string' && typeof current === 'number') {
      return Number(option.value) === current || option.value === String(current);
    }
    return Object.is(option.value, current);
  }

  private toComparable(value: unknown): Comparable {
    if (typeof value === 'number' && Number.isFinite(value)) return { kind: 'num', value };
    if (typeof value === 'boolean') return { kind: 'num', value: value ? 1 : 0 };

    if (typeof value === 'string') {
      const trimmed = value.trim();
      if (/^-?\d+(\.\d+)?$/.test(trimmed)) {
        const parsed = Number(trimmed);
        if (Number.isFinite(parsed)) return { kind: 'num', value: parsed };
      }
      return { kind: 'str', value: trimmed };
    }

    return { kind: 'str', value: String(value) };
  }
}
