import { TestBed } from '@angular/core/testing';
import { EMPTY } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { apModeKind, WidgetAutopilotComponent } from './widget-autopilot.component';
import { AutopilotApiClientService } from '../../core/signalk/autopilot-api-client.service';
import { WidgetRuntimeDirective } from '../../widget-kit/runtime/widget-runtime.directive';
import { WidgetDataDirective } from '../../widget-kit/runtime/widget-data.directive';
import { SignalkRequestsService } from '../../core/signalk/signalk-requests.service';
import { UnitsService } from '../../core/data/units.service';
import { DataService } from '../../core/data/data.service';
import { ToastService } from '../../core/ui/toast.service';
import { FakeWidgetData } from '../../../test-helpers/fake-widget-data';

describe('WidgetAutopilotComponent', () => {
  let component: WidgetAutopilotComponent;

  const runtimeOptions = {
    autopilot: {
      apiVersion: 'v2' as 'v1' | 'v2',
      instanceId: 'test-autopilot',
      pluginId: 'autopilot',
      modes: ['auto', 'wind', 'route'],
      invertRudder: true,
      headingDirectionTrue: false,
      courseDirectionTrue: false
    }
  };

  const runtimeMock = {
    options: () => runtimeOptions
  };

  type TObserver = (update: { data: { value: unknown } }) => void;
  const observers = new Map<string, TObserver>();
  let data: FakeWidgetData;
  // The state of the pilot is observed; what the screen shows is read.
  const streamsMock = {
    observe: vi.fn((key: string, observer: TObserver) => { observers.set(key, observer); }),
    reading: (key: string, usedWhen?: () => boolean) => data.reading(key, usedWhen)
  };
  const push = (key: string, value: unknown) => observers.get(key)?.({ data: { value } });

  const requestsMock = {
    subscribeRequest: vi.fn(() => EMPTY),
    putRequest: vi.fn()
  };

  const ok = () => Promise.resolve({ ok: true as const, statusCode: 200, data: null });
  const autopilotMock = {
    getInfo: vi.fn(() => Promise.resolve({ ok: false as const, error: { reason: 'not-found' as const, message: 'none' } })),
    engage: vi.fn(ok),
    disengage: vi.fn(ok),
    adjustTarget: vi.fn(ok),
    adjustDodge: vi.fn(ok),
    tack: vi.fn(ok),
    gybe: vi.fn(ok),
    advanceWaypoint: vi.fn(ok),
    selectMode: vi.fn(ok)
  };

  const unitsMock = {
    convertToUnit: (_unit: string, value: unknown) => value
  };

  const dataMock = {
    subscribePath: vi.fn(() => EMPTY)
  };

  const toastMock = { error: vi.fn() };

  beforeEach(async () => {
    runtimeOptions.autopilot.apiVersion = 'v2';
    runtimeOptions.autopilot.headingDirectionTrue = false;
    runtimeOptions.autopilot.instanceId = 'test-autopilot';
    runtimeOptions.autopilot.invertRudder = true;
    streamsMock.observe.mockClear();
    observers.clear();
    data = new FakeWidgetData({});
    requestsMock.putRequest.mockClear();
    toastMock.error.mockClear();
    Object.values(autopilotMock).forEach(mock => mock.mockClear());

    TestBed.configureTestingModule({
      providers: [
        { provide: WidgetRuntimeDirective, useValue: runtimeMock },
        { provide: WidgetDataDirective, useValue: streamsMock },
        { provide: SignalkRequestsService, useValue: requestsMock },
        { provide: AutopilotApiClientService, useValue: autopilotMock },
        { provide: UnitsService, useValue: unitsMock },
        { provide: DataService, useValue: dataMock },
        { provide: ToastService, useValue: toastMock }
      ]
    });

    component = TestBed.runInInjectionContext(() => new WidgetAutopilotComponent());
  });

  it('labels the v2 standby toggle as Engage when autopilot is not engaged', () => {
    (component as unknown as { apEngaged: { set: (value: boolean) => void } }).apEngaged.set(false);

    const label = (component as unknown as { standbyButtonLabel: () => string }).standbyButtonLabel();

    expect(label).toBe('Engage');
  });

  it('labels the v2 standby toggle as Disengage when autopilot is engaged', () => {
    (component as unknown as { apEngaged: { set: (value: boolean) => void } }).apEngaged.set(true);

    const label = (component as unknown as { standbyButtonLabel: () => string }).standbyButtonLabel();

    expect(label).toBe('Disengage');
  });

  it('keeps the v1 standby command label as Disengage', () => {
    runtimeOptions.autopilot.apiVersion = 'v1';
    (component as unknown as { apEngaged: { set: (value: boolean) => void } }).apEngaged.set(false);

    const label = (component as unknown as { standbyButtonLabel: () => string }).standbyButtonLabel();

    expect(label).toBe('Disengage');
  });

  it('listens to the answers of its commands once, however often it starts', () => {
    requestsMock.subscribeRequest.mockClear();
    runtimeOptions.autopilot.apiVersion = 'v1';
    const again = TestBed.runInInjectionContext(() => new WidgetAutopilotComponent()) as unknown as { startWidget(): void };
    again.startWidget();
    again.startWidget();
    expect(requestsMock.subscribeRequest).toHaveBeenCalledTimes(1);
  });

  it('tells a command V1 does not know, and sends nothing', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    runtimeOptions.autopilot.apiVersion = 'v1';

    await (component as unknown as { buildAndSendCommand(cmd: string): Promise<void> }).buildAndSendCommand('gybe');

    expect(toastMock.error).toHaveBeenCalledTimes(1);
    expect(requestsMock.putRequest).not.toHaveBeenCalled();
  });

  it('reads the v1 mode on the state path', () => {
    runtimeOptions.autopilot.apiVersion = 'v1';
    const internals = component as unknown as { startWidget(): void; apMode(): string | null };
    internals.startWidget();

    push('autopilotState', 'auto');

    expect(internals.apMode()).toBe('auto');
    expect(observers.has('autopilotMode')).toBe(false);
  });

  it.each([[false, 'headingMag'], [true, 'headingTrue']])('has no value, not 0 nor the old one, when a value is missing or stale (true heading: %s)', (headingTrue, headingKey) => {
    runtimeOptions.autopilot.apiVersion = 'v1';
    runtimeOptions.autopilot.headingDirectionTrue = headingTrue;
    const internals = component as unknown as Record<string, () => unknown>;
    const readings = { [headingKey]: 'heading', windAngleApparent: 'windAngleApparent', courseXte: 'crossTrackError', autopilotTargetHeading: 'autopilotTarget' };
    for (const [key, shown] of Object.entries(readings)) {
      data.setReading(key, { value: 0 });
      expect(internals[shown](), key).toBe(0);
      data.setReading(key, { value: null });
      expect(internals[shown](), key).toBeNull();
      data.setReading(key, { value: 5, staleness: { stale: true, since: null, lastValue: 5 } });
      expect(internals[shown](), key).toBeNull();
    }
  });

  it('takes the V1 target of the steering in use', () => {
    runtimeOptions.autopilot.apiVersion = 'v1';
    const internals = component as unknown as { startWidget(): void; autopilotTarget(): number | null };
    internals.startWidget();
    data.setReading('autopilotTargetHeading', { value: 90 });
    data.setReading('autopilotTargetWindHeading', { value: -40 });

    push('autopilotState', 'auto');
    expect(internals.autopilotTarget()).toBe(90);
    push('autopilotState', 'wind');
    expect(internals.autopilotTarget()).toBe(-40);
  });

  it('turns the rudder angle over when the options say so', () => {
    const rudder = () => (component as unknown as { rudder(): number | null }).rudder();
    expect(rudder()).toBeNull();
    data.setReading('rudderAngle', { value: 12 });
    expect(rudder()).toBe(-12);
  });

  it('keeps the rudder angle as it is without that option', () => {
    runtimeOptions.autopilot.invertRudder = false;
    data.setReading('rudderAngle', { value: 12 });
    expect((component as unknown as { rudder(): number | null }).rudder()).toBe(12);
  });

  it('counts the staleness of what the mode shows only', () => {
    runtimeOptions.autopilot.apiVersion = 'v1';
    (component as unknown as { startWidget(): void }).startWidget();

    push('autopilotState', 'auto');
    expect(data.usedReadings().sort()).toEqual(['autopilotTargetHeading', 'headingMag', 'rudderAngle']);
    push('autopilotState', 'route');
    expect(data.usedReadings().sort()).toEqual(['autopilotTargetHeading', 'courseXte', 'headingMag', 'rudderAngle']);
    push('autopilotState', 'wind');
    expect(data.usedReadings().sort()).toEqual(['autopilotTargetWindHeading', 'headingMag', 'rudderAngle', 'windAngleApparent']);
  });

  it('counts the V2 target with V2', () => {
    expect(data.usedReadings().sort()).toEqual(['autopilotV2Target', 'headingMag', 'rudderAngle']);
  });

  it('counts no staleness without a pilot set up, so its error stays readable', () => {
    runtimeOptions.autopilot.instanceId = '';
    expect(data.usedReadings()).toEqual([]);
  });

  describe('V2 commands', () => {
    const internals = () => component as unknown as {
      startWidget(): void;
      buildAndSendCommand(cmd: string): Promise<void>;
      performTackOrGybe(operation: 'tack' | 'gybe', direction: 'port' | 'starboard'): Promise<void>;
      apMode(): string | null;
      apEngaged: { set: (value: boolean) => void };
      apKind(): string;
      autopilotTarget(): number | null;
      errorOverlayText(): string;
    };

    beforeEach(() => {
      // Built without a host, so the required `id` input is given directly.
      Object.defineProperty(component, 'id', { value: () => 'widget-autopilot-1' });
      internals().startWidget();
    });

    it('shows the state as the mode when the provider has no mode (#1146)', () => {
      push('autopilotState', 'wind');
      push('autopilotMode', null);
      expect(internals().apMode()).toBe('wind');

      push('autopilotMode', 'compass');
      expect(internals().apMode()).toBe('compass');
    });

    it('draws a disengaged pilot as standby when the mode comes from an unknown state name', () => {
      push('autopilotMode', null);
      push('autopilotState', 'idle');
      push('autopilotEngaged', false);
      expect(internals().apKind()).toBe('standby');

      push('autopilotEngaged', true);
      expect(internals().apKind()).toBe('auto');
    });

    it('keeps the V2 target when the steering changes', () => {
      data.setReading('autopilotV2Target', { value: 1.2 });
      push('autopilotState', 'auto');
      push('autopilotState', 'wind');
      expect(internals().autopilotTarget()).toBe(1.2);
    });

    it('lets the provider decide on a mode the saved list does not have', async () => {
      await internals().buildAndSendCommand('heading');
      expect(autopilotMock.selectMode).toHaveBeenCalledWith('test-autopilot', 'heading');
    });

    it('engages or disengages with the standby key', async () => {
      internals().apEngaged.set(false);
      await internals().buildAndSendCommand('standby');
      internals().apEngaged.set(true);
      await internals().buildAndSendCommand('standby');

      expect(autopilotMock.engage).toHaveBeenCalledWith('test-autopilot');
      expect(autopilotMock.disengage).toHaveBeenCalledWith('test-autopilot');
    });

    it('moves the target with the +/- keys', async () => {
      await internals().buildAndSendCommand('-10');
      expect(autopilotMock.adjustTarget).toHaveBeenCalledWith('test-autopilot', -10);
    });

    it('selects a mode the provider offers, whatever its name', async () => {
      await internals().buildAndSendCommand('wind');
      expect(autopilotMock.selectMode).toHaveBeenCalledWith('test-autopilot', 'wind');
    });

    it('gybes with the direction, not an object', async () => {
      await internals().performTackOrGybe('gybe', 'port');
      expect(autopilotMock.gybe).toHaveBeenCalledWith('test-autopilot', 'port');
    });

    it('advances the waypoint after the route key is confirmed', async () => {
      push('autopilotState', 'route');
      await internals().buildAndSendCommand('route');
      expect(autopilotMock.advanceWaypoint).not.toHaveBeenCalled();
      await internals().buildAndSendCommand('route');
      expect(autopilotMock.advanceWaypoint).toHaveBeenCalled();
    });

    it("shows the provider's message when a command fails", async () => {
      autopilotMock.gybe.mockResolvedValueOnce({ ok: false, error: { reason: 'server', statusCode: 500, message: 'Not implemented!' } } as never);
      await internals().performTackOrGybe('gybe', 'port');
      expect(internals().errorOverlayText()).toContain('Not implemented!');
    });
  });
});

describe('apModeKind', () => {
  it('maps provider mode names to the steering KIP draws', () => {
    expect(apModeKind(null)).toBe('off-line');
    expect(apModeKind('compass')).toBe('compass');
    expect(apModeKind('windApparent')).toBe('wind');
    expect(apModeKind('windTrue')).toBe('true wind');
    expect(apModeKind('disabled')).toBe('standby');
    expect(apModeKind('heading')).toBe('auto');
    expect(apModeKind('route')).toBe('route');
  });
});
