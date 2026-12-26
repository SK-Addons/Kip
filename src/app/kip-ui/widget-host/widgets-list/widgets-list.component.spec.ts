import { ComponentFixture, TestBed } from '@angular/core/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { MatChipListboxHarness } from '@angular/material/chips/testing';
import { MatInputHarness } from '@angular/material/input/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { WidgetsListComponent } from './widgets-list.component';
import { WidgetWithPluginStatus, WidgetService } from '../../../core/widget/widget.service';
import { PluginConfigClientService } from '../../../core/plugin/plugin-config-client.service';
import { ToastService } from '../../../core/ui/toast.service';
import { SignalKConnectionService } from '../../../core/signalk/signalk-connection.service';

const TEXT = {
  selector: 'widget-text', name: 'Text', description: 'Shows text', category: 'Core',
  icon: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 8 8"><path d="M1 1h6" /></svg>',
  isDependencyValid: true, pluginsStatus: [], verdict: null
};
const RACER = { ...TEXT, selector: 'widget-racer-line', name: 'Racer Line', category: 'Racing' };

describe('WidgetsListComponent', () => {
  let component: WidgetsListComponent;
  let fixture: ComponentFixture<WidgetsListComponent>;
  const choose = vi.fn();
  const plugins = { enablePlugins: vi.fn(), getPluginStates: vi.fn() };
  const toast = { show: vi.fn() };
  const getKipWidgetsWithStatus = vi.fn();

  beforeEach(async () => {
    choose.mockReset();
    Object.values(plugins).forEach(mock => mock.mockReset());
    toast.show.mockReset();
    getKipWidgetsWithStatus.mockReset().mockResolvedValue([TEXT, RACER]);
    await TestBed.configureTestingModule({
      imports: [WidgetsListComponent],
      providers: [
        { provide: WidgetService, useValue: { categories: ['Core', 'Racing'], getKipWidgetsWithStatus } },
        { provide: PluginConfigClientService, useValue: plugins },
        { provide: ToastService, useValue: toast },
        { provide: SignalKConnectionService, useValue: { serverUrl: 'https://boat.local' } }
      ]
    })
    .compileComponents();

    fixture = TestBed.createComponent(WidgetsListComponent);
    component = fixture.componentInstance;
    fixture.componentRef.setInput('choose', choose);
    fixture.detectChanges();
  });

  const select = (widget: Partial<WidgetWithPluginStatus>) =>
    (component as unknown as { onSelectWidget: (w: Partial<WidgetWithPluginStatus>) => Promise<void> }).onSelectWidget(widget);

  it('should show each widget with the icon of its definition', async () => {
    await fixture.whenStable();
    fixture.detectChanges();

    const card = (fixture.nativeElement as HTMLElement).querySelector('widget-list-card');
    expect(card?.textContent).toContain('Text');
    expect(card?.querySelector('mat-icon path')?.getAttribute('d')).toBe('M1 1h6');
  });

  it('should hand over the first widget chosen only', () => {
    select({ name: 'Text', selector: 'widget-text', isDependencyValid: true });
    select({ name: 'Label', selector: 'widget-label', isDependencyValid: true });

    expect(choose).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ name: 'Text', selector: 'widget-text' }));
  });

  const names = () => [...(fixture.nativeElement as HTMLElement).querySelectorAll('widget-list-card .name')].map(name => name.textContent);

  it('shows every widget while no category is chosen, those of one while it is, and all again when it is tapped again', async () => {
    await fixture.whenStable();
    const chips = await TestbedHarnessEnvironment.loader(fixture).getHarness(MatChipListboxHarness);
    expect(await Promise.all((await chips.getChips()).map(chip => chip.getText()))).toEqual(['Core', 'Racing']);
    expect(await chips.getChips({ selected: true })).toEqual([]);
    expect(names()).toEqual(['Text', 'Racer Line']);

    await chips.selectChips({ text: 'Racing' });
    expect(names()).toEqual(['Racer Line']);

    const [racing] = await chips.getChips({ text: 'Racing' });
    await racing.toggle();
    expect(await chips.getChips({ selected: true })).toEqual([]);
    expect(names()).toEqual(['Text', 'Racer Line']);
  });

  it('finds a widget by its name, its description or its category, within the category chosen', async () => {
    await fixture.whenStable();
    const loader = TestbedHarnessEnvironment.loader(fixture);
    const search = await loader.getHarness(MatInputHarness);

    await search.setValue('racer');
    expect(names()).toEqual(['Racer Line']);
    await search.setValue('shows TEXT');
    expect(names()).toEqual(['Text', 'Racer Line']);
    await (await loader.getHarness(MatChipListboxHarness)).selectChips({ text: 'Core' });
    expect(names()).toEqual(['Text']);
    await search.setValue('nothing like it');
    expect((fixture.nativeElement as HTMLElement).querySelector('.empty')?.textContent).toBe('No widget matches.');
  });

  it('should take another choice once the first is handled', async () => {
    await select({ name: 'Text', selector: 'widget-text', isDependencyValid: true });
    await select({ name: 'Label', selector: 'widget-label', isDependencyValid: true });

    expect(choose).toHaveBeenCalledTimes(2);
  });

  it('should ignore a widget whose plugins are missing', () => {
    select({ name: 'Autopilot', selector: 'widget-autopilot', isDependencyValid: false });

    expect(choose).not.toHaveBeenCalled();
  });

  it('links a plugin to the App Store of the server, searched by its id', () => {
    const appStore = (component as unknown as { appStore: (plugin: string) => string }).appStore;

    expect(appStore('signalk-racer')).toBe('https://boat.local/admin/#/apps/store?q=signalk-racer');
  });

  it('reads the cards again when the user comes back, from the App Store', async () => {
    await fixture.whenStable();

    window.dispatchEvent(new Event('focus'));

    expect(getKipWidgetsWithStatus).toHaveBeenCalledTimes(2);
  });

  describe('turning plugins on', () => {
    const turnOn = (names: string[]) => (component as unknown as { turnOn: (names: string[]) => Promise<void> }).turnOn(names);
    const work = () => (component as unknown as { work: () => { step: number } | null }).work();

    beforeEach(() => vi.useFakeTimers());
    afterEach(() => vi.useRealTimers());

    it('turns them on, waits for them to start, then reads the cards again', async () => {
      plugins.enablePlugins.mockResolvedValue([]);
      plugins.getPluginStates.mockResolvedValueOnce(new Map([['signalk-racer', false]])).mockResolvedValue(new Map([['signalk-racer', true]]));

      const done = turnOn(['signalk-racer']);
      await vi.advanceTimersByTimeAsync(1000);
      expect(work()?.step).toBe(2);
      await vi.advanceTimersByTimeAsync(1500);
      await done;

      expect(plugins.enablePlugins).toHaveBeenCalledExactlyOnceWith(['signalk-racer']);
      expect(getKipWidgetsWithStatus).toHaveBeenCalledTimes(2);
      expect(work()).toBeNull();
      expect(toast.show).not.toHaveBeenCalled();
    });

    it('says ready to add only on the cards that nothing else blocks', async () => {
      plugins.enablePlugins.mockResolvedValue([]);
      plugins.getPluginStates.mockResolvedValue(new Map([['signalk-racer', true]]));
      const ready = { ...RACER, pluginsStatus: [{ name: 'signalk-racer', required: true, state: 'on' }], isDependencyValid: true };
      const stillBlocked = { ...ready, selector: 'widget-racer-timer', isDependencyValid: false };
      getKipWidgetsWithStatus.mockResolvedValue([ready, stillBlocked]);
      const workOf = (widget: object) => (component as unknown as { workOf: (w: object) => { text: string } | null }).workOf(widget);

      void turnOn(['signalk-racer']);
      await vi.advanceTimersByTimeAsync(0);

      expect(workOf(ready)?.text).toBe('signalk-racer is on · ready to add');
      expect(workOf(stillBlocked)?.text).toBe('signalk-racer is on');
    });

    it('stops when the list closes, without a message', async () => {
      plugins.enablePlugins.mockResolvedValue([]);
      plugins.getPluginStates.mockResolvedValue(new Map([['signalk-racer', false]]));

      const done = turnOn(['signalk-racer']);
      await vi.advanceTimersByTimeAsync(1000);
      fixture.destroy();
      await vi.advanceTimersByTimeAsync(20000);
      await done;

      expect(plugins.getPluginStates.mock.calls.length).toBeLessThanOrEqual(2);
      expect(toast.show).not.toHaveBeenCalled();
    });

    it('lets the choices go on after a failure it did not expect', async () => {
      vi.spyOn(console, 'error').mockImplementation(() => undefined);
      plugins.enablePlugins.mockRejectedValue(new Error('offline'));

      await turnOn(['signalk-racer']);

      expect(work()).toBeNull();
      expect(toast.show).toHaveBeenCalledTimes(1);
    });

    it('says which plugin could not be turned on', async () => {
      plugins.enablePlugins.mockResolvedValue(['signalk-racer']);

      await turnOn(['signalk-racer']);

      expect(toast.show).toHaveBeenCalledWith('signalk-racer could not be turned on. Check it in the Signal K server.', 0, false, 'problem');
      expect(work()).toBeNull();
    });

    it('makes the choices wait while it runs', async () => {
      plugins.enablePlugins.mockReturnValue(new Promise(() => undefined));
      void turnOn(['signalk-racer']);

      await select({ name: 'Text', selector: 'widget-text', isDependencyValid: true });

      expect(choose).not.toHaveBeenCalled();
    });
  });
});
