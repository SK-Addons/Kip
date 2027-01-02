import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import type { HarnessLoader } from '@angular/cdk/testing';
import { MatAutocompleteHarness } from '@angular/material/autocomplete/testing';
import { MatButtonHarness } from '@angular/material/button/testing';
import { MatCheckboxHarness } from '@angular/material/checkbox/testing';
import { MatChipOptionHarness } from '@angular/material/chips/testing';
import { MatSlideToggleHarness } from '@angular/material/slide-toggle/testing';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldHarness } from '@angular/material/form-field/testing';
import { MatInputHarness } from '@angular/material/input/testing';
import { MatMenuHarness } from '@angular/material/menu/testing';
import { MatSelectHarness } from '@angular/material/select/testing';
import { MatTabGroupHarness } from '@angular/material/tabs/testing';
import { cloneDeep, get, merge } from 'lodash-es';
import { EMPTY, Subject } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ConfigService } from '../../../core/config/config.service';
import { DragStateService } from '../../../core/dashboard/drag-state.service';
import { DataService } from '../../../core/data/data.service';
import { PathDiscoveryService } from '../../../core/data/path-discovery.service';
import { UnitsService } from '../../../core/data/units.service';
import type { WidgetConfig } from '../../../core/widget/widget-config';
import { PluginConfigClientService } from '../../../core/plugin/plugin-config-client.service';
import { AutopilotApiClientService } from '../../../core/signalk/autopilot-api-client.service';
import { ThemeService } from '../../../core/theme/theme.service';
import { ToastService } from '../../../core/ui/toast.service';
import type { WidgetConfigFile } from '../../../core/widget/widget-definition';
import type { WidgetOptions } from '../../../core/widget/widget-options';
import type { WidgetPaths } from '../../../core/widget/widget-paths';
import * as horizon from '../../../widgets/horizon/widget-horizon.config';
import * as numeric from '../../../widgets/numeric/widget-numeric.config';
import * as switchPanel from '../../../widgets/boolean-switch/widget-boolean-switch.config';
import * as zonesPanel from '../../../widgets/zones-state-panel/widget-zones-state-panel.config';
import * as radial from '../../../widgets/radial/widget-radial.config';
import * as position from '../../../widgets/position/widget-position.config';
import * as steel from '../../../widgets/gauge-steel/widget-gauge-steel.config';
import * as alternator from '../../../widgets/alternator/widget-alternator.config';
import * as autopilot from '../../../widgets/autopilot/widget-autopilot.config';
import * as bms from '../../../widgets/bms/widget-bms.config';
import * as chart from '../../../widgets/data-chart/widget-data-chart.config';
import * as datetime from '../../../widgets/datetime/widget-datetime.config';
import * as racerLine from '../../../widgets/racer-line/widget-racer-line.config';
import * as radar from '../../../widgets/ais-radar/widget-ais-radar.config';
import * as solar from '../../../widgets/solar-charger/widget-solar-charger.config';
import * as windsteer from '../../../widgets/windsteer/widget-windsteer.config';
import * as label from '../../../widgets/label/widget-label.config';
import { ensureTestIconsReady } from '../../../../test-helpers/icon-test-utils';
import { DialogShellComponent, type DialogShellData } from '../../shared/dialog-shell/dialog-shell.component';
import { loadOwnControls, WIDGET_OPTIONS_FORM_DATA, WidgetOptionsFormComponent } from './widget-options-form.component';

const DEPTH = 'self.environment.depth.belowKeel';
const SPEED = 'self.navigation.speedOverGround';
const OTHER_VESSEL = 'vessels.urn:mrn:imo:mmsi:123.navigation.speedOverGround';
const SWITCH = 'self.electrical.switches.pump.state';
const NUMERIC = 'self.red.autoLights.state';
const LAMP = 'self.electrical.switches.lamp.state';
/** It sent values, and sends none now. */
const TURNED_OFF = 'self.performance.boatSpeedDamped';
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

const unit = (measure: string, name: string) => ({ measure, name, symbol: name });
const LENGTH_UNITS = { group: 'Length', units: [unit('m', 'Metres'), unit('feet', 'Feet')] };
const SPEED_UNITS = { group: 'Speed', units: [unit('knots', 'Knots'), unit('kph', 'Km/h')] };
const TEXT_UNITS = { group: 'Other', units: [unit('text', 'Text')] };
const DEVICE_PATHS = ['self.electrical.batteries.house.voltage', 'self.electrical.batteries.start.voltage', 'self.electrical.solar.roof.power', 'self.electrical.solar.bow.power'];

describe('WidgetOptionsFormComponent', () => {
  const autopilotApi = { listDevices: vi.fn(), getInfo: vi.fn() };
  const toast = vi.fn();
  let undo = new Subject<void>();
  const close = vi.fn<(config?: WidgetConfig) => void>();
  const disablePathValidation = signal(false);
  let fixture: ComponentFixture<DialogShellComponent>;
  let loader: HarnessLoader;
  let data: DialogShellData;

  const open = async (widget: { DEFAULT_CONFIG: WidgetConfig; OPTIONS?: WidgetOptions<never>; PATHS?: WidgetPaths }, saved: object = {}, adding = false) => {
    // In the dialog shell, as DialogService shows it.
    data = {
      title: 'Widget Options', content: WidgetOptionsFormComponent, action: 'Save',
      providers: [{ provide: WIDGET_OPTIONS_FORM_DATA, useValue: { config: merge(cloneDeep(widget.DEFAULT_CONFIG), saved), widget: widget as WidgetConfigFile, adding } }]
    };
    await loadOwnControls(widget.OPTIONS ?? []);
    fixture = TestBed.createComponent(DialogShellComponent);
    loader = TestbedHarnessEnvironment.loader(fixture);
    await fixture.whenStable();
  };
  const numericWith = (path: object, config: object = {}) => open(numeric, { ...config, paths: { numericPath: path } });
  const checkbox = (label: string | RegExp) => loader.getHarness(MatCheckboxHarness.with({ label }));
  const toggle = (label: string | RegExp) => loader.getHarness(MatSlideToggleHarness.with({ label }));
  const input = async (label: string) => (await (await loader.getHarness(MatFormFieldHarness.with({ floatingLabelText: label }))).getControl(MatInputHarness))!;
  const select = async (label: string) => (await (await loader.getHarness(MatFormFieldHarness.with({ floatingLabelText: label }))).getControl(MatSelectHarness))!;
  const errorsOf = async (label: string | RegExp) => (await loader.getHarness(MatFormFieldHarness.with({ floatingLabelText: label }))).getTextErrors();
  const hintsOf = async (label: string | RegExp) => (await loader.getHarness(MatFormFieldHarness.with({ floatingLabelText: label }))).getTextHints();
  const unitSelect = () => loader.getHarness(MatSelectHarness.with({ ancestor: 'path-unit' }));
  const showData = async () => (await loader.getHarness(MatTabGroupHarness)).selectTab({ label: /Data/ });
  const saveButton = () => loader.getHarness(MatButtonHarness.with({ text: 'Save' }));
  const save = async () => {
    await (await saveButton()).click();
    return close.mock.lastCall?.[0];
  };
  /** Save stays enabled: with an error, it does not close the dialog. */
  const cannotSave = async () => {
    const closes = close.mock.calls.length;
    await (await saveButton()).click();
    return close.mock.calls.length === closes;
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
    undo = new Subject<void>();
    toast.mockReset().mockImplementation(() => ({ onAction: () => undo, dismiss: vi.fn() }));
    // Only the timer of the typing delay: the test harnesses need the others.
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    disablePathValidation.set(false);
    TestBed.configureTestingModule({
      imports: [DialogShellComponent],
      providers: [
        { provide: MAT_DIALOG_DATA, useFactory: () => data },
        { provide: MatDialogRef, useValue: { close } },
        DragStateService,
        { provide: ToastService, useValue: { undo: toast } },
        {
          provide: PathDiscoveryService, useValue: {
            register: ({ patterns }: { patterns: string[] }) => patterns[0],
            unregister: () => undefined,
            changes: () => EMPTY,
            activePaths: (token: string) => new Set(DEVICE_PATHS.filter(path => path.startsWith(token.replace('*', ''))))
          }
        },
        { provide: AutopilotApiClientService, useValue: autopilotApi },
        { provide: PluginConfigClientService, useValue: { getPlugin: async () => ({ ok: false }) } },
        { provide: ConfigService, useValue: { disablePathValidation } },
        { provide: ThemeService, useValue: { configurableThemeColors: [{ label: 'Contrast', value: 'contrast' }, { label: 'Blue', value: 'blue' }] } },
        {
          provide: DataService, useValue: {
            getPathsAndMetaByType: (type: string, putOnly: boolean, _zones: boolean, ownOnly: boolean) => Object.entries(PATHS)
              .filter(([path, known]) => (known.type ?? 'number') === type && (!putOnly || known.put) && (!ownOnly || path.startsWith('self.')))
              .map(([path, { meta }]) => ({ path, meta })),
            hasData: (path: string) => path in PATHS || path === TURNED_OFF,
            hasValueNow: (path: string) => path in PATHS,
            getPathObject: (path: string) => PATHS[path] ? {
              type: PATHS[path].type ?? 'number',
              sources: Object.fromEntries(PATHS[path].sources.map((source, at) => [source, { sourceValue: at, sourceTimestamp: '2027-01-01T10:00:00Z' }]))
            } : null,
            getCachedPaths: () => [],
            getPathMeta: (path: string) => PATHS[path]?.meta ?? null
          }
        },
        {
          provide: UnitsService, useValue: {
            getSymbol: () => '',
            getConversions: () => [SPEED_UNITS, LENGTH_UNITS],
            getConversionsForPath: (path: string, asNumber?: boolean) => path === DEPTH
              ? { base: 'feet', conversions: asNumber ? [LENGTH_UNITS] : [LENGTH_UNITS, TEXT_UNITS] }
              : { base: 'knots', conversions: [SPEED_UNITS] },
            convertToUnit: (_unit: string, value: number) => value * 3,
            convertBetween: (from: string, to: string, value: number) => [from, to].some(unit => !['m', 'feet', 'knots', 'kph'].includes(unit)) ? null : value / (from === 'feet' ? 3 : 1) * (to === 'feet' ? 3 : 1) * (from === 'knots' ? 2 : 1) / (to === 'knots' ? 2 : 1)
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
      await numericWith(known, { title: 'Depth' });

      await (await input('Title')).setValue('Keel');
      await (await input('Decimal Places')).setValue('2');
      await (await toggle('Show Min recorded value')).check();
      (fixture.nativeElement as HTMLElement).querySelector<HTMLButtonElement>('[role="radio"][aria-label="Blue"]')!.click();

      expect(await save()).toEqual({
        ...merge(cloneDeep(numeric.DEFAULT_CONFIG), { paths: { numericPath: known } }),
        title: 'Keel', numDecimal: 2, showMin: true, color: 'blue'
      });
    });

    it('saves from the Enter key in a field, as from Save', async () => {
      await numericWith(known);

      await (await input('Title')).setValue('Keel');
      (fixture.nativeElement as HTMLElement).querySelector('form')!.requestSubmit();

      expect(close.mock.lastCall?.[0]).toMatchObject({ title: 'Keel' });
    });

    const selectedTab = async () => (await (await loader.getHarness(MatTabGroupHarness)).getSelectedTab()).getLabel();

    it('opens on Data when the widget is being added, its paths set or not', async () => {
      await open(numeric, { paths: { numericPath: known } }, true);

      expect(await selectedTab()).toContain('Data');
    });

    it('opens on the first tab with an error', async () => {
      await open(numeric);

      expect(await selectedTab()).toContain('Data');
    });

    it('opens on Display without an error', async () => {
      await numericWith(known);

      expect(await selectedTab()).toContain('Display');
    });

    it('opens on the tab of a widget\'s own control in error, such as the dataset of a Data Chart being added', async () => {
      await open(chart, {}, true);

      expect(await selectedTab()).toContain('Dataset');
    });

    it('opens the tab of the first error on Save, and puts the focus on its field', async () => {
      await open(numeric);
      const tabs = await loader.getHarness(MatTabGroupHarness);
      await tabs.selectTab({ label: /Display/ });

      await (await saveButton()).click();
      await fixture.whenStable();

      expect(await (await tabs.getSelectedTab()).getLabel()).toContain('Data');
      expect(close).not.toHaveBeenCalled();
      expect(document.activeElement?.closest('path-option')).not.toBeNull();
    });

    it('does not save a number outside its limits, and says why', async () => {
      await numericWith(known);

      await (await input('Decimal Places')).setValue('9');

      expect(await errorsOf('Decimal Places')).toEqual(['Enter a number from 0 to 5.']);
      expect(await cannotSave()).toBe(true);
      await (await input('Decimal Places')).setValue('');
      expect(await cannotSave()).toBe(true);
    });

    it('hides the options of a section whose checkbox is off, and keeps their values', async () => {
      await open({
        DEFAULT_CONFIG: { showGraph: true, invert: true, wrap: false },
        OPTIONS: [
          { kind: 'group', key: 'showGraph', label: 'Graph', options: [{ kind: 'toggle', key: 'invert', label: 'Invert' }] },
          { kind: 'group', label: 'Text', options: [{ kind: 'toggle', key: 'wrap', label: 'Wrap' }] }
        ]
      });

      await (await checkbox(/Graph/)).uncheck();

      expect(await loader.getAllHarnesses(MatSlideToggleHarness.with({ label: 'Invert' }))).toEqual([]);
      expect(await (await toggle('Wrap')).isDisabled()).toBe(false);
      expect(await save()).toMatchObject({ showGraph: false, invert: true });
    });

    it('disables the reverse of an axis while the axis is hidden, and keeps its value', async () => {
      await open(horizon, { gauge: { ...horizon.DEFAULT_CONFIG.gauge, showPitch: true, invertPitch: true } });

      await (await toggle('Show Pitch')).uncheck();

      expect(await (await toggle('Reverse Pitch Axis')).isDisabled()).toBe(true);
      expect(await (await toggle('Reverse Heel Axis')).isDisabled()).toBe(!horizon.DEFAULT_CONFIG.gauge.showRoll);
      expect(get(await save(), 'gauge')).toMatchObject({ showPitch: false, invertPitch: true });
    });

    // An option by its text; the swatches by their name, which only screen readers get.
    const nameOf = (option: Element) => option.querySelector('color-swatches')?.getAttribute('aria-label') ?? option.textContent;

    it('gives the standard options of the widget first, in Appearance, from the keys of its DEFAULT_CONFIG', async () => {
      await numericWith(known);
      const [appearance] = (fixture.nativeElement as HTMLElement).querySelectorAll('options-section');
      const options = [...appearance.querySelectorAll('widget-option')];

      expect(appearance.querySelector('h3')?.textContent?.trim()).toBe('Appearance');
      expect(options.map(nameOf)).toEqual([
        expect.stringContaining('Title'), expect.stringContaining('Color'), expect.stringContaining('Ignore Zones configuration')
      ]);
    });

    it('shows a shared section once, the options of each group that names it in their order, in a tab too', async () => {
      await open({
        DEFAULT_CONFIG: { a: false, b: false, c: false, d: false },
        OPTIONS: [
          { kind: 'group', section: 'readout', options: [{ kind: 'toggle', key: 'a', label: 'A' }] },
          { kind: 'group', label: 'Own', options: [{ kind: 'toggle', key: 'b', label: 'B' }] },
          { kind: 'group', section: 'readout', options: [{ kind: 'toggle', key: 'c', label: 'C' }] },
          { kind: 'tab', label: 'More', options: [{ kind: 'group', section: 'appearance', options: [{ kind: 'toggle', key: 'd', label: 'D' }] }] }
        ]
      });
      const sections = () => [...(fixture.nativeElement as HTMLElement).querySelectorAll('options-section')]
        .map(section => [section.querySelector('h3')?.textContent?.trim(), ...[...section.querySelectorAll('widget-option')].map(option => option.textContent?.trim())]);

      expect(sections()).toEqual([['Readout', 'A', 'C'], ['Own', 'B']]);
      await (await loader.getHarness(MatTabGroupHarness)).selectTab({ label: 'More' });
      expect(sections()).toContainEqual(['Appearance', 'D']);
    });

    it('keeps what a later group says of a shared section, and a section that has only its checkbox', async () => {
      await open({
        DEFAULT_CONFIG: { a: false, showB: true },
        OPTIONS: [
          { kind: 'group', section: 'layout', options: [{ kind: 'toggle', key: 'a', label: 'A' }] },
          { kind: 'group', section: 'layout', hint: 'How it is laid out.', options: [] },
          { kind: 'group', key: 'showB', label: 'B', options: [] }
        ]
      });
      const sections = [...(fixture.nativeElement as HTMLElement).querySelectorAll('options-section')];

      expect(sections.map(section => section.querySelector('h3')?.textContent?.trim())).toEqual(['Layout', 'B']);
      expect(sections[0].textContent).toContain('How it is laid out.');
      expect(await (await checkbox('B')).isChecked()).toBe(true);
    });

    it('puts the options a widget declares in Appearance after the standard ones', async () => {
      await open(label);
      const [appearance] = (fixture.nativeElement as HTMLElement).querySelectorAll('options-section');

      expect([...appearance.querySelectorAll('widget-option')].map(nameOf)).toEqual([
        expect.stringContaining('Title'), 'Color', expect.stringContaining('Word wrap')
      ]);
    });

    it('shows the Label\'s background colour while its section\'s checkbox is on', async () => {
      await open(label);
      expect(await (await checkbox('Background Color')).isChecked()).toBe(false);
      expect((fixture.nativeElement as HTMLElement).querySelectorAll('color-swatches')).toHaveLength(1);

      await (await checkbox('Background Color')).check();

      expect((fixture.nativeElement as HTMLElement).querySelectorAll('color-swatches')).toHaveLength(2);
      expect(await save()).toMatchObject({ showBgColor: true, bgColor: 'grey' });
    });

    it('puts Show Title under Title, before Color', async () => {
      await open(chart);
      await (await loader.getHarness(MatTabGroupHarness)).selectTab({ label: /Display/ });
      const [appearance] = (fixture.nativeElement as HTMLElement).querySelectorAll('options-section');

      expect([...appearance.querySelectorAll('widget-option')].map(nameOf)).toEqual([
        expect.stringContaining('Title'), expect.stringContaining('Show Title'), expect.stringContaining('Color'), expect.stringContaining('Ignore Zones'),
        expect.stringContaining('Show Zone Bands'), expect.stringContaining('Color Main Series by Zone')
      ]);
    });

    it.each([[true, chart], [false, { DEFAULT_CONFIG: { color: 'contrast', ignoreZones: false } }]])('gives Ignore Zones a whole row only above options that the widget adds to Appearance (%s)', async (wide, widget) => {
      await open(widget);
      await (await loader.getHarness(MatTabGroupHarness)).selectTab({ label: /Display/ });
      const option = [...(fixture.nativeElement as HTMLElement).querySelectorAll('widget-option')].find(row => nameOf(row)?.includes('Ignore Zones'))!;
      expect(option.classList.contains('full-row')).toBe(wide);
    });

    it('gives no standard option whose key the widget does not have, even saved in an older config', async () => {
      const widget = { DEFAULT_CONFIG: { showMin: false }, OPTIONS: [{ kind: 'toggle', key: 'showMin', label: 'Show Min' }] } as const;
      await open(widget, { title: 'Old', color: 'blue' });

      expect(await loader.getAllHarnesses(MatFormFieldHarness)).toEqual([]);
      expect(await save()).toEqual({ showMin: false, title: 'Old', color: 'blue' });
    });

    it('shows each group as a section, in the order declared, then Units', async () => {
      await open(windsteer, { paths: { drift: { path: SPEED } } });
      await (await loader.getHarness(MatTabGroupHarness)).selectTab({ label: /Display/ });
      const titles = [...(fixture.nativeElement as HTMLElement).querySelectorAll('options-section h3')].map(title => title.textContent?.trim());

      expect(titles).toEqual(['Wind Guides', 'Advanced', 'Units']);
    });

    it('marks the section that holds an error', async () => {
      await open({
        DEFAULT_CONFIG: { a: 1, b: 1 },
        OPTIONS: [
          { kind: 'group', label: 'First', options: [{ kind: 'number', key: 'a', label: 'A', required: true }] },
          { kind: 'group', label: 'Second', options: [{ kind: 'number', key: 'b', label: 'B', required: true }] }
        ]
      });
      const [, second] = await loader.getAllHarnesses(MatInputHarness);
      await second.setValue('');
      fixture.detectChanges();

      const sections = [...(fixture.nativeElement as HTMLElement).querySelectorAll('options-section')];
      expect(sections.map(section => section.classList.contains('invalid'))).toEqual([false, true]);
    });
  });

  describe('sections and tabs', () => {
    const labels = async () => Promise.all((await loader.getAllHarnesses(MatFormFieldHarness)).map(field => field.getLabel()));
    const graph = {
      DEFAULT_CONFIG: { showGraph: true, graphMinutes: 5 as number | null, scale: true },
      OPTIONS: [{
        kind: 'group', key: 'showGraph', label: 'Background Graph', hint: 'A chart behind the value.', options: [
          { kind: 'number', key: 'graphMinutes', label: 'Minutes', required: true },
          { kind: 'toggle', key: 'scale', label: 'Show Scale' }
        ]
      }]
    } as const;

    it('hides the options of a section whose checkbox is off, keeps their values and does not check them', async () => {
      await open(graph, { graphMinutes: null });
      expect(await labels()).toEqual(['Minutes']);

      await (await checkbox(/Background Graph/)).uncheck();

      expect(await labels()).toEqual([]);
      expect(await loader.getAllHarnesses(MatSlideToggleHarness.with({ label: 'Show Scale' }))).toEqual([]);
      expect((fixture.nativeElement as HTMLElement).querySelector('options-section')?.textContent).toContain('A chart behind the value.');
      const hint = (fixture.nativeElement as HTMLElement).querySelector('options-section .checkbox-hint')!;
      expect(hint.textContent?.trim()).toBe('A chart behind the value.');
      expect((fixture.nativeElement as HTMLElement).querySelector('options-section input[type="checkbox"]')?.getAttribute('aria-describedby')).toBe(hint.id);
      expect(await save()).toMatchObject({ showGraph: false, graphMinutes: null, scale: true });
    });

    it('disables a section and its checkbox while another option makes it useless, says why, and keeps its values', async () => {
      await open({
        DEFAULT_CONFIG: { history: true, showGraph: true, graphMinutes: 5 },
        OPTIONS: [
          { kind: 'toggle', key: 'history', label: 'Keep History' },
          {
            kind: 'group', key: 'showGraph', label: 'Background Graph', enabledWhen: (config: { history: boolean }) => config.history,
            disabledHint: 'Needs Keep History.', options: [{ kind: 'number', key: 'graphMinutes', label: 'Minutes' }]
          }
        ]
      });
      const section = () => (fixture.nativeElement as HTMLElement).querySelector('options-section')!;
      expect(section().textContent).not.toContain('Needs Keep History.');

      await (await toggle('Keep History')).uncheck();

      expect(await (await checkbox('Background Graph')).isDisabled()).toBe(true);
      expect(await (await input('Minutes')).isDisabled()).toBe(true);
      expect(section().textContent).toContain('Needs Keep History.');
      expect(await save()).toMatchObject({ history: false, showGraph: true, graphMinutes: 5 });
    });

    it('greys the whole of an option that another one makes useless, its hint included, and shows no error for it', async () => {
      await open(windsteer, { laylineEnable: true, laylineAngle: 5 });
      const angle = () => [...(fixture.nativeElement as HTMLElement).querySelectorAll('widget-option')]
        .find(option => option.textContent?.includes('Optimal Close-hauled Angle'))!;
      expect(await errorsOf('Optimal Close-hauled Angle')).not.toEqual([]);
      expect(angle().classList).not.toContain('disabled');

      await (await toggle('Close-hauled Lines')).uncheck();

      expect(await (await input('Optimal Close-hauled Angle')).isDisabled()).toBe(true);
      expect(angle().classList).toContain('disabled');
      expect(angle().querySelector('.mat-form-field-disabled mat-hint')).not.toBeNull();
      expect(await errorsOf('Optimal Close-hauled Angle')).toEqual([]);
      expect(await (await input('Optimal Close-hauled Angle')).getValue()).toBe('5');
    });

    it('shows a section, or a tab, only while it has a meaning, and keeps its values', async () => {
      const tabLabels = async () => Promise.all((await (await loader.getHarness(MatTabGroupHarness)).getTabs()).map(tab => tab.getLabel()));
      await open({
        DEFAULT_CONFIG: { type: 'bar', barWidth: 4, needle: 2 as number | null },
        OPTIONS: [
          { kind: 'select', key: 'type', label: 'Type', choices: [{ value: 'bar', label: 'Bar' }, { value: 'dial', label: 'Dial' }] },
          { kind: 'group', label: 'Bar', shownWhen: (config: { type: string }) => config.type === 'bar', options: [{ kind: 'number', key: 'barWidth', label: 'Width' }] },
          { kind: 'tab', label: 'Dial', shownWhen: (config: { type: string }) => config.type === 'dial', options: [{ kind: 'number', key: 'needle', label: 'Needle', required: true }] }
        ]
      }, { needle: null });
      expect(await labels()).toContain('Width');
      expect(await tabLabels()).toEqual(['Display']);

      const type = await select('Type');
      await type.open();
      await type.clickOptions({ text: 'Dial' });

      expect(await labels()).not.toContain('Width');
      expect(await tabLabels()).toEqual(['Display', expect.stringContaining('Dial')]);
      expect(await cannotSave()).toBe(true);
    });
  });

  it('explains any option with a field, under it', async () => {
    const kinds = ['text', 'number', 'select', 'unit'] as const;
    const options = kinds.map(kind => ({ kind, key: `${kind}Key`, label: kind, hint: `About ${kind}`, choices: [] }));
    await open({ DEFAULT_CONFIG: { textKey: '', numberKey: 1, selectKey: '', unitKey: 'm' }, OPTIONS: options });

    const fields = await loader.getAllHarnesses(MatFormFieldHarness);
    expect(await Promise.all(fields.map(field => field.getTextHints()))).toEqual(kinds.map(kind => [`About ${kind}`]));
  });

  describe('unit of a path, beside what the path is used for', () => {
    const unitIn = (readout: string) => (config: { left: string; right: string }, corner: 'left' | 'right') => config[corner] === readout;
    const side = (corner: 'left' | 'right') => ({
      kind: 'group', label: corner, half: true, options: [
        { kind: 'select', key: corner, label: `Readout ${corner}`, choices: [{ value: 'none', label: 'None' }, { value: 'depth', label: 'Depth' }, { value: 'missing', label: 'Missing' }] },
        { kind: 'unit', key: 'paths.depth.convertUnitTo', label: `Depth unit ${corner}`, group: 'Length', shownWhen: (config: { left: string; right: string }) => unitIn('depth')(config, corner) },
        { kind: 'unit', key: 'paths.missing.convertUnitTo', label: `Missing unit ${corner}`, group: 'Speed', shownWhen: (config: { left: string; right: string }) => unitIn('missing')(config, corner) }
      ]
    } as const);
    const missing = { path: 'self.performance.velocityMadeGood', source: 'default', sampleTime: 500, convertUnitTo: 'knots' };
    const widget = {
      DEFAULT_CONFIG: {
        left: 'depth', right: 'none',
        paths: { depth: { path: DEPTH, source: 'default', sampleTime: 500, convertUnitTo: 'm' }, missing, other: { path: DEPTH, source: 'default', sampleTime: 500, convertUnitTo: 'm' } }
      },
      PATHS: {
        depth: { description: 'Depth', pathType: 'number' }, missing: { description: 'Not Published', pathType: 'number' }, other: { description: 'Other', pathType: 'number' }
      },
      OPTIONS: [side('left'), side('right')]
    } as const;
    const unitLabels = async () => (await Promise.all((await loader.getAllHarnesses(MatFormFieldHarness)).map(field => field.getLabel()))).filter(label => label?.includes('unit'));
    const pick = async (label: string, text: string) => (await select(label)).clickOptions({ text });
    const cards = () => [...(fixture.nativeElement as HTMLElement).querySelectorAll('.paths h3')].map(title => title.textContent?.trim());

    it('shows it in each section that uses the path, the same for all, and leaves only the others in Units', async () => {
      await open(widget as never);
      expect(await unitLabels()).toEqual(['Depth unit left']);
      expect((fixture.nativeElement as HTMLElement).querySelectorAll('path-unit')).toHaveLength(1);

      await pick('Readout right', 'Depth');
      expect(await unitLabels()).toEqual(['Depth unit left', 'Depth unit right']);
      await pick('Depth unit right', 'Feet');
      expect(await (await select('Depth unit left')).getValueText()).toBe('Feet');

      expect(await save()).toMatchObject({ paths: { depth: { convertUnitTo: 'feet' }, other: { convertUnitTo: 'm' } } });
    });

    it('neither shows nor checks a path that nothing uses, and saves it as it was', async () => {
      await open(widget as never);
      await showData();
      expect(cards()).toEqual(['Depth', 'Other']);
      expect(await save()).toMatchObject({ paths: { missing } });
    });

    it('checks a path once it is used', async () => {
      await open(widget as never);
      await pick('Readout right', 'Missing');
      expect(await cannotSave()).toBe(true);
      expect(cards()).toEqual(['Depth', expect.stringContaining('Not Published'), 'Other']);
    });
  });

  describe('colour', () => {
    const colorOf = { DEFAULT_CONFIG: { colorKey: 'blue' }, OPTIONS: [{ kind: 'color', key: 'colorKey', label: 'Bar Color', hint: 'The bar only.' }] } as const;
    const swatches = () => [...(fixture.nativeElement as HTMLElement).querySelectorAll<HTMLButtonElement>('color-swatches [role="radio"]')];
    const option = () => (fixture.nativeElement as HTMLElement).querySelector('color-option')!;

    it('shows the theme colours as swatches named by the option, the name of the one chosen over them, its hint under them', async () => {
      await open(colorOf);

      expect(swatches().map(swatch => swatch.getAttribute('aria-label'))).toEqual(['Contrast', 'Blue']);
      expect(swatches().map(swatch => swatch.getAttribute('aria-checked'))).toEqual(['false', 'true']);
      expect(option().querySelector('color-swatches')?.getAttribute('aria-label')).toBe('Bar Color');
      expect(option().querySelector('.name')?.textContent?.trim()).toBe('Blue');
      expect(option().querySelector<HTMLElement>('.name')?.style.color).toBe('var(--kip-blue-color)');
      expect(option().textContent).toContain('The bar only.');
    });

    it('chooses with a tap or the arrow keys, and saves the colour chosen', async () => {
      await open(colorOf);

      swatches()[0].click();
      await fixture.whenStable();
      expect(option().querySelector('.name')?.textContent?.trim()).toBe('Contrast');
      swatches()[0].dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
      await fixture.whenStable();

      expect(document.activeElement).toBe(swatches()[1]);
      expect(await save()).toMatchObject({ colorKey: 'blue' });
    });
  });

  describe('number', () => {
    it('shows its limits under it when it has no hint of its own', async () => {
      await open({
        DEFAULT_CONFIG: { places: 1, minutes: 5, start: 0, sector: 10 },
        OPTIONS: [
          { kind: 'number', key: 'places', label: 'Places', min: 0, max: 5 },
          { kind: 'number', key: 'minutes', label: 'Minutes', min: 1 },
          { kind: 'number', key: 'start', label: 'Start' },
          { kind: 'number', key: 'sector', label: 'Sector', min: 1, max: 90, hint: 'Seconds of wind.' }
        ]
      });

      expect(await hintsOf('Places')).toEqual(['From 0 to 5']);
      expect(await hintsOf('Minutes')).toEqual(['At least 1']);
      expect(await hintsOf('Start')).toEqual([]);
      expect(await hintsOf('Sector')).toEqual(['Seconds of wind.']);
    });

    it('shows a limit that depends on another option as it changes', async () => {
      await open({
        DEFAULT_CONFIG: { inDays: false, period: 2 },
        OPTIONS: [
          { kind: 'toggle', key: 'inDays', label: 'In Days' },
          { kind: 'number', key: 'period', label: 'Period', min: 1, maxFor: (config: { inDays: boolean }) => config.inDays ? 365 : 60 }
        ]
      });
      expect(await hintsOf('Period')).toEqual(['From 1 to 60']);

      await (await toggle('In Days')).check();

      expect(await hintsOf('Period')).toEqual(['From 1 to 365']);
    });
  });

  describe('switch', () => {
    const graphOf = {
      DEFAULT_CONFIG: { showGraph: false },
      OPTIONS: [{ kind: 'toggle', key: 'showGraph', label: 'Show Graph', remark: 'Too many graphs may affect performance' }]
    } as const;
    const option = () => (fixture.nativeElement as HTMLElement).querySelector('toggle-option')!;

    it('shows an on/off option as a switch, its remark under its label', async () => {
      await open(graphOf);

      expect(await (await toggle(/Show Graph/)).isChecked()).toBe(false);
      expect(option().querySelector('.label')?.textContent?.trim()).toBe('Show Graph');
      expect(option().querySelector('.remark')?.textContent?.trim()).toBe('Too many graphs may affect performance');
    });

    it('turns on with a tap on its label, and saves it', async () => {
      await open(graphOf);

      option().querySelector<HTMLElement>('.label')!.click();
      await fixture.whenStable();

      expect(await (await toggle(/Show Graph/)).isChecked()).toBe(true);
      expect(await save()).toMatchObject({ showGraph: true });
    });
  });

  describe('paths', () => {
    it('has no Data tab when the user can configure no path', async () => {
      await open(horizon);

      expect(await (await loader.getHarness(MatTabGroupHarness)).getTabs({ label: /Data/ })).toEqual([]);
    });

    it('marks the Data tab, asks for the path and does not save while a required path is missing', async () => {
      await open(numeric);

      const [tab] = await (await loader.getHarness(MatTabGroupHarness)).getTabs({ label: /Data/ });
      expect(await tab.getLabel()).toContain('(has errors)');
      expect(await errorsOf(/^Path/)).toEqual(['Choose a path.']);
      expect(await cannotSave()).toBe(true);
    });

    it('says in the error which paths the list offers, when only some are', async () => {
      await open(zonesPanel);
      await (await loader.getHarness(MatTabGroupHarness)).selectTab({ label: /Controls/ });
      (fixture.nativeElement as HTMLElement).querySelector<HTMLButtonElement>('list-option .add')!.click();
      await fixture.whenStable();

      expect(await errorsOf(/^Path/)).toEqual(['Choose a path with zones.']);
    });

    it('accepts an empty path when the widget can do without it, not an unknown one', async () => {
      await open(windsteer, { paths: Object.fromEntries(Object.keys(windsteer.DEFAULT_CONFIG.paths!).map(key => [key, { path: '' }])) });
      expect(await cannotSave()).toBe(false);

      await showData();
      await typePath('self.not.published');

      expect(await errorsOf(/^Path/)).toEqual(['Unknown path. Choose one from the list.']);
      expect(await cannotSave()).toBe(true);
    });

    it('takes the source, unit, name and scale of the path chosen', async () => {
      await open({ ...numeric, DEFAULT_CONFIG: { ...numeric.DEFAULT_CONFIG, displayScale: { lower: 0, upper: 100, type: 'linear' } } });
      await showData();

      await typePath(DEPTH);

      const saved = await save();
      expect(saved?.paths).toMatchObject({ numericPath: { path: DEPTH, source: 'default', convertUnitTo: 'feet', sampleTime: 500 } });
      expect(saved).toMatchObject({ title: 'Keel Depth', displayScale: { lower: 3, upper: 60, type: 'linear' } });
    });

    it('sets the display unit of a chosen path in Units, at the end of Display, named by its last part', async () => {
      await numericWith({ path: DEPTH, source: 'default', convertUnitTo: 'm' });
      const sections = [...(fixture.nativeElement as HTMLElement).querySelectorAll('options-section')];
      const units = sections.at(-1)!;
      expect(units.querySelector('h3')?.textContent?.trim()).toBe('Units');
      expect(units.querySelector('path-unit .leaf')?.textContent).toBe('BelowKeel');
      expect(units.querySelector('path-unit')?.textContent).not.toContain(DEPTH);

      const unit = await unitSelect();
      await unit.open();
      await unit.clickOptions({ text: 'Feet' });

      expect((await save())?.paths).toMatchObject({ numericPath: { convertUnitTo: 'feet' } });
    });

    it('offers the units that write a text to a widget that only writes its value', async () => {
      await numericWith({ path: DEPTH, source: 'default', convertUnitTo: 'm' });
      const field = await unitSelect();
      await field.open();

      expect(await Promise.all((await field.getOptions()).map(option => option.getText()))).toEqual(['Metres', 'Feet', 'Text']);
    });

    describe('scale of the widget, when the unit changes', () => {
      const radialIn = (unit: string, displayScale: object) => open(radial, { displayScale, paths: { gaugePath: { path: DEPTH, source: 'default', convertUnitTo: unit } } });
      const choose = async (unit: string) => {
        const field = await unitSelect();
        await field.open();
        await field.clickOptions({ text: unit });
      };

      it('converts its two ends, there and back', async () => {
        await radialIn('m', { lower: -1.1, upper: 20 });

        await choose('Feet');
        expect(await save()).toMatchObject({ displayScale: { lower: -3.3, upper: 60, type: 'linear' }, paths: { gaugePath: { convertUnitTo: 'feet' } } });
        await choose('Metres');
        expect(await save()).toMatchObject({ displayScale: { lower: -1.1, upper: 20 } });
      });

      it('is never in a unit that writes a text, which a widget that draws its value does not offer', async () => {
        const offered = async () => {
          const field = await unitSelect();
          await field.open();
          return Promise.all((await field.getOptions()).map(option => option.getText()));
        };
        await radialIn('m', { lower: 0, upper: 20 });
        expect(await offered()).toEqual(['Metres', 'Feet']);
      });

      it('keeps its numbers from a unit that has none, then converts them', async () => {
        await radialIn('text', { lower: 0, upper: 10 });

        await choose('Metres');
        expect(await save()).toMatchObject({ displayScale: { lower: 0, upper: 10 } });
        await choose('Feet');
        expect(await save()).toMatchObject({ displayScale: { lower: 0, upper: 30 } });
      });

      it('converts it from the unit of the path for a widget saved without one', async () => {
        await radialIn('', { lower: 3, upper: 60 });

        await choose('Metres');

        expect(await save()).toMatchObject({ displayScale: { lower: 1, upper: 20 } });
      });

      it('converts the default of an end left empty, which the widget draws', async () => {
        await radialIn('m', { lower: 40, upper: null });

        await choose('Feet');

        expect(await save()).toMatchObject({ displayScale: { lower: 120, upper: 300 } });
      });

      it('converts it from the unit of a path with several sources, typed with a pause', async () => {
        await radialIn('m', { lower: 0, upper: 100 });
        await showData();
        await typePath('self.nav');
        await typePath(SPEED);
        await (await select('Source')).open();
        await (await select('Source')).clickOptions({ text: /gps.1/ });
        await (await loader.getHarness(MatTabGroupHarness)).selectTab({ label: /Display/ });

        await choose('Km/h');

        expect(await save()).toMatchObject({ displayScale: { lower: 0, upper: 200 } });
      });

      it('converts it from the unit of the path just chosen', async () => {
        await open(radial);
        await showData();
        await typePath(DEPTH);
        await (await loader.getHarness(MatTabGroupHarness)).selectTab({ label: /Display/ });

        await choose('Metres');

        expect(await save()).toMatchObject({ displayScale: { lower: 1, upper: 20 } });
      });
    });

    it('keeps the title of a widget with several paths when one of them is chosen', async () => {
      await open(position);
      await showData();

      await typePath(DEPTH);
      await (await loader.getHarness(MatTabGroupHarness)).selectTab({ label: /Display/ });

      expect(await (await input('Title')).getValue()).toBe('Position');
    });

    it('has no Units while no path is chosen, and nothing of the unit in Data', async () => {
      await open(numeric);

      expect((fixture.nativeElement as HTMLElement).querySelector('path-unit')).toBeNull();
      expect(await (await loader.getAllHarnesses(MatFormFieldHarness)).at(-1)?.getLabel()).toBe('Sample Time');
    });

    it('starts with the unit of the path when it was saved without one', async () => {
      await numericWith({ path: DEPTH, source: 'default', convertUnitTo: '' });

      expect((await save())?.paths).toMatchObject({ numericPath: { convertUnitTo: 'feet' } });
    });

    it('lets Signal K choose among several sources, says when they overwrite each other, and lets the user choose one', async () => {
      await numericWith({ path: SPEED, source: 'default', convertUnitTo: 'knots' });
      expect(get(await save(), 'paths')).toMatchObject({ numericPath: { source: 'default' } });

      await showData();
      expect(await hintsOf('Source')).toEqual(['No priority in Signal K: last value shown']);
      const source = await select('Source');
      expect(await source.getValueText()).toBe('Automatic');
      await source.open();
      expect(await Promise.all((await source.getOptions()).map(option => option.getText()))).toEqual(
        [expect.stringContaining('Automatic'), expect.stringContaining('gps.1'), expect.stringContaining('gps.2')]);
      await source.clickOptions({ text: /gps.2/ });

      expect(await source.getValueText()).toBe('gps.2');
      expect(await hintsOf('Source')).toEqual([]);
      expect(get(await save(), 'paths')).toMatchObject({ numericPath: { source: 'gps.2', convertUnitTo: 'knots' } });
    });

    it('keeps a source that sends nothing any more, and says so', async () => {
      await numericWith({ path: DEPTH, source: 'old.gps', convertUnitTo: 'm' });
      await showData();

      expect(await hintsOf('Source')).toEqual(['No data now']);
      expect(get(await save(), 'paths')).toMatchObject({ numericPath: { source: 'old.gps' } });
    });

    it('lets the rest of a widget change while the path that the user chose has no data', async () => {
      await numericWith({ path: 'self.gone', source: 'n2k.1', convertUnitTo: 'm' });
      await (await input('Title')).setValue('Winter');
      await showData();
      expect(await hintsOf(/^Path/)).toEqual(['No data now']);
      expect(await save()).toMatchObject({ title: 'Winter', paths: { numericPath: { path: 'self.gone', source: 'n2k.1', convertUnitTo: 'm' } } });

      await typePath('self.gone.too');
      expect(await errorsOf(/^Path/)).toEqual(['Unknown path. Choose one from the list.']);
      expect(await cannotSave()).toBe(true);
    });

    describe('that the widget suggests', () => {
      const suggesting = {
        DEFAULT_CONFIG: {
          paths: {
            depth: { path: DEPTH, source: 'default', sampleTime: 500, convertUnitTo: 'm' },
            drift: { path: 'self.environment.current.drift', source: 'default', sampleTime: 500, convertUnitTo: 'knots' }
          }
        },
        PATHS: { depth: { description: 'Depth', pathType: 'number' }, drift: { description: 'Drift', pathType: 'number', pathRequired: false } }
      } as const;
      const element = () => fixture.nativeElement as HTMLElement;
      const cards = () => [...element().querySelectorAll('.paths h3')].map(title => title.textContent?.trim());

      it.each([true, false])('neither asks for an optional one without data nor loses it, adding the widget: %s', async adding => {
        await open(suggesting, {}, adding);
        await showData();

        expect(cards()).toEqual(['Depth']);
        expect(element().querySelector('.missing-text')?.textContent).toBe('No data now: Drift');
        expect(await save()).toMatchObject({ paths: { drift: suggesting.DEFAULT_CONFIG.paths.drift } });
      });

      it('shows it on demand, to choose another', async () => {
        await open(suggesting, {}, true);
        element().querySelector<HTMLButtonElement>('.missing button')!.click();
        await fixture.whenStable();
        expect(cards()).toEqual(['Depth', 'Drift']);

        const [, path] = await loader.getAllHarnesses(MatAutocompleteHarness);
        await path.focus();
        await path.selectOption({ text: new RegExp(SPEED) });

        expect(cards()).toEqual(['Depth', 'Drift']);
        expect(element().querySelector('.missing')).toBeNull();
        expect(await save()).toMatchObject({ paths: { drift: { path: SPEED, source: 'default', convertUnitTo: 'knots' } } });
      });

      it.each([
        { name: 'takes the best path that the boat has when the widget is added', adding: true, path: SPEED },
        { name: 'keeps the path of a widget already there', adding: false, path: suggesting.DEFAULT_CONFIG.paths.drift.path }
      ])('$name', async ({ adding, path }) => {
        const several = { ...suggesting, PATHS: { ...suggesting.PATHS, drift: { ...suggesting.PATHS.drift, suggestedPaths: [TURNED_OFF, SPEED, DEPTH] } } } as const;
        await open(several, {}, adding);

        expect(await save()).toMatchObject({ paths: { drift: { path, convertUnitTo: 'knots' } } });
      });

      it('says what to do under a path of its code that has no data, and nothing of one that has', async () => {
        const fixed = (path: string) => ({ description: 'Ratio', pathType: 'number', path, source: 'default', sampleTime: 500, convertUnitTo: 'ratio', noDataHint: `Turn on ${path}.` }) as const;
        await open({ ...suggesting, PATHS: { ...suggesting.PATHS, off: fixed('self.performance.polarSpeedRatio'), on: fixed(SPEED) } });
        await showData();

        const rows = [...element().querySelectorAll('.code-paths li')].map(row => [...row.querySelectorAll('span')].map(span => span.textContent));
        expect(rows).toEqual([['performance.polarSpeedRatio', 'Turn on self.performance.polarSpeedRatio.']]);
      });

      it('does not add a widget without the data it needs', async () => {
        const needs = { ...suggesting, PATHS: { ...suggesting.PATHS, drift: { description: 'Drift', pathType: 'number' } } } as const;
        await open(needs, {}, true);

        expect(await (await loader.getHarness(MatFormFieldHarness.with({ floatingLabelText: /^Path/, hasErrors: true }))).getTextErrors()).toEqual(['No data now. Choose another path.']);
        expect(await cannotSave()).toBe(true);
      });
    });

    it('disables the source, sample time and unit of a path without data', async () => {
      await numericWith({ path: 'self.gone', source: 'default', convertUnitTo: 'm' });
      await showData();

      expect(await (await select('Source')).isDisabled()).toBe(true);
      expect(await (await input('Sample Time')).isDisabled()).toBe(true);
      await (await loader.getHarness(MatTabGroupHarness)).selectTab({ label: /Display/ });
      expect(await (await unitSelect()).isDisabled()).toBe(true);
    });

    it('takes a path of another vessel only when not restricted to the own one', async () => {
      await numericWith({ path: OTHER_VESSEL, source: 'default', convertUnitTo: 'knots' }, { filterSelfPaths: false });
      expect(await cannotSave()).toBe(false);

      await showData();
      const own = await toggle(/Restrict to own vessel/);
      expect(await own.getLabelText()).toContain('Lists only this boat\'s paths in Path');
      await own.check();

      expect(await cannotSave()).toBe(true);
    });

    it('saves an unpublished path when path validation is off', async () => {
      disablePathValidation.set(true);
      await numericWith({ path: 'self.not.yet', source: 'default', convertUnitTo: 'm' });

      expect(get(await save(), 'paths')).toMatchObject({ numericPath: { path: 'self.not.yet' } });
    });

    it('offers every path when it opens on a saved one, then those that match what is typed', async () => {
      await numericWith({ path: DEPTH, source: 'default', convertUnitTo: 'm' });
      await showData();
      const field = await loader.getHarness(MatAutocompleteHarness);

      await field.focus();
      expect(await field.getOptions()).toHaveLength(3);

      await field.clear();
      await field.enterText('speed');
      expect(await Promise.all((await field.getOptions()).map(option => option.getText()))).toEqual([expect.stringContaining(SPEED)]);
    });

    it('lists the paths of the unit filtered on, one list open at a time, and keeps the filter while typing', async () => {
      await numericWith({ path: '' });
      await showData();
      const paths = await loader.getHarness(MatAutocompleteHarness);
      await paths.focus();
      expect(await paths.isOpen()).toBe(true);
      const filter = await loader.getHarness(MatMenuHarness.with({ selector: '.filter-button' }));
      await filter.open();
      expect(await paths.isOpen()).toBe(false);

      expect(await Promise.all((await filter.getItems()).map(item => item.getText()))).toEqual(
        [expect.stringContaining('All'), expect.stringContaining('Distance'), expect.stringContaining('No unit'), expect.stringContaining('Speed')]);
      await filter.clickItem({ text: /Distance/ });
      expect(await (await loader.getHarness(MatFormFieldHarness.with({ floatingLabelText: /^Path/ }))).getLabel()).toMatch(/^Path\s+· Distance$/);
      expect(await paths.isOpen()).toBe(false);

      await paths.enterText('self');

      expect(await Promise.all((await paths.getOptions()).map(option => option.getText()))).toEqual([expect.stringContaining(DEPTH)]);
    });

    it('lists each path over its whole description, in the taller list of choices', async () => {
      await numericWith({ path: '' });
      await showData();
      const paths = await loader.getHarness(MatAutocompleteHarness);

      await paths.enterText('self.environment');

      const option = document.querySelector('.kip-choice-list mat-option')!;
      expect(option.querySelector('.name')?.textContent?.trim()).toBe(DEPTH);
      expect(option.querySelector('.what')?.textContent?.trim()).toBe('Depth below keel');
    });
  });

  it('shows and checks an option only while it has a meaning, and keeps its value', async () => {
    const labels = async () => Promise.all((await loader.getAllHarnesses(MatFormFieldHarness)).map(field => field.getLabel()));
    await open(radial, { paths: { gaugePath: { path: DEPTH, source: 'default', convertUnitTo: 'm' } }, gauge: { ...radial.DEFAULT_CONFIG.gauge!, subType: 'capacity', scaleStart: 400 } });
    expect(await labels()).toContain('Start Angle');
    expect(await labels()).not.toContain('Start Position');
    expect(await errorsOf('Start Angle')).toEqual(['Enter a number from 1 to 360.']);
    expect(await loader.getAllHarnesses(MatSlideToggleHarness.with({ label: 'Show Ticks' }))).toEqual([]);

    const type = await select('Gauge Type');
    await type.open();
    await type.clickOptions({ text: 'Measuring' });

    expect(await labels()).toContain('Start Position');
    expect(await labels()).not.toContain('Start Angle');
    expect(await loader.getAllHarnesses(MatSlideToggleHarness.with({ label: 'Show Ticks' }))).toHaveLength(1);
    expect(get(await save(), 'gauge')).toMatchObject({ subType: 'measuring', scaleStart: 400, enableTicks: true });
  });

  it('puts the sections of a gauge in their order: Appearance, Readout, Scale, Layout, Units', async () => {
    await open(steel, { paths: { gaugePath: { path: DEPTH, source: 'default', convertUnitTo: 'm' } } });
    const titles = [...(fixture.nativeElement as HTMLElement).querySelectorAll('options-section h3')].map(title => title.textContent?.trim());

    expect(titles).toEqual(['Appearance', 'Readout', 'Scale', 'Layout', 'Units']);
    expect(await Promise.all((await (await loader.getHarness(MatTabGroupHarness)).getTabs()).map(tab => tab.getLabel()))).toEqual(['Display', 'Data']);
  });

  it('gives options a tab of their own', async () => {
    await open({
      DEFAULT_CONFIG: { gauge: { radialSize: 'full' } },
      OPTIONS: [{ kind: 'tab', label: 'Settings', options: [{ kind: 'select', key: 'gauge.radialSize', label: 'Dial Size',
        choices: [{ value: 'quarter', label: '1/4' }, { value: 'full', label: 'Full' }] }] }]
    });

    await (await loader.getHarness(MatTabGroupHarness)).selectTab({ label: 'Settings' });
    const size = await select('Dial Size');
    await size.open();
    await size.clickOptions({ text: '1/4' });

    expect(get(await save(), 'gauge.radialSize')).toBe('quarter');
  });

  describe('list of items', () => {
    const control = (id: string, change: Partial<switchPanel.SwitchControl> = {}): switchPanel.SwitchControl => ({
      id, label: id, type: 'toggle', color: 'blue', numeric: false, path: { path: SWITCH, source: 'default', sampleTime: 500 }, ...change
    });
    const element = () => fixture.nativeElement as HTMLElement;
    const rows = () => [...element().querySelectorAll<HTMLElement>('list-option mat-expansion-panel-header')];
    const openRow = async (title: string) => {
      element().querySelector<HTMLElement>(`list-option mat-expansion-panel[aria-label="${title}"] mat-expansion-panel-header`)!.click();
      await fixture.whenStable();
    };
    /** Opens the panel on its list, its first item open. */
    const openPanel = async (...controls: switchPanel.SwitchControl[]) => {
      await open(switchPanel, { controls });
      await (await loader.getHarness(MatTabGroupHarness)).selectTab({ label: /Controls/ });
      if (controls.length) await openRow(controls[0].label);
    };
    const press = async (name: string) => {
      element().querySelector<HTMLButtonElement>(`button[aria-label="${name}"]`)!.click();
      await fixture.whenStable();
    };
    const add = async () => {
      element().querySelector<HTMLButtonElement>('list-option .add')!.click();
      await fixture.whenStable();
    };
    const hint = () => element().querySelector('list-option .hint')?.textContent?.trim();
    const savedControls = async () => ((await save()) as switchPanel.SwitchPanelConfig).controls;

    it('ends with the switch that restricts every Path of the widget to the own vessel', async () => {
      await openPanel();

      expect(await (await toggle(/Restrict to own vessel/)).getLabelText()).toContain('Lists only this boat\'s paths in every Path of this widget');
    });

    it('says there is none yet, and how the list works', async () => {
      await openPanel();

      expect(element().querySelector('list-option .empty')?.textContent).toContain('No controls yet');
      expect(hint()).toBe('Tap a control to set it up. Press and drag to reorder.');
      expect(element().querySelector('list-option .add')?.textContent?.trim()).toContain('Add control');
    });

    it('shows each item as a panel: what it is, its name and a summary; one opens at a time', async () => {
      await open(switchPanel, { controls: [control('pump'), control('lamp', { type: 'indicator', path: { path: LAMP, source: 'default', sampleTime: 500 } })] });
      await (await loader.getHarness(MatTabGroupHarness)).selectTab({ label: /Controls/ });

      expect(rows().map(row => [row.querySelector('.icon')?.textContent, row.querySelector('.title')?.textContent?.trim(), row.querySelector('.summary')?.textContent]))
        .toEqual([['toggle_on', 'pump', SWITCH], ['lightbulb', 'lamp', LAMP]]);
      expect(element().querySelector('list-option .items')?.classList).not.toContain('cdk-drop-list-disabled');

      await openRow('pump');
      await openRow('lamp');
      expect(rows().map(row => row.getAttribute('aria-expanded'))).toEqual(['false', 'true']);
      expect(hint()).toBe('Use the arrows to move it, or close it to drag.');
      // An item open: no drag, the arrows move it.
      expect(element().querySelector('list-option .items')?.classList).toContain('cdk-drop-list-disabled');
    });

    it('adds an item open, which needs its label and its path before Save', async () => {
      await openPanel();

      await add();
      expect(rows()[0].getAttribute('aria-expanded')).toBe('true');
      expect(rows()[0].querySelector('.title')?.textContent).toContain('New control');
      expect(rows()[0].querySelector('.summary')?.textContent).toBe('Label is required. Choose a path that accepts commands.');
      expect(await cannotSave()).toBe(true);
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

      expect(element().querySelector<HTMLButtonElement>('button[aria-label="Move pump up"]')?.disabled).toBe(true);
      await openRow('lamp');
      await press('Move lamp up');
      await openRow('fan');
      expect(element().querySelector<HTMLButtonElement>('button[aria-label="Move fan down"]')?.disabled).toBe(true);
      await press('Delete fan');

      expect(await savedControls()).toEqual([lamp, control('pump')]);
    });

    it('puts a deleted item back in its place with Undo, keeping what was changed since', async () => {
      await openPanel(control('pump'), control('fan'));

      await press('Delete pump');
      expect(toast).toHaveBeenCalledWith('“pump” deleted.');
      expect(rows().map(row => row.querySelector('.title')?.textContent?.trim())).toEqual(['fan']);
      await openRow('fan');
      await (await input('Label')).setValue('Vent');
      undo.next();
      await fixture.whenStable();

      expect((await savedControls()).map(({ id, label }) => [id, label])).toEqual([['pump', 'pump'], ['fan', 'Vent']]);
    });

    it('keeps the field of an item on it when the list changes', async () => {
      await openPanel(control('pump'), control('fan'));

      await press('Delete pump');
      await openRow('fan');
      await (await input('Label')).setValue('Vent');

      expect((await savedControls()).map(({ id, label }) => [id, label])).toEqual([['fan', 'Vent']]);
    });

    it('opens the item with an error on Save', async () => {
      await open(switchPanel, { controls: [control('pump'), control('fan', { path: { path: null, source: 'default', sampleTime: 500 } })] });
      await (await loader.getHarness(MatTabGroupHarness)).selectTab({ label: 'Display' });

      expect(await cannotSave()).toBe(true);
      await fixture.whenStable();

      expect(rows().map(row => row.getAttribute('aria-expanded'))).toEqual(['false', 'true']);
      expect(rows()[1].querySelector('.summary')?.textContent).toBe('Choose a path that accepts commands.');
    });

    it('accepts a path once another option makes it suit', async () => {
      await openPanel(control('red', { path: { path: null, source: 'default', sampleTime: 500 } }));

      await typePath(NUMERIC);
      expect(await cannotSave()).toBe(true);
      await (await toggle('Use numeric path')).check();
      await fixture.whenStable();

      expect((await savedControls())[0].path).toEqual({ path: NUMERIC, source: 'default', sampleTime: 500 });
    });

    it('accepts the paths that suit the other options of the item', async () => {
      await openPanel(control('lamp', { type: 'indicator', path: { path: LAMP, source: 'default', sampleTime: 500 } }));
      expect(await cannotSave()).toBe(false);

      const type = await select('Type');
      await type.open();
      await type.clickOptions({ text: 'Toggle' }); // the lamp takes no command
      expect(await cannotSave()).toBe(true);

      await typePath(SWITCH);
      expect(await cannotSave()).toBe(false);
      await (await toggle('Use numeric path')).check();
      expect(await cannotSave()).toBe(true);
    });
  });

  const showTab = async (label: string | RegExp) => (await loader.getHarness(MatTabGroupHarness)).selectTab({ label });
  const choose = async (label: string, text: string | RegExp) => {
    const field = await select(label);
    await field.open();
    await field.clickOptions({ text });
  };

  it('offers only the units of the group that the widget names', async () => {
    await open(racerLine);

    const units = await select('Display Units');
    await units.open();

    expect(await Promise.all((await units.getOptions()).map(option => option.getText()))).toEqual(['Metres', 'Feet']);
  });

  describe('devices', () => {
    const chips = async (label: string) => (await loader.getChildLoader(`mat-chip-listbox[aria-label="${label}"]`)).getAllHarnesses(MatChipOptionHarness);
    const chip = async (label: string, text: string | RegExp) =>
      (await loader.getChildLoader(`mat-chip-listbox[aria-label="${label}"]`)).getHarness(MatChipOptionHarness.with({ text }));
    const pick = async (label: string, text: string | RegExp) => (await chip(label, text)).toggle();
    const lineUnder = (label: string) => (fixture.nativeElement as HTMLElement)
      .querySelector(`mat-chip-listbox[aria-label="${label}"]`)?.nextElementSibling?.textContent?.trim();

    it('shows each device found as a chip, and says what the widget shows with those chosen', async () => {
      await open(bms);
      await showTab(/BMS/);

      // Without an outline, as every devices' tab.
      expect((fixture.nativeElement as HTMLElement).querySelector('devices-option options-section')?.classList).toContain('flat');
      expect(await Promise.all((await chips('Battery Instances')).map(option => option.getText()))).toEqual(['house', 'start']);
      expect(lineUnder('Battery Instances')).toBe('None chosen: shows every battery found, new ones too.');
      await pick('Battery Instances', 'house');
      expect(await (await chip('Battery Instances', 'house')).isSelected()).toBe(true);
      expect(lineUnder('Battery Instances')).toBe('Shows only the batteries chosen.');
    });

    it('says how many batteries a bank has', async () => {
      await open(bms);
      await showTab(/BMS/);
      (fixture.nativeElement as HTMLElement).querySelector<HTMLButtonElement>('list-option .add')!.click();
      await fixture.whenStable();

      expect(lineUnder('Battery Members')).toBe('No battery in this bank yet.');
      await pick('Battery Members', 'house');
      await pick('Battery Members', 'start');
      expect(lineUnder('Battery Members')).toBe('2 in this bank.');
    });

    it('says when no device is found yet', async () => {
      await open(alternator);
      await showTab('Alternators');

      expect((fixture.nativeElement as HTMLElement).querySelector('devices-option [role="status"]')?.textContent?.trim())
        .toBe('No alternators found yet. They show here once Signal K sends their data.');
    });

    it('saves the devices chosen and the banks made of them', async () => {
      await open(bms);
      await showTab(/BMS/);

      await pick('Battery Instances', 'house');
      (fixture.nativeElement as HTMLElement).querySelector<HTMLButtonElement>('list-option .add')!.click();
      await fixture.whenStable();
      await pick('Battery Members', 'start');
      await choose('Connection Mode', 'Series');

      expect(get(await save(), 'bms')).toEqual({
        trackedDevices: [{ id: 'house' }], banks: [],
        groups: [{ id: expect.any(String), name: 'New Bank', memberIds: ['start'], connectionMode: 'series' }]
      });
    });

    it('keeps a chosen device that is off for now, and lets the user remove it', async () => {
      await open(bms, { bms: { trackedDevices: [{ id: 'spare' }] } });
      await showTab(/BMS/);

      expect(await (await chip('Battery Instances', 'spare · not found now')).isSelected()).toBe(true);
      await pick('Battery Instances', 'house');
      expect(get(await save(), 'bms.trackedDevices')).toEqual([{ id: 'house' }, { id: 'spare' }]);
      await pick('Battery Instances', /^spare/);
      expect(get(await save(), 'bms.trackedDevices')).toEqual([{ id: 'house' }]);
    });

    it('asks for the rating of the arrays that the widget shows', async () => {
      await open(solar);
      await showTab(/Solar/);
      const names = () => [...(fixture.nativeElement as HTMLElement).querySelectorAll('.name')].map(name => name.textContent);
      expect(names()).toEqual(['Bow', 'Roof']);

      await pick('Charger Instances', 'roof');
      expect(names()).toEqual(['Roof']);
      await (await input('Array Rated Power')).setValue('-1');
      expect(await cannotSave()).toBe(true);
      await (await input('Array Rated Power')).setValue('400');

      expect(get(await save(), 'solarCharger.optionsById.roof')).toEqual({ arrayRatedPowerW: 400 });
    });

    it('does not hold the user back for the rating of an array that is not shown', async () => {
      await open(solar, { solarCharger: { optionsById: { roof: { arrayRatedPowerW: -1 } } } });
      await showTab(/Solar/);
      expect(await cannotSave()).toBe(true);

      await pick('Charger Instances', 'bow');

      expect(await cannotSave()).toBe(false);
    });
  });

  it('keeps a saved type of vessel that has no chip', async () => {
    await open(radar, { ais: { filters: { vesselTypes: ['vessel/spare'] } } });
    await showTab('Filter');

    await (await loader.getHarness(MatChipOptionHarness.with({ text: 'Fishing' }))).toggle();

    expect(get(await save(), 'ais.filters.vesselTypes')).toEqual(['vessel/spare', 'vessel/fishing']);
  });

  it('hides the types of vessels chosen', async () => {
    await open(radar);
    await showTab('Filter');

    const line = () => (fixture.nativeElement as HTMLElement).querySelector('vessel-types-option .line')?.textContent;
    expect(line()).toBe('None chosen: shows every type.');
    await (await loader.getHarness(MatChipOptionHarness.with({ text: 'Pleasure Craft' }))).toggle();
    await (await toggle('All AtoN')).check();

    expect(line()).toBe('Hides the types chosen.');
    expect(get(await save(), 'ais.filters')).toMatchObject({ allAton: true, vesselTypes: ['vessel/pleasurecraft'] });
  });

  it('accepts only a known time zone', async () => {
    await open(datetime, { paths: { gaugePath: { path: null, pathRequired: false } } });
    await (await loader.getHarness(MatTabGroupHarness)).selectTab({ label: /Display/ });

    await (await input('Adjust Value to Time Zone')).setValue('Moon/Sea');
    expect(await errorsOf('Adjust Value to Time Zone')).toEqual(['Choose a time zone from the list.']);
    await (await input('Adjust Value to Time Zone')).setValue('America/Toronto');
    expect(await errorsOf('Adjust Value to Time Zone')).toEqual([]);
  });

  describe('autopilot', () => {
    const free = Object.fromEntries(Object.keys(autopilot.DEFAULT_CONFIG.paths!).map(key => [key, { path: null, pathRequired: false }]));

    it('keeps what was saved when no autopilot answers', async () => {
      autopilotApi.listDevices.mockResolvedValue({ ok: true, data: {} });
      const saved = { apiVersion: 'v2', pluginId: 'pypilot', instanceId: '_default', modes: ['auto'] };
      await open(autopilot, { autopilot: saved, paths: free });

      expect(get(await save(), 'autopilot')).toMatchObject(saved);
    });

    it('takes the API, the plugin and the modes of the autopilot chosen', async () => {
      autopilotApi.listDevices.mockResolvedValue({ ok: true, data: { _default: { provider: 'autopilot', isDefault: true } } });
      autopilotApi.getInfo.mockResolvedValue({
        ok: true, data: {
          options: { modes: [], states: [{ name: 'standby', engaged: false }, { name: 'auto', engaged: true }, { name: 'wind', engaged: true }], actions: [] },
          mode: null, state: 'standby', engaged: false, target: null
        }
      });
      await open(autopilot, { paths: free });
      expect(await cannotSave()).toBe(true);

      await choose('Target Autopilot', '_Default');

      // What Signal K found, in the hint of the field and a hint line under it.
      expect(await (await loader.getHarness(MatFormFieldHarness.with({ floatingLabelText: 'Target Autopilot' }))).getTextHints()).toEqual(['autopilot · API v2']);
      expect((fixture.nativeElement as HTMLElement).querySelector('autopilot-option .line')?.textContent?.trim()).toBe('Modes: auto, wind');
      expect(get(await save(), 'autopilot')).toMatchObject({ apiVersion: 'v2', pluginId: 'autopilot', instanceId: '_default', modes: ['auto', 'wind'] });
    });
  });

  describe('dataset of the chart', () => {
    it('takes the source and the unit of the path chosen', async () => {
      await open(chart);
      await showTab(/Dataset/);
      expect(await errorsOf(/^Path/)).toEqual(['Choose a path.']);
      // As in Data, the switch of the own vessel, right under the path.
      expect(await (await toggle(/Restrict to own vessel/)).getLabelText()).toContain('Lists only this boat\'s paths in Path');
      const sections = [...(fixture.nativeElement as HTMLElement).querySelectorAll('options-section')];
      expect(sections.map(section => section.querySelector('h3')?.textContent?.trim())).toEqual([expect.stringContaining('Charted Path'), 'Chart Window']);
      expect(sections[0].nextElementSibling?.matches('mat-slide-toggle')).toBe(true);

      await typePath(DEPTH);

      expect(await save()).toMatchObject({ datachartPath: DEPTH, datachartSource: 'default', convertUnitTo: 'feet' });
    });

    it('takes the unit of another path as soon as it is picked in the list', async () => {
      await open(chart, { datachartPath: SPEED, datachartSource: 'gps.1', convertUnitTo: 'knots' });
      await showTab(/Dataset/);

      const field = await loader.getHarness(MatAutocompleteHarness);
      await field.focus();
      await field.selectOption({ text: new RegExp(DEPTH) });

      expect(await save()).toMatchObject({ datachartPath: DEPTH, datachartSource: 'default', convertUnitTo: 'feet' });
    });

    it.each([true, false])('takes a path without data only for a chart that had it, adding the chart: %s', async adding => {
      await open(chart, { datachartPath: 'self.gone', datachartSource: 'default', convertUnitTo: 'm' }, adding);

      expect(await cannotSave()).toBe(adding);
    });

    it('limits the duration to what its time scale allows', async () => {
      await open(chart, { datachartPath: DEPTH, datachartSource: 'default', convertUnitTo: 'm' });
      await showTab(/Dataset/);

      await (await input('Duration')).setValue('90');
      expect(await errorsOf('Duration')).toEqual(['Enter a number from 1 to 60.']);
      await choose('Time Scale', 'Days');

      expect(await save()).toMatchObject({ timeScale: 'day', period: 90 });
    });

    it('checks the limits of the scale only when it is fixed', async () => {
      await open(chart, { datachartPath: DEPTH, datachartSource: 'default', convertUnitTo: 'm' });
      expect(await cannotSave()).toBe(false);

      await (await toggle(/Fixed Scale/)).check();
      expect(await cannotSave()).toBe(true);
      await (await input('Min')).setValue('0');
      await (await input('Max')).setValue('20');

      expect(await save()).toMatchObject({ enableMinMaxScaleLimit: true, yScaleMin: 0, yScaleMax: 20 });
    });
  });
});
