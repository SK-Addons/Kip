import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import type { HarnessLoader } from '@angular/cdk/testing';
import { MatAutocompleteHarness } from '@angular/material/autocomplete/testing';
import { MatButtonHarness } from '@angular/material/button/testing';
import { MatCheckboxHarness } from '@angular/material/checkbox/testing';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldHarness } from '@angular/material/form-field/testing';
import { MatInputHarness } from '@angular/material/input/testing';
import { MatSelectHarness } from '@angular/material/select/testing';
import { MatTabGroupHarness } from '@angular/material/tabs/testing';
import { cloneDeep, merge } from 'lodash-es';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ConfigService } from '../../../core/config/config.service';
import { DataService } from '../../../core/data/data.service';
import { UnitsService } from '../../../core/data/units.service';
import type { IWidgetSvcConfig } from '../../../core/interfaces/widgets-interface';
import { ThemeService } from '../../../core/theme/theme.service';
import type { WidgetOptions } from '../../../core/widget/widget-options';
import * as horizon from '../../../widgets/horizon/widget-horizon.config';
import * as numeric from '../../../widgets/numeric/widget-numeric.config';
import * as switchPanel from '../../../widgets/boolean-switch/widget-boolean-switch.config';
import * as radial from '../../../widgets/gauge-ng-radial/widget-gauge-ng-radial.config';
import * as steel from '../../../widgets/gauge-steel/widget-gauge-steel.config';
import * as windsteer from '../../../widgets/windsteer/widget-windsteer.config';
import { ensureTestIconsReady } from '../../../../test-helpers/icon-test-utils';
import { WidgetOptionsDialogComponent, type WidgetOptionsDialogData } from './widget-options-dialog.component';

const DEPTH = 'self.environment.depth.belowKeel';
const SPEED = 'self.navigation.speedOverGround';
const OTHER_VESSEL = 'vessels.urn:mrn:imo:mmsi:123.navigation.speedOverGround';
const SWITCH = 'self.electrical.switches.pump.state';
const NUMERIC = 'self.red.autoLights.state';
const LAMP = 'self.electrical.switches.lamp.state';
const PATHS: Record<string, { sources: string[]; meta?: object; type?: string; put?: boolean }> = {
  [SWITCH]: { sources: ['n2k.1'], type: 'boolean', put: true },
  [NUMERIC]: { sources: ['node-red.1'], put: true },
  [LAMP]: { sources: ['n2k.1'], type: 'boolean' },
  [DEPTH]: {
    sources: ['n2k.35'],
    meta: { units: 'm', description: 'Depth below keel', displayName: 'Keel Depth', displayScale: { lower: 1, upper: 20, type: 'linear' } }
  },
  [SPEED]: { sources: ['gps.1', 'gps.2'], meta: { units: 'm/s', description: 'Speed' } },
  [OTHER_VESSEL]: { sources: ['ais'], meta: { units: 'm/s' } }
};

describe('WidgetOptionsDialogComponent', () => {
  const close = vi.fn<(config?: IWidgetSvcConfig) => void>();
  const disablePathValidation = signal(false);
  let fixture: ComponentFixture<WidgetOptionsDialogComponent>;
  let loader: HarnessLoader;
  let data: WidgetOptionsDialogData;

  const open = async (widget: { DEFAULT_CONFIG: IWidgetSvcConfig; OPTIONS: WidgetOptions<never> }, saved: object = {}) => {
    data = { config: merge(cloneDeep(widget.DEFAULT_CONFIG), saved), options: widget.OPTIONS as WidgetOptions, title: 'Widget Options' };
    fixture = TestBed.createComponent(WidgetOptionsDialogComponent);
    loader = TestbedHarnessEnvironment.loader(fixture);
    await fixture.whenStable();
  };
  const numericWith = (path: object, config: object = {}) => open(numeric, { ...config, paths: { numericPath: path } });
  const checkbox = (label: string | RegExp) => loader.getHarness(MatCheckboxHarness.with({ label }));
  const input = async (label: string) => (await (await loader.getHarness(MatFormFieldHarness.with({ floatingLabelText: label }))).getControl(MatInputHarness))!;
  const select = async (label: string) => (await (await loader.getHarness(MatFormFieldHarness.with({ floatingLabelText: label }))).getControl(MatSelectHarness))!;
  const errorsOf = async (label: string | RegExp) => (await loader.getHarness(MatFormFieldHarness.with({ floatingLabelText: label }))).getTextErrors();
  const showPaths = async () => (await loader.getHarness(MatTabGroupHarness)).selectTab({ label: /Paths/ });
  const saveButton = () => loader.getHarness(MatButtonHarness.with({ text: 'Save' }));
  const save = async () => {
    await (await saveButton()).click();
    return close.mock.lastCall?.[0];
  };
  /** Types a path, then waits as long as the dialog does before it takes the path as chosen. */
  const typePath = async (path: string) => {
    const field = await loader.getHarness(MatAutocompleteHarness);
    await field.clear();
    await field.enterText(path);
    vi.advanceTimersByTime(400);
    await fixture.whenStable();
  };

  beforeEach(() => {
    close.mockReset();
    // Only the timer of the typing delay: the test harnesses need the others.
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    disablePathValidation.set(false);
    TestBed.configureTestingModule({
      imports: [WidgetOptionsDialogComponent],
      providers: [
        { provide: MAT_DIALOG_DATA, useFactory: () => data },
        { provide: MatDialogRef, useValue: { close } },
        { provide: ConfigService, useValue: { disablePathValidation } },
        { provide: ThemeService, useValue: { configurableThemeColors: [{ label: 'Contrast', value: 'contrast' }, { label: 'Blue', value: 'blue' }] } },
        {
          provide: DataService, useValue: {
            getPathsAndMetaByType: (type: string, putOnly: boolean, _zones: boolean, ownOnly: boolean) => Object.entries(PATHS)
              .filter(([path, known]) => (known.type ?? 'number') === type && (!putOnly || known.put) && (!ownOnly || path.startsWith('self.')))
              .map(([path, { meta }]) => ({ path, meta })),
            getPathObject: (path: string) => PATHS[path] ? { sources: Object.fromEntries(PATHS[path].sources.map(source => [source, {}])) } : null,
            getPathMeta: (path: string) => PATHS[path]?.meta ?? null
          }
        },
        {
          provide: UnitsService, useValue: {
            skBaseUnits: [
              { unit: 'm/s', properties: { display: 'm/s', quantity: 'Speed', quantityDisplay: 'v', description: '' } },
              { unit: 'm', properties: { display: 'm', quantity: 'Length', quantityDisplay: 'l', description: '' } }
            ],
            getConversionsForPath: (path: string) => path === DEPTH
              ? { base: 'feet', conversions: [{ group: 'Length', units: [{ measure: 'm', description: 'Metres' }, { measure: 'feet', description: 'Feet' }] }] }
              : { base: 'knots', conversions: [{ group: 'Speed', units: [{ measure: 'knots', description: 'Knots' }] }] },
            convertToUnit: (_unit: string, value: number) => value * 3
          }
        }
      ]
    });
    ensureTestIconsReady();
  });
  afterEach(() => {
    fixture.destroy();
    vi.useRealTimers();
  });

  describe('options', () => {
    const known = { path: DEPTH, source: 'default', convertUnitTo: 'm' };

    it('saves what the user changed and keeps the rest of the config', async () => {
      await numericWith(known, { displayName: 'Depth' });

      await (await input('Widget Label')).setValue('Keel');
      await (await input('Decimal Places')).setValue('2');
      await (await checkbox('Show Min recorded value')).check();
      await (await select('Color')).open();
      await (await select('Color')).clickOptions({ text: 'Blue' });

      expect(await save()).toEqual({
        ...merge(cloneDeep(numeric.DEFAULT_CONFIG), { paths: { numericPath: known } }),
        displayName: 'Keel', numDecimal: 2, showMin: true, color: 'blue'
      });
    });

    it('does not save a number outside its limits, and says why', async () => {
      await numericWith(known);

      await (await input('Decimal Places')).setValue('9');

      expect(await errorsOf('Decimal Places')).toEqual(['Enter a number from 0 to 5.']);
      expect(await (await saveButton()).isDisabled()).toBe(true);
      await (await input('Decimal Places')).setValue('');
      expect(await (await saveButton()).isDisabled()).toBe(true);
    });

    it('disables an option that another one makes useless, and keeps its value', async () => {
      await open(horizon, { gauge: { invertPitch: true } });

      await (await checkbox('Show Pitch')).uncheck();

      expect(await (await checkbox('Reverse Pitch Axis')).isDisabled()).toBe(true);
      expect(await (await checkbox('Reverse Heel Axis')).isDisabled()).toBe(false);
      expect((await save())?.gauge).toMatchObject({ showPitch: false, invertPitch: true });
    });

    it('shows its groups and hints in the order declared', async () => {
      await open(windsteer);
      const texts = [...(fixture.nativeElement as HTMLElement).querySelectorAll('.options-section-title, .options-section-hint')];

      expect(texts.map(element => element.textContent?.trim())).toEqual([
        'Wind Guides', 'Compass Markers', 'The markers below need Advanced Compass Mode.', 'Corner Readouts'
      ]);
    });
  });

  describe('paths', () => {
    it('has no Paths tab when the user can configure no path', async () => {
      await open(horizon);

      expect(await (await loader.getHarness(MatTabGroupHarness)).getTabs({ label: /Paths/ })).toEqual([]);
    });

    it('marks the Paths tab and does not save while a required path is missing', async () => {
      await open(numeric);

      const [tab] = await (await loader.getHarness(MatTabGroupHarness)).getTabs({ label: /Paths/ });
      expect(await tab.getLabel()).toContain('(has errors)');
      expect(await (await saveButton()).isDisabled()).toBe(true);
    });

    it('accepts an empty path when the widget can do without it, not an unknown one', async () => {
      await open(windsteer, { paths: Object.fromEntries(Object.keys(windsteer.DEFAULT_CONFIG.paths!).map(key => [key, { path: '' }])) });
      expect(await (await saveButton()).isDisabled()).toBe(false);

      await showPaths();
      await typePath('self.not.published');

      expect(await errorsOf(/Signal K Path/)).toEqual(['Path not recognized. Please enter a path from the server\'s published list.']);
      expect(await (await saveButton()).isDisabled()).toBe(true);
    });

    it('takes the source, unit, name and scale of the path chosen', async () => {
      await open({ ...numeric, DEFAULT_CONFIG: { ...numeric.DEFAULT_CONFIG, displayScale: { lower: 0, upper: 100, type: 'linear' } } });
      await showPaths();

      await typePath(DEPTH);

      const saved = await save();
      expect(saved?.paths).toMatchObject({ numericPath: { path: DEPTH, source: 'default', convertUnitTo: 'feet', sampleTime: 500 } });
      expect(saved).toMatchObject({ displayName: 'Keel Depth', displayScale: { lower: 3, upper: 60, type: 'linear' } });
    });

    it('asks for the source when the path has several', async () => {
      await numericWith({ path: SPEED, source: 'default', convertUnitTo: 'knots' });
      expect(await (await saveButton()).isDisabled()).toBe(true);

      await showPaths();
      const source = await select('Data Source');
      await source.open();
      expect(await Promise.all((await source.getOptions()).map(option => option.getText()))).toEqual(['gps.1', 'gps.2']);
      await source.clickOptions({ text: 'gps.2' });

      expect((await save())?.paths).toMatchObject({ numericPath: { source: 'gps.2', convertUnitTo: 'knots' } });
    });

    it('disables the source, sample time and unit of a path without data', async () => {
      await numericWith({ path: 'self.gone', source: 'default', convertUnitTo: 'm' });
      await showPaths();

      expect(await (await select('Data Source')).isDisabled()).toBe(true);
      expect(await (await input('Sample Time')).isDisabled()).toBe(true);
      expect(await (await select('Display Format')).isDisabled()).toBe(true);
    });

    it('takes a path of another vessel only when not restricted to the own one', async () => {
      await numericWith({ path: OTHER_VESSEL, source: 'default', convertUnitTo: 'knots' }, { filterSelfPaths: false });
      expect(await (await saveButton()).isDisabled()).toBe(false);

      await showPaths();
      await (await checkbox('Restrict to own vessel')).check();

      expect(await (await saveButton()).isDisabled()).toBe(true);
    });

    it('saves an unpublished path when path validation is off', async () => {
      disablePathValidation.set(true);
      await numericWith({ path: 'self.not.yet', source: 'default', convertUnitTo: 'm' });

      expect((await save())?.paths).toMatchObject({ numericPath: { path: 'self.not.yet' } });
    });

    it('offers every path when it opens on a saved one, then those that match what is typed', async () => {
      await numericWith({ path: DEPTH, source: 'default', convertUnitTo: 'm' });
      await showPaths();
      const field = await loader.getHarness(MatAutocompleteHarness);

      await field.focus();
      expect(await field.getOptions()).toHaveLength(3);

      await field.clear();
      await field.enterText('speed');
      expect(await Promise.all((await field.getOptions()).map(option => option.getText()))).toEqual([expect.stringContaining(SPEED)]);
    });

    it('lists the paths of the unit filtered on, and keeps the filter while typing', async () => {
      await numericWith({ path: '' });
      await showPaths();
      const filter = await select('Filter');
      await filter.open();
      await filter.clickOptions({ text: 'Length: m' });

      const field = await loader.getHarness(MatAutocompleteHarness);
      await field.enterText('self');

      expect(await Promise.all((await field.getOptions()).map(option => option.getText()))).toEqual([expect.stringContaining(DEPTH)]);
      expect(await filter.getValueText()).toBe('Length: m');
    });
  });

  it('shows and checks an option only while it has a meaning, and keeps its value', async () => {
    const labels = async () => Promise.all((await loader.getAllHarnesses(MatFormFieldHarness)).map(field => field.getLabel()));
    await open(radial, { paths: { gaugePath: { path: DEPTH, source: 'default', convertUnitTo: 'm' } }, gauge: { ...radial.DEFAULT_CONFIG.gauge!, subType: 'capacity', scaleStart: 400 } });
    expect(await labels()).toContain('Progress Bar Start Angle');
    expect(await labels()).not.toContain('Progress Bar Start Position');
    expect(await errorsOf('Progress Bar Start Angle')).toEqual(['Enter a number from 1 to 360.']);

    const type = await select('Gauge Type');
    await type.open();
    await type.clickOptions({ text: 'Measuring' });

    expect(await labels()).toContain('Progress Bar Start Position');
    expect(await labels()).not.toContain('Progress Bar Start Angle');
    expect((await save())?.gauge).toMatchObject({ subType: 'measuring', scaleStart: 400 });
  });

  it('gives options a tab of their own', async () => {
    await open(steel, { paths: { gaugePath: { path: DEPTH, source: 'default', convertUnitTo: 'm' } } });

    await (await loader.getHarness(MatTabGroupHarness)).selectTab({ label: 'Settings' });
    const size = await select('Dial Size');
    await size.open();
    await size.clickOptions({ text: '1/4' });

    expect((await save())?.gauge?.radialSize).toBe('quarter');
  });

  describe('list of items', () => {
    const control = (id: string, change: Partial<switchPanel.SwitchControl> = {}): switchPanel.SwitchControl => ({
      id, label: id, type: 'toggle', color: 'blue', numeric: false, path: { path: SWITCH, source: 'default', sampleTime: 500 }, ...change
    });
    const openPanel = async (...controls: switchPanel.SwitchControl[]) => {
      await open(switchPanel, { controls });
      await (await loader.getHarness(MatTabGroupHarness)).selectTab({ label: /Controls/ });
    };
    const press = async (name: string, index = 0) => {
      (fixture.nativeElement as HTMLElement).querySelectorAll<HTMLButtonElement>(`button[aria-label="${name}"]`)[index].click();
      await fixture.whenStable();
    };
    const savedControls = async () => ((await save()) as switchPanel.SwitchPanelConfig).controls;

    it('adds an item, which needs its label and its path before Save', async () => {
      await openPanel();

      await press('Add control');
      expect(await (await saveButton()).isDisabled()).toBe(true);
      expect(await errorsOf('Label')).toEqual(['Label is required.']);
      await (await input('Label')).setValue('Pump');
      await typePath(SWITCH);

      expect(await savedControls()).toEqual([
        { id: expect.any(String), label: 'Pump', type: 'toggle', color: 'contrast', numeric: false, path: { path: SWITCH, source: 'default', sampleTime: 500 } }
      ]);
    });

    it('orders and deletes items, each with its path', async () => {
      const lamp = control('lamp', { type: 'indicator', path: { path: LAMP, source: 'default', sampleTime: 500 } });
      await openPanel(control('pump'), lamp, control('fan'));

      await press('Move control up in the list', 0);
      await press('Delete control', 2);

      expect(await savedControls()).toEqual([lamp, control('pump')]);
    });

    it('keeps the field of an item on it when the list changes', async () => {
      await openPanel(control('pump'), control('fan'));

      await press('Delete control', 0);
      await (await input('Label')).setValue('Vent');

      expect((await savedControls()).map(({ id, label }) => [id, label])).toEqual([['fan', 'Vent']]);
    });

    it('takes the source of a path once another option makes it suit', async () => {
      await openPanel(control('red', { path: { path: null, source: 'default', sampleTime: 500 } }));

      await typePath(NUMERIC);
      expect(await (await saveButton()).isDisabled()).toBe(true);
      await (await checkbox('Use numeric path')).check();
      await fixture.whenStable();

      expect((await savedControls())[0].path).toEqual({ path: NUMERIC, source: 'default', sampleTime: 500 });
    });

    it('accepts the paths that suit the other options of the item', async () => {
      await openPanel(control('lamp', { type: 'indicator', path: { path: LAMP, source: 'default', sampleTime: 500 } }));
      expect(await (await saveButton()).isDisabled()).toBe(false);

      const type = await select('Type');
      await type.open();
      await type.clickOptions({ text: 'Toggle' }); // the lamp takes no command
      expect(await (await saveButton()).isDisabled()).toBe(true);

      await typePath(SWITCH);
      expect(await (await saveButton()).isDisabled()).toBe(false);
      await (await checkbox('Use numeric path')).check();
      expect(await (await saveButton()).isDisabled()).toBe(true);
    });
  });
});
