import { Component, computed, inject, input } from '@angular/core';
import { isEqual } from 'lodash-es';
import { AisProcessingService } from '../../../../core/data/ais-processing.service';
import { UnitsService } from '../../../../core/data/units.service';
import { FactTableComponent } from '../fact-table/fact-table.component';
import { vesselFacts } from './vessel-facts';

/**
 * Another vessel, in the large card of its notification: its name and AIS class, then its AIS data.
 *
 * @example <vessel-facts [context]="item().context" [name]="vessel()" [now]="now()" />
 */
@Component({
  selector: 'vessel-facts',
  templateUrl: './vessel-facts.component.html',
  styleUrl: './vessel-facts.component.scss',
  imports: [FactTableComponent]
})
export class VesselFactsComponent {
  /** The vessel's Signal K context. */
  public readonly context = input.required<string>();
  public readonly name = input.required<string>();
  public readonly now = input.required<number>();

  private readonly ais = inject(AisProcessingService);
  private readonly units = inject(UnitsService);
  /** The AIS service changes a target in place: each time it says so, it is read again. */
  private readonly target = computed(() => this.ais.targets().find(target => target.context === this.context()), { equal: () => false });

  protected readonly aisClass = computed(() => this.target()?.ais.class);
  protected readonly facts = computed(() => {
    this.now();
    return vesselFacts(this.context(), this.target(), this.ais.ownShip(), this.units, Date.now());
  }, { equal: isEqual });
}
