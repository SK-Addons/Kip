import { Component, computed, input } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { FormField, type FieldTree } from '@angular/forms/signals';
import { MatChipsModule } from '@angular/material/chips';
import { switchMap } from 'rxjs';
import type { DevicesOption } from '../../../core/widget/widget-options';
import { OptionsSectionComponent } from '../layout/options-section/options-section.component';
import { discoveredDevices } from './discovered-devices';

type Device = string | { id: string };
const idOf = (device: Device): string => typeof device === 'string' ? device : device.id;
let nextId = 0;

/**
 * Devices found under a Signal K root, in the options dialog: a section of filter chips, one per device, and a line that says
 * what the widget shows with those chosen.
 */
@Component({
  selector: 'devices-option',
  templateUrl: './devices-option.component.html',
  styleUrl: './devices-option.component.scss',
  imports: [FormField, MatChipsModule, OptionsSectionComponent]
})
export class DevicesOptionComponent {
  private readonly devicesUnder = discoveredDevices();

  public readonly option = input.required<DevicesOption>();
  public readonly field = input.required<FieldTree<Device[]>>();

  protected readonly lineId = `devices-option-line-${nextId++}`;
  private readonly found = toSignal(toObservable(this.option).pipe(switchMap(({ root, idParts }) => this.devicesUnder(root, idParts))), { initialValue: [] });
  private readonly chosen = computed(() => (this.field()().value() ?? []).map(idOf));
  /** The devices found, then those chosen that are not found now: one can still be taken off. */
  protected readonly devices = computed(() => {
    const found = this.found();
    return [...new Set([...found, ...this.chosen()])].map(id => ({ id, gone: !found.includes(id) }));
  });
  /** None chosen is every device found, or none for the members of a bank: said in words. */
  protected readonly line = computed(() => {
    const { noun, membersOf } = this.option();
    const count = this.chosen().length;
    if (membersOf) return count ? `${count} in this ${membersOf}.` : `No ${noun.one} in this ${membersOf} yet.`;
    return count ? `Shows only the ${noun.many} chosen.` : `None chosen: shows every ${noun.one} found, new ones too.`;
  });

  protected isSame(left: Device | null, right: Device | null): boolean {
    return !!left && !!right && idOf(left) === idOf(right);
  }
}
