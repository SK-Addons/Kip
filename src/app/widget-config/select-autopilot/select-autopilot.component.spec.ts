import { ComponentFixture, TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { UntypedFormControl, UntypedFormGroup, ReactiveFormsModule } from '@angular/forms';

import { SelectAutopilotComponent } from './select-autopilot.component';
import { Component } from '@angular/core';
import { PluginConfigClientService } from '../../core/services/plugin-config-client.service';
import { AutopilotApiClientService } from '../../core/services/autopilot-api-client.service';
import { MatSelectChange } from '@angular/material/select';

@Component({
  selector: 'host-wrapper',
  standalone: true,
  imports: [ReactiveFormsModule, SelectAutopilotComponent],
  template: `<form [formGroup]="root"><select-autopilot [formGroupName]="groupName"></select-autopilot></form>`
})
class HostWrapperComponent {
  root = new UntypedFormGroup({ ap: new UntypedFormGroup({
    apiVersion: new UntypedFormControl(null),
    pluginId: new UntypedFormControl(null),
    modes: new UntypedFormControl(null),
    instanceId: new UntypedFormControl(''),
    headingDirectionTrue: new UntypedFormControl(false),
    invertRudder: new UntypedFormControl(false)
  }) });
  groupName = 'ap';
}

describe('SelectAutopilotComponent', () => {
  let fixture: ComponentFixture<HostWrapperComponent>;
  const autopilotMock = {
    listDevices: vi.fn(),
    getInfo: vi.fn()
  };

  async function create(devices: Record<string, { provider: string; isDefault: boolean }>, savedApiVersion: string | null = null): Promise<void> {
    autopilotMock.listDevices.mockResolvedValue({ ok: true, statusCode: 200, data: devices });
    await TestBed.configureTestingModule({
      imports: [HostWrapperComponent],
      providers: [
        { provide: AutopilotApiClientService, useValue: autopilotMock },
        { provide: PluginConfigClientService, useValue: { getPlugin: () => Promise.resolve({ ok: false }) } }
      ]
    })
    .compileComponents();

    fixture = TestBed.createComponent(HostWrapperComponent);
    fixture.componentInstance.root.get('ap.apiVersion')?.setValue(savedApiVersion);
    fixture.detectChanges();
    await fixture.whenStable();
  }

  const apGroup = () => fixture.componentInstance.root.get('ap') as UntypedFormGroup;
  const selectComponent = () => fixture.debugElement.children[0].children[0].componentInstance as SelectAutopilotComponent;

  beforeEach(() => {
    autopilotMock.listDevices.mockReset();
    autopilotMock.getInfo.mockReset();
  });

  it('does not pick V2 when the server lists no autopilot provider', async () => {
    await create({});
    expect(apGroup().get('apiVersion')?.value).not.toBe('v2');
  });

  it('keeps the saved V2 version when no provider answers (plugin restarting)', async () => {
    await create({}, 'v2');
    expect(apGroup().get('apiVersion')?.value).toBe('v2');
  });

  it('picks V2 and the provider when the server lists an autopilot', async () => {
    await create({ _default: { provider: 'autopilot', isDefault: true } });
    expect(apGroup().get('apiVersion')?.value).toBe('v2');
    expect(apGroup().get('pluginId')?.value).toBe('autopilot');
  });

  it('offers the engaged states as modes for a provider without modes', async () => {
    await create({ _default: { provider: 'autopilot', isDefault: true } });
    autopilotMock.getInfo.mockResolvedValue({
      ok: true,
      statusCode: 200,
      data: {
        options: {
          modes: [],
          states: [{ name: 'standby', engaged: false }, { name: 'auto', engaged: true }, { name: 'wind', engaged: true }],
          actions: []
        },
        mode: null, state: 'standby', engaged: false, target: null
      }
    });

    (selectComponent() as unknown as { onAutopilotInstanceIdChange(e: MatSelectChange): void })
      .onAutopilotInstanceIdChange({ value: '_default' } as MatSelectChange);
    await fixture.whenStable();

    expect(apGroup().get('modes')?.value).toEqual(['auto', 'wind']);
  });
});
