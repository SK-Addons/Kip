import { signal } from '@angular/core';
import type { Mock } from "vitest";
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MAT_DIALOG_DATA } from '@angular/material/dialog';
import { of } from 'rxjs';
import { formatNumber } from '../../../widget-kit/text/number-format.util';
import { WidgetHistoryChartDialogComponent } from './widget-history-chart-dialog.component';
import { ThemeService } from '../../../core/theme/theme.service';
import { WidgetHistorySeriesService } from '../../../core/history/widget-history-series.service';
import { AuthenticationService } from '../../../core/session/authentication.service';
import { UnitsService } from '../../../core/data/units.service';
import { IWidget } from '../../../core/interfaces/widgets-interface';
import { IKipSeriesDefinition } from '../../../core/contracts/kip-series-contract';

describe('WidgetHistoryChartDialogComponent', () => {
  let fixture: ComponentFixture<WidgetHistoryChartDialogComponent>;
  let component: WidgetHistoryChartDialogComponent;
  let valuesOfMock: Mock;
  let convertToUnitMock: Mock;
  let concreteSeriesMock: Mock;
  const canWrite = signal(true);

  const theme = {
    green: '#11aa44',
    orange: '#dd7700',
    pink: '#cc4488',
    purple: '#7755cc',
    yellow: '#d0aa00',
    grey: '#7a7a7a',
    blue: '#2266dd',
    contrast: '#ffffff',
    contrastDim: '#c0c0c0',
    contrastDimmer: '#5a5a5a'
  };

  const seriesDefinitions: IKipSeriesDefinition[] = [
    {
      seriesId: 'widget-bms-1:bms:battery-1:capacity.stateOfCharge:default',
      datasetUuid: 'widget-bms-1:bms:battery-1:capacity.stateOfCharge:default',
      ownerWidgetUuid: 'widget-bms-1',
      ownerWidgetSelector: 'widget-bms',
      path: 'self.electrical.batteries.battery-1.capacity.stateOfCharge',
      enabled: true
    },
    {
      seriesId: 'widget-bms-1:bms:battery-1:current:default',
      datasetUuid: 'widget-bms-1:bms:battery-1:current:default',
      ownerWidgetUuid: 'widget-bms-1',
      ownerWidgetSelector: 'widget-bms',
      path: 'self.electrical.batteries.battery-1.current',
      enabled: true
    }
  ];

  const widget: IWidget = {
    uuid: 'widget-bms-1',
    type: 'widget-bms',
    config: {
      title: 'Battery History',
      color: 'blue'
    }
  } as IWidget;

  beforeEach(async () => {
    valuesOfMock = vi.fn().mockImplementation(({ path }: IKipSeriesDefinition) =>
      Promise.resolve([{ timestamp: 1000, value: path.includes('stateOfCharge') ? 0.62 : 14.5 }]));

    convertToUnitMock = vi.fn().mockImplementation((_unit: string, value: number) => value);

    concreteSeriesMock = vi.fn().mockImplementation((series: IKipSeriesDefinition) => Promise.resolve([series]));

    await TestBed.configureTestingModule({
      imports: [WidgetHistoryChartDialogComponent],
      providers: [
        {
          provide: MAT_DIALOG_DATA,
          useValue: {
            title: 'Battery History',
            widget,
            seriesDefinitions
          }
        },
        {
          provide: ThemeService,
          useValue: {
            cssThemeColorRoles$: of(theme)
          }
        },
        { provide: WidgetHistorySeriesService, useValue: { concreteSeries: concreteSeriesMock, valuesOf: valuesOfMock } },
        { provide: AuthenticationService, useValue: { canWrite } },
        {
          provide: UnitsService,
          useValue: {
            getSymbol: (unit: string) => unit, convertToUnit: convertToUnitMock
          }
        }
      ]
    }).compileComponents();

    fixture = TestBed.createComponent(WidgetHistoryChartDialogComponent);
    component = fixture.componentInstance;
  });

  it.each([true, false])('D16 explains an empty chart by the rights when the session may not change data (can write: %s)', async writes => {
    canWrite.set(writes);
    valuesOfMock.mockResolvedValue([]);
    fixture = TestBed.createComponent(WidgetHistoryChartDialogComponent);
    const message = (): string => {
      fixture.detectChanges();
      return (fixture.nativeElement as HTMLElement).querySelector('.history-message')?.textContent ?? '';
    };
    try {
      await vi.waitFor(() => expect(message()).toContain('No hist'));
      expect(message().includes('Read/Write access')).toBe(!writes);
    } finally {
      canWrite.set(true);
    }
  });

  it('uses axis-metric colors for BMS series and keeps first-entity lines solid', async () => {
    const socDataset = await (component as unknown as {
      buildDatasetForSeries: (series: IKipSeriesDefinition, index: number) => Promise<{
        data: {
          x: number;
          y: number;
        }[];
        borderColor: string;
        yAxisID: string;
        borderDash?: number[];
      } | null>;
    }).buildDatasetForSeries(seriesDefinitions[0], 0);
    const currentDataset = await (component as unknown as {
      buildDatasetForSeries: (series: IKipSeriesDefinition, index: number) => Promise<{
        data: {
          x: number;
          y: number;
        }[];
        borderColor: string;
        yAxisID: string;
        borderDash?: number[];
      } | null>;
    }).buildDatasetForSeries(seriesDefinitions[1], 1);

    expect(socDataset).not.toBeNull();
    expect(currentDataset).not.toBeNull();
    expect(socDataset?.data[0].y).toBe(62);
    expect(socDataset?.yAxisID).toBe('ySoc');
    expect(currentDataset?.yAxisID).toBe('yCurrent');
    expect(socDataset?.borderDash).toBeUndefined();
    expect(currentDataset?.borderDash).toBeUndefined();
    expect(socDataset?.borderColor).toBe(theme.blue);
    expect(currentDataset?.borderColor).toBe(theme.green);
  });

  it('uses series-order dash with metric-order colors across multiple BMS entities', async () => {
    const bmsSeries: IKipSeriesDefinition[] = [
      {
        seriesId: 'widget-bms-1:bms:battery-1:capacity.stateOfCharge:default',
        datasetUuid: 'widget-bms-1:bms:battery-1:capacity.stateOfCharge:default',
        ownerWidgetUuid: 'widget-bms-1',
        ownerWidgetSelector: 'widget-bms',
        path: 'self.electrical.batteries.battery-1.capacity.stateOfCharge',
        enabled: true
      },
      {
        seriesId: 'widget-bms-1:bms:battery-1:current:default',
        datasetUuid: 'widget-bms-1:bms:battery-1:current:default',
        ownerWidgetUuid: 'widget-bms-1',
        ownerWidgetSelector: 'widget-bms',
        path: 'self.electrical.batteries.battery-1.current',
        enabled: true
      },
      {
        seriesId: 'widget-bms-1:bms:battery-2:capacity.stateOfCharge:default',
        datasetUuid: 'widget-bms-1:bms:battery-2:capacity.stateOfCharge:default',
        ownerWidgetUuid: 'widget-bms-1',
        ownerWidgetSelector: 'widget-bms',
        path: 'self.electrical.batteries.battery-2.capacity.stateOfCharge',
        enabled: true
      },
      {
        seriesId: 'widget-bms-1:bms:battery-2:current:default',
        datasetUuid: 'widget-bms-1:bms:battery-2:current:default',
        ownerWidgetUuid: 'widget-bms-1',
        ownerWidgetSelector: 'widget-bms',
        path: 'self.electrical.batteries.battery-2.current',
        enabled: true
      }
    ];

    (component as unknown as {
      data: {
        title: string;
        widget: IWidget;
        seriesDefinitions: IKipSeriesDefinition[];
      };
    }).data = {
      title: 'Battery History',
      widget,
      seriesDefinitions: bmsSeries
    };

    const soc1 = await (component as unknown as {
      buildDatasetForSeries: (series: IKipSeriesDefinition, index: number) => Promise<{
        borderColor: string;
        borderDash?: number[];
      } | null>;
    }).buildDatasetForSeries(bmsSeries[0], 0);

    const current1 = await (component as unknown as {
      buildDatasetForSeries: (series: IKipSeriesDefinition, index: number) => Promise<{
        borderColor: string;
        borderDash?: number[];
      } | null>;
    }).buildDatasetForSeries(bmsSeries[1], 1);

    const soc2 = await (component as unknown as {
      buildDatasetForSeries: (series: IKipSeriesDefinition, index: number) => Promise<{
        borderColor: string;
        borderDash?: number[];
      } | null>;
    }).buildDatasetForSeries(bmsSeries[2], 2);

    const current2 = await (component as unknown as {
      buildDatasetForSeries: (series: IKipSeriesDefinition, index: number) => Promise<{
        borderColor: string;
        borderDash?: number[];
      } | null>;
    }).buildDatasetForSeries(bmsSeries[3], 3);

    expect(soc1?.borderColor).toBe(theme.blue);
    expect(soc2?.borderColor).toBe(theme.blue);
    expect(current1?.borderColor).toBe(theme.green);
    expect(current2?.borderColor).toBe(theme.green);

    expect(soc1?.borderDash).toBeUndefined();
    expect(current1?.borderDash).toBeUndefined();
    expect(soc2?.borderDash).toEqual([6, 4]);
    expect(current2?.borderDash).toEqual([6, 4]);
  });

  it('builds dual y-axes for BMS charts and colors axis titles by metric', () => {
    (component as unknown as {
      pendingDatasets: {
        yAxisID?: string;
      }[];
    }).pendingDatasets = [{ yAxisID: 'ySoc' }];

    const scales = (component as unknown as {
      buildYScales: (unitLabel: string) => Record<string, unknown>;
    }).buildYScales('');

    expect(scales['ySoc']).toBeDefined();
    expect(scales['yCurrent']).toBeDefined();
    expect(scales['y']).toBeUndefined();
    expect((scales['ySoc'] as {
      title?: {
        color?: string;
      };
    }).title?.color).toBe(theme.blue);
    expect((scales['yCurrent'] as {
      title?: {
        color?: string;
      };
    }).title?.color).toBe(theme.green);
  });

  it('classifies solar panelPower/current on dual axes, converts power W to kW, and keeps first-entity lines solid', async () => {
    valuesOfMock.mockImplementation(({ path }: IKipSeriesDefinition) =>
      Promise.resolve([{ timestamp: 1000, value: path.includes('panelPower') ? 8200 : 12.5 }]));

    const panelPowerSeries: IKipSeriesDefinition = {
      seriesId: 'widget-solar-1:solar:charger-1:panelPower:default',
      datasetUuid: 'widget-solar-1:solar:charger-1:panelPower:default',
      ownerWidgetUuid: 'widget-solar-1',
      ownerWidgetSelector: 'widget-solar-charger',
      path: 'self.electrical.solar.charger-1.panelPower',
      enabled: true
    };
    const currentSeries: IKipSeriesDefinition = {
      seriesId: 'widget-solar-1:solar:charger-1:current:default',
      datasetUuid: 'widget-solar-1:solar:charger-1:current:default',
      ownerWidgetUuid: 'widget-solar-1',
      ownerWidgetSelector: 'widget-solar-charger',
      path: 'self.electrical.solar.charger-1.current',
      enabled: true
    };

    const panelPowerDataset = await (component as unknown as {
      buildDatasetForSeries: (series: IKipSeriesDefinition, index: number) => Promise<{
        data: {
          x: number;
          y: number;
        }[];
        borderColor: string;
        yAxisID: string;
        borderDash?: number[];
      } | null>;
    }).buildDatasetForSeries(panelPowerSeries, 0);

    const currentDataset = await (component as unknown as {
      buildDatasetForSeries: (series: IKipSeriesDefinition, index: number) => Promise<{
        data: {
          x: number;
          y: number;
        }[];
        borderColor: string;
        yAxisID: string;
        borderDash?: number[];
      } | null>;
    }).buildDatasetForSeries(currentSeries, 1);

    expect(panelPowerDataset).not.toBeNull();
    expect(currentDataset).not.toBeNull();
    expect(panelPowerDataset?.data[0].y).toBe(8.2);
    expect(panelPowerDataset?.yAxisID).toBe('yPower');
    expect(currentDataset?.yAxisID).toBe('yCurrent');
    expect(panelPowerDataset?.borderDash).toBeUndefined();
    expect(currentDataset?.borderDash).toBeUndefined();
    expect(panelPowerDataset?.borderColor).toBe(theme.blue);
    expect(currentDataset?.borderColor).toBe(theme.green);
  });

  it('does not apply convertUnitTo override for dual-axis series when path config is provided', async () => {
    const panelPowerSeries: IKipSeriesDefinition = {
      seriesId: 'widget-solar-1:solar:charger-1:panelPower:default',
      datasetUuid: 'widget-solar-1:solar:charger-1:panelPower:default',
      ownerWidgetUuid: 'widget-solar-1',
      ownerWidgetSelector: 'widget-solar-charger',
      path: 'self.electrical.solar.charger-1.panelPower',
      enabled: true
    };

    (component as unknown as {
      data: {
        title: string;
        widget: IWidget;
        seriesDefinitions: IKipSeriesDefinition[];
      };
    }).data = {
      title: 'Solar History',
      widget: {
        uuid: 'widget-solar-1',
        type: 'widget-solar-charger',
        config: {
          title: 'Solar Charger',
          convertUnitTo: 'kW'
        }
      } as IWidget,
      seriesDefinitions: [panelPowerSeries]
    };

    const dataset = await (component as unknown as {
      buildDatasetForSeries: (series: IKipSeriesDefinition, index: number) => Promise<{
        data: {
          x: number;
          y: number;
        }[];
        yAxisID: string;
      } | null>;
    }).buildDatasetForSeries(panelPowerSeries, 0);

    expect(convertToUnitMock).not.toHaveBeenCalled();
    expect(dataset?.yAxisID).toBe('yPower');
    expect(dataset?.data[0]?.y).toBeCloseTo(0.0145);
  });

  it('builds dual y-axes for solar charts and colors axis titles by metric', () => {
    (component as unknown as {
      data: {
        widget: IWidget;
      };
      pendingDatasets: {
        yAxisID?: string;
      }[];
    }).data = {
      widget: {
        uuid: 'widget-solar-1',
        type: 'widget-solar-charger',
        config: {
          title: 'Solar Charger'
        }
      } as IWidget
    };

    (component as unknown as {
      pendingDatasets: {
        yAxisID?: string;
      }[];
    }).pendingDatasets = [{ yAxisID: 'yPower' }, { yAxisID: 'yCurrent' }];

    const scales = (component as unknown as {
      buildYScales: (unitLabel: string) => Record<string, unknown>;
    }).buildYScales('');

    expect(scales['yPower']).toBeDefined();
    expect(scales['yCurrent']).toBeDefined();
    expect(scales['y']).toBeUndefined();
    expect((scales['yPower'] as {
      title?: {
        color?: string;
      };
    }).title?.color).toBe(theme.blue);
    expect((scales['yCurrent'] as {
      title?: {
        color?: string;
      };
    }).title?.color).toBe(theme.green);
  });

  it('reads the concrete series of each template, by device then by metric order', async () => {
    const solar = (device: string, metric: string): IKipSeriesDefinition => ({
      ...seriesDefinitions[0],
      path: `electrical.solar.${device}.${metric}`
    });
    concreteSeriesMock.mockResolvedValueOnce([
      solar('charger-2', 'current'),
      solar('charger-1', 'current'),
      solar('charger-2', 'panelPower'),
      solar('charger-1', 'panelPower')
    ]).mockResolvedValueOnce([]);

    await component.loadHistoryDatasets();

    expect(concreteSeriesMock).toHaveBeenCalledWith(seriesDefinitions[0], 'PT1H');
    expect(valuesOfMock.mock.calls.map(call => (call[0] as IKipSeriesDefinition).path)).toEqual([
      'electrical.solar.charger-1.panelPower',
      'electrical.solar.charger-1.current',
      'electrical.solar.charger-2.panelPower',
      'electrical.solar.charger-2.current'
    ]);
  });

  it('reads the series and their values again for the period chosen', async () => {
    (component as unknown as { setPeriod: (period: string) => void }).setPeriod('PT8H');

    await vi.waitFor(() => expect(valuesOfMock).toHaveBeenCalledWith(seriesDefinitions[1], 'PT8H'));
    expect(concreteSeriesMock).toHaveBeenCalledWith(seriesDefinitions[0], 'PT8H');
  });

  it('writes the numbers of the axes as the browser does, without the noise of their calculation', () => {
    const tick = (value: number, unit: string) => (component as unknown as { formatAxisTick: (value: number, unit: string) => string }).formatAxisTick(value, unit);
    expect(tick(0.1 + 0.2, 'kW')).toBe(`${formatNumber(0.3, 1)} kW`);
    expect(tick(0.0005, 'kW')).toBe(`${formatNumber(0.0005, 4)} kW`);
    expect(tick(40, '%')).toBe('40%');
  });

  it('builds AC scales with frequency on the left axis', () => {
    (component as unknown as {
      data: {
        widget: IWidget;
      };
      pendingDatasets: {
        yAxisID?: string;
      }[];
      buildYScales: (unitLabel: string) => Record<string, unknown>;
    }).data = {
      widget: {
        uuid: 'widget-ac-1',
        type: 'widget-ac',
        config: {
          title: 'AC'
        }
      } as IWidget
    };

    (component as unknown as {
      pendingDatasets: {
        yAxisID?: string;
      }[];
    }).pendingDatasets = [{ yAxisID: 'yVoltage' }, { yAxisID: 'yCurrent' }, { yAxisID: 'yFrequency' }];

    const scales = (component as unknown as {
      buildYScales: (unitLabel: string) => Record<string, unknown>;
    }).buildYScales('');

    expect(scales['yVoltage']).toBeDefined();
    expect(scales['yCurrent']).toBeDefined();
    expect(scales['yFrequency']).toBeDefined();
    expect((scales['yVoltage'] as { position?: string }).position).toBe('left');
    expect((scales['yCurrent'] as { position?: string }).position).toBe('right');
    expect((scales['yFrequency'] as { position?: string }).position).toBe('left');
  });
});
