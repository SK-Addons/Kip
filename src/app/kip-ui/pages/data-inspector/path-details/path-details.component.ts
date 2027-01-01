import { Component, computed, inject, input, output } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatMenuModule } from '@angular/material/menu';
import { MatTooltipModule } from '@angular/material/tooltip';
import { Clipboard } from '@angular/cdk/clipboard';
import { UnitsService, type IConversionPathList } from '../../../../core/data/units.service';
import { SignalKConnectionService } from '../../../../core/signalk/signalk-connection.service';
import { ToastService } from '../../../../core/ui/toast.service';
import { rangeInUnit, zonesInUnit } from '../../../../widget-kit/runtime/widget-reading';
import { StaleReadingDirective } from '../../../../widget-kit/stale/stale-reading.directive';
import { zoneColorVar } from '../../../../core/theme/theme-colors.util';
import { ChoiceItemComponent } from '../../../../widget-kit/options/choice-item/choice-item.component';
import { unitChoices } from '../../../../widget-kit/options/choice-select/choices';
import { ZonesBarComponent } from '../../../shared/zones-bar/zones-bar.component';
import type { InspectorPath } from '../data-inspector.model';
import { capitalize, copyPathToClipboard, formatInspectorNumber, formatInspectorValue, inspectorValueParts } from '../inspector-format';
import { metadataGroups, zoneLines } from './path-details.model';

/**
 * One path in detail: its name and path, whether it is stale, its value in the display unit chosen, among its
 * zones, then from each source, and its metadata in related groups. Shown in the Data Inspector's side
 * drawer, or in a bottom sheet on a phone.
 */
@Component({
  selector: 'path-details',
  templateUrl: './path-details.component.html',
  styleUrl: './path-details.component.scss',
  imports: [ChoiceItemComponent, MatButtonModule, MatIconModule, MatMenuModule, MatTooltipModule, StaleReadingDirective, ZonesBarComponent]
})
export class PathDetailsComponent {
  public readonly entry = input.required<InspectorPath>();
  /** The display unit (a KIP unit measure), or null for a value shown as is. */
  public readonly unit = input<string | null>(null);
  /** The units the value can be shown in; null when it cannot be converted. */
  public readonly conversions = input<IConversionPathList | null>(null);
  public readonly unitChange = output<string>();
  public readonly closed = output<void>();

  private readonly units = inject(UnitsService);
  private readonly clipboard = inject(Clipboard);
  private readonly toast = inject(ToastService);
  private readonly connection = inject(SignalKConnectionService);

  /** KIP's type for the path, with a capital first letter ("Number"). */
  protected readonly typeLabel = computed(() => capitalize(this.entry().type || 'unknown'));
  /** The display name, else the path's own name, with a capital first letter. */
  protected readonly title = computed(() => {
    return capitalize(this.entry().meta?.displayName || this.entry().name);
  });
  protected readonly staleText = computed(() => {
    const entry = this.entry();
    if (entry.stale) return entry.ageText ? `Stale · ${entry.ageText}` : 'Stale';
    const stale = entry.sources.filter(source => source.staleness.stale).length;
    return stale ? `${stale} of ${entry.sources.length} sources stale` : '';
  });
  protected readonly isNumber = computed(() => this.entry().type === 'number');
  /** The display unit can be chosen for a number with units only. */
  protected readonly canConvert = computed(() => !!this.conversions());
  protected readonly sources = computed(() => this.entry().sources.map(source => ({
    ...source,
    text: formatInspectorValue(source.value, this.entry().type, this.unit(), this.units, this.entry().meta?.units),
  })));
  /** Writes a number of the path in the display unit chosen. */
  private readonly show = computed(() => {
    const unit = this.unit();
    return (value: number) => formatInspectorNumber(value, unit, this.units);
  });
  protected readonly groups = computed(() => metadataGroups(this.entry().meta, this.entry().type, this.show()));
  protected readonly value = computed(() => {
    const { value, type, meta } = this.entry();
    return inspectorValueParts(value, type, this.unit(), this.units, meta?.units);
  });
  /** The value among its zones, in the display unit chosen; null for a path without zones. */
  protected readonly zones = computed(() => {
    const { value, state, meta } = this.entry();
    if (!Array.isArray(meta?.zones) || !meta.zones.length) return null;
    const unit = this.unit();
    const convert = (bound: number): unknown => unit ? this.units.convertToUnit(unit, bound) : bound;
    return {
      reading: { value: typeof value === 'number' ? convert(value) : null, zones: zonesInUnit(meta.zones, convert), range: rangeInUnit(meta.displayScale, convert), state },
      lines: zoneLines(meta.zones, this.show()).map(({ state, text }) => ({ text, color: zoneColorVar(state) })),
    };
  });
  /** The units to choose from. */
  protected readonly unitChoices = computed(() => unitChoices(this.conversions()?.conversions ?? []).flatMap(({ choices }) => choices));
  protected readonly unitSymbol = computed(() => {
    const unit = this.unit();
    return unit ? this.units.getSymbol(unit) || unit : '';
  });
  protected readonly signalKLink = `${this.connection.serverUrl}/admin/#/databrowser`;

  protected copyPath(): void {
    copyPathToClipboard(this.entry().path, this.clipboard, this.toast);
  }
}
