import { Component, computed, inject, input, output } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatDividerModule } from '@angular/material/divider';
import { MatIconModule } from '@angular/material/icon';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatSelectModule } from '@angular/material/select';
import { MatTooltipModule } from '@angular/material/tooltip';
import { Clipboard } from '@angular/cdk/clipboard';
import { UnitsService, type IConversionPathList } from '../../../../core/services/units.service';
import { SignalKConnectionService } from '../../../../core/services/signalk-connection.service';
import { ToastService } from '../../../../core/services/toast.service';
import { StaleReadingDirective } from '../../../../widget-kit/stale/stale-reading.directive';
import type { InspectorPath } from '../data-inspector.model';
import { capitalize, copyPathToClipboard, formatInspectorNumber, formatInspectorValue } from '../inspector-format';
import { metadataGroups } from './path-details.model';

/**
 * One path in detail: its name and path, whether it is stale, its value from each source in the
 * display unit chosen, and its metadata in related groups. Shown in the Data Inspector's side
 * drawer, or in a bottom sheet on a phone.
 */
@Component({
  selector: 'path-details',
  templateUrl: './path-details.component.html',
  styleUrl: './path-details.component.scss',
  imports: [MatButtonModule, MatDividerModule, MatIconModule, MatFormFieldModule, MatSelectModule, MatTooltipModule, StaleReadingDirective]
})
export class PathDetailsComponent {
  public readonly entry = input.required<InspectorPath>();
  /** The display unit (a KIP unit measure), or null for a value shown as is. */
  public readonly unit = input<string | null>(null);
  /** The units the value can be shown in; null when it cannot be converted. */
  public readonly conversions = input<IConversionPathList | null>(null);
  /** Shows the details' close button (the side drawer; a bottom sheet closes with a swipe). */
  public readonly closable = input(true);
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
  /** The display unit can be chosen for a number with units only. */
  protected readonly canConvert = computed(() => !!this.conversions());
  protected readonly sources = computed(() => this.entry().sources.map(source => ({
    ...source,
    text: formatInspectorValue(source.value, this.entry().type, this.unit(), this.units, this.entry().meta?.units),
  })));
  protected readonly groups = computed(() => {
    const unit = this.unit();
    return metadataGroups(this.entry().meta, this.entry().type,
      value => formatInspectorNumber(value, unit, this.units),
      value => formatInspectorNumber(value, unit, this.units, false));
  });
  protected readonly unitSymbol = computed(() => {
    const unit = this.unit();
    return unit ? this.units.getSymbol(unit) || unit : '';
  });
  protected readonly signalKLink = computed(() => {
    const url = this.connection.signalKURL?.url;
    return url ? `${url.replace(/\/$/, '')}/admin/#/databrowser` : null;
  });

  protected copyPath(): void {
    copyPathToClipboard(this.entry().path, this.clipboard, this.toast);
  }

}
