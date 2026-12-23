import { Component, computed, input } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { FormField, type FieldTree } from '@angular/forms/signals';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatSelectModule } from '@angular/material/select';
import { switchMap } from 'rxjs';
import type { DevicesOption } from '../../../core/widget/widget-options';
import { discoveredDevices } from './discovered-devices';

type Device = string | { id: string };
const idOf = (device: Device): string => typeof device === 'string' ? device : device.id;

/** Devices found under a Signal K root, in the options dialog. */
@Component({
  selector: 'devices-option',
  templateUrl: './devices-option.component.html',
  imports: [FormField, MatFormFieldModule, MatSelectModule]
})
export class DevicesOptionComponent {
  private readonly devicesUnder = discoveredDevices();

  public readonly option = input.required<DevicesOption>();
  public readonly field = input.required<FieldTree<Device[]>>();

  private readonly found = toSignal(toObservable(this.option).pipe(switchMap(({ root, idParts }) => this.devicesUnder(root, idParts))), { initialValue: [] });
  /** The devices found, and those already chosen: one that is off for now can still be unchecked. */
  protected readonly devices = computed(() => [...new Set([...this.found(), ...(this.field()().value() ?? []).map(idOf)])].map(id => ({ id })));

  protected isSame(left: Device | null, right: Device | null): boolean {
    return !!left && !!right && idOf(left) === idOf(right);
  }
}
