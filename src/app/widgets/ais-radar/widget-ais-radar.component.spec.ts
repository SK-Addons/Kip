import '@angular/compiler';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { signal } from '@angular/core';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { LocalConfigService } from '../../core/config/local-config.service';
import { AisProcessingService, type OwnShipState } from '../../core/data/ais-processing.service';
import { UnitsService } from '../../core/data/units.service';
import { DialogService } from '../../core/ui/dialog.service';
import { ToastService } from '../../core/ui/toast.service';
import { WidgetRuntimeDirective } from '../../widget-kit/runtime/widget-runtime.directive';
import { WidgetAisRadarComponent } from './widget-ais-radar.component';
import { DEFAULT_CONFIG, type ViewMode } from './widget-ais-radar.config';

interface RadarTestHarness {
  units: { convertToUnit: (_unit: string, value: unknown) => unknown };
  ownShipLayer: object;
  ownShipVectorCache: unknown;
  rotationFrameTimer: number | null;
  renderFrame: number | null;
  ngZone: { runOutsideAngular: (fn: () => void) => void };
  renderVectorLines: ReturnType<typeof vi.fn>;
  scheduleRender: ReturnType<typeof vi.fn>;
  scheduleRotationOnlyRender: () => void;
  renderOwnShipVector: (ownShip: { courseOverGroundTrue?: number; speedOverGround?: number }, rangeNm: number, radius: number, viewRotation: number, cfg: Record<string, unknown>) => void;
}

describe('WidgetAisRadarComponent render safeguards', () => {
  let component: RadarTestHarness;
  const makeCfg = (overrides: Record<string, unknown> = {}) => ({
    ...(DEFAULT_CONFIG.ais ?? {}),
    ...overrides
  });

  beforeEach(() => {
    component = Object.create(WidgetAisRadarComponent.prototype) as unknown as RadarTestHarness;
    component.units = {
      convertToUnit: (_unit: string, value: unknown) => value
    };
    component.ownShipLayer = {};
    component.ownShipVectorCache = null;
    component.rotationFrameTimer = null;
    component.renderFrame = null;
    component.ngZone = {
      runOutsideAngular: (fn: () => void) => fn()
    };
    component.renderVectorLines = vi.fn();
    component.scheduleRender = vi.fn();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('uses deadband 1.0 deg for rotation settle checks', () => {
    expect((WidgetAisRadarComponent as unknown as Record<string, number>)['ROTATION_SETTLE_DEADBAND_DEG']).toBe(1);
  });

  it('throttles rotation-only scheduling to one pending timeout', () => {
    vi.useFakeTimers();

    component.scheduleRotationOnlyRender();
    component.scheduleRotationOnlyRender();

    expect(component.scheduleRender).not.toHaveBeenCalled();
    expect(component.rotationFrameTimer).not.toBeNull();

    vi.advanceTimersByTime(33);

    expect(component.scheduleRender).toHaveBeenCalledTimes(1);
    expect(component.rotationFrameTimer).toBeNull();
  });

  it('reuses own-ship vector cache when only view rotation changes', () => {
    const ownShip = {
      courseOverGroundTrue: 90,
      speedOverGround: 5
    };
    const cfg = makeCfg({ showSelf: true, cogVectorsMinutes: 5 });

    component.renderOwnShipVector(ownShip, 12, 100, 0, cfg);
    const firstCache = component.ownShipVectorCache;

    component.renderOwnShipVector(ownShip, 12, 100, 15, cfg);
    const secondCache = component.ownShipVectorCache;

    expect(firstCache).toBeTruthy();
    expect(secondCache).toBe(firstCache);
    expect(component.renderVectorLines).toHaveBeenCalledTimes(2);

    const firstData = component.renderVectorLines.mock.calls[0][2];
    const secondData = component.renderVectorLines.mock.calls[1][2];

    expect(firstData[0].x1).not.toBe(secondData[0].x1);
    expect(firstData[0].y1).not.toBe(secondData[0].y1);
  });

  it('invalidates own-ship vector cache when vector inputs change', () => {
    const cfg = makeCfg({ showSelf: true, cogVectorsMinutes: 5 });

    component.renderOwnShipVector({ courseOverGroundTrue: 90, speedOverGround: 5 }, 12, 100, 0, cfg);
    const firstCache = component.ownShipVectorCache;

    component.renderOwnShipVector({ courseOverGroundTrue: 90, speedOverGround: 7 }, 12, 100, 0, cfg);
    const secondCache = component.ownShipVectorCache;

    expect(firstCache).toBeTruthy();
    expect(secondCache).toBeTruthy();
    expect(secondCache).not.toBe(firstCache);
  });

  it('clears own-ship cache and vectors when self display is disabled', () => {
    component.renderOwnShipVector({ courseOverGroundTrue: 90, speedOverGround: 5 }, 12, 100, 0, makeCfg({
      showSelf: true,
      cogVectorsMinutes: 5
    }));
    expect(component.ownShipVectorCache).toBeTruthy();

    component.renderOwnShipVector({ courseOverGroundTrue: 90, speedOverGround: 5 }, 12, 100, 0, makeCfg({
      showSelf: false,
      cogVectorsMinutes: 5
    }));

    expect(component.ownShipVectorCache).toBeNull();
    const calls = component.renderVectorLines.mock.calls;
    const lastData = calls[calls.length - 1][2];
    expect(lastData).toEqual([]);
  });
});

describe('WidgetAisRadarComponent with stale own-ship data', () => {
  const ownShip = signal<OwnShipState>({});
  let fixture: ComponentFixture<WidgetAisRadarComponent>;

  afterEach(() => vi.restoreAllMocks());

  const create = (viewMode: ViewMode) => {
    TestBed.configureTestingModule({
      imports: [WidgetAisRadarComponent],
      providers: [
        { provide: AisProcessingService, useValue: { ownShip, targets: signal([]), hasCollisionRiskData: signal(false) } },
        { provide: WidgetRuntimeDirective, useValue: { options: () => ({ ais: { ...DEFAULT_CONFIG.ais, viewMode } }) } },
        { provide: UnitsService, useValue: { convertToUnit: (_unit: string, value: number) => value * 180 / Math.PI } },
        { provide: LocalConfigService, useValue: { unsubscribeRemoteSources: () => false } },
        { provide: DialogService, useValue: {} },
        { provide: ToastService, useValue: {} }
      ]
    });
    fixture = TestBed.createComponent(WidgetAisRadarComponent);
    fixture.componentRef.setInput('id', 'w-ais');
    fixture.componentRef.setInput('type', 'widget-ais-radar');
    fixture.componentRef.setInput('theme', {});
    (fixture.componentInstance as unknown as { onResized: (size: { width: number; height: number }) => void }).onResized({ width: 400, height: 400 });
    fixture.detectChanges();
  };
  const host = () => fixture.nativeElement as HTMLElement;
  const masked = () => {
    fixture.detectChanges();
    return [...host().querySelectorAll('.kip-stale-mask')].map(element => element.classList[0]);
  };

  it('masks the radar, not its buttons, while the own position is stale', () => {
    ownShip.set({ position: { latitude: 45, longitude: -73 }, positionStale: false });
    create('north-up');
    expect(masked()).toEqual([]);
    ownShip.set({ position: { latitude: 45, longitude: -73 }, positionStale: true });
    expect(masked()).toHaveLength(1);
    expect(host().querySelector('.kip-stale-mask .radar-root')).not.toBeNull();
    expect(host().querySelector('.kip-stale-mask button')).toBeNull();
  });

  it('masks the radar for a stale orientation in course-up only', () => {
    ownShip.set({ orientationStale: true, lastOrientation: 1 });
    create('north-up');
    expect(masked()).toEqual([]);
    host().querySelector<HTMLButtonElement>('.ais-radar-mode-toggle-button')!.click();
    expect(masked()).toHaveLength(1);
  });

  it('keeps the way the view was turned under the mask', () => {
    const frames: FrameRequestCallback[] = [];
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation(callback => frames.push(callback));
    ownShip.set({ orientationStale: true, lastOrientation: Math.PI / 2 });
    create('course-up');
    frames.splice(0).forEach(draw => draw(0));
    expect(host().querySelector('.radar-rotation')!.getAttribute('transform')).toBe('rotate(270)');
    // Turned back by as much: what stays upright, such as a buoy.
    expect(host().querySelector<SVGGElement>('.radar-rotation')!.style.getPropertyValue('--radar-view-rotation')).toBe('90deg');
  });
});
