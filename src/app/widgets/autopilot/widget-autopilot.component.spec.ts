import { TestBed } from '@angular/core/testing';
import { EMPTY } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { apModeKind, WidgetAutopilotComponent } from './widget-autopilot.component';
import { AutopilotApiClientService } from '../../core/signalk/autopilot-api-client.service';
import { WidgetRuntimeDirective } from '../../core/widget/widget-runtime.directive';
import { WidgetDataDirective } from '../../core/widget/widget-data.directive';
import { SignalkRequestsService } from '../../core/signalk/signalk-requests.service';
import { UnitsService } from '../../core/data/units.service';
import { DataService } from '../../core/data/data.service';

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
  const streamsMock = {
    observe: vi.fn((key: string, observer: TObserver) => { observers.set(key, observer); })
  };
  const push = (key: string, value: unknown) => observers.get(key)?.({ data: { value } });

  const requestsMock = {
    subscribeRequest: () => EMPTY,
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

  beforeEach(async () => {
    runtimeOptions.autopilot.apiVersion = 'v2';
    runtimeOptions.autopilot.headingDirectionTrue = false;
    streamsMock.observe.mockClear();
    observers.clear();
    Object.values(autopilotMock).forEach(mock => mock.mockClear());

    TestBed.configureTestingModule({
      providers: [
        { provide: WidgetRuntimeDirective, useValue: runtimeMock },
        { provide: WidgetDataDirective, useValue: streamsMock },
        { provide: SignalkRequestsService, useValue: requestsMock },
        { provide: AutopilotApiClientService, useValue: autopilotMock },
        { provide: UnitsService, useValue: unitsMock },
        { provide: DataService, useValue: dataMock }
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

  it('reads the v1 mode on the state path', () => {
    runtimeOptions.autopilot.apiVersion = 'v1';
    const internals = component as unknown as { startWidget(): void; apMode(): string | null };
    internals.startWidget();

    push('autopilotState', 'auto');

    expect(internals.apMode()).toBe('auto');
    expect(observers.has('autopilotMode')).toBe(false);
  });

  it.each([[false, 'headingMag'], [true, 'headingTrue']])('has no reading, not 0, when a value is missing or stale (true heading: %s)', (headingTrue, headingKey) => {
    runtimeOptions.autopilot.apiVersion = 'v1';
    runtimeOptions.autopilot.headingDirectionTrue = headingTrue;
    const internals = component as unknown as Record<string, () => unknown>;
    internals['startWidget']();
    const readings = {
      [headingKey]: 'heading',
      windAngleApparent: 'windAngleApparent',
      courseXte: 'crossTrackError',
      autopilotTargetHeading: 'autopilotTargetHeading',
      autopilotTargetWindHeading: 'autopilotTargetWindHeading'
    };
    for (const [key, reading] of Object.entries(readings)) {
      push(key, 0);
      expect(internals[reading](), key).toBe(0);
      push(key, null);
      expect(internals[reading](), key).toBeNull();
    }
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
      push('autopilotV2Target', 1.2);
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
