import { TestBed } from '@angular/core/testing';
import { DatasetStreamService, IDatasetServiceDatapoint } from '../../core/history/dataset-stream.service';
import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import { BehaviorSubject, Subject, Observable } from 'rxjs';
import { WidgetDataDirective } from './widget-data.directive';
import { DataService, emptyPathUpdate, IPathUpdate } from '../../core/data/data.service';
import { SignalKDeltaService } from '../../core/signalk/signalk-delta.service';
import { UnitsService } from '../../core/data/units.service';
import { IDataStreamLoss } from '../../core/signalk/connection-state-machine.service';
import { createEnvironmentInjector, EnvironmentInjector, signal } from '@angular/core';
import { IWidgetPath } from '../../core/interfaces/widgets-interface';
import type { WidgetConfig } from '../../core/widget/widget-config';
import { IMeta, IPathValueData } from '../../core/interfaces/app-interfaces';

const fakeDataStreamLost = signal<IDataStreamLoss>({ lost: false, since: null });

class FakeDataService {
    readonly dataStreamLost = fakeDataStreamLost.asReadonly();
    calls: {
        path: string;
        source: string;
    }[] = [];
    unsubCalls: {
        path: string;
        source: string;
    }[] = [];
    subjects = new Map<string, Subject<IPathUpdate>>();

    subscribePath(path: string, source?: string): Observable<IPathUpdate> {
        const src = (source?.trim() || 'default');
        const key = `${path}|${src}`;
        this.calls.push({ path, source: src });
        if (!this.subjects.has(key)) {
            this.subjects.set(key, new Subject<IPathUpdate>());
        }
        return this.subjects.get(key)!.asObservable();
    }

    unsubscribePath(path: string, source: string): void {
        this.unsubCalls.push({ path, source });
    }
}

class FakeUnitsService {
    convertToUnit(unit: string, value: number): number {
        if (unit === 'x10')
            return value * 10;
        return value;
    }
}

function makeCfg(opts: {
    key?: string;
    path?: string | null;
    pathType?: 'number' | 'string' | 'Date' | 'boolean';
    sampleTime?: number;
    convertUnitTo?: string | null;
    source?: string | null;
    suppressBootstrapNull?: boolean;
} = {}): WidgetConfig {
    const key = opts.key ?? 'p';
    const paths: Record<string, IWidgetPath> = {
        [key]: {
            description: 'Test path',
            path: opts.path ?? 'navigation.test',
            source: (opts.source ?? null),
            pathType: opts.pathType ?? 'string',
            suppressBootstrapNull: opts.suppressBootstrapNull ?? false,
            isPathConfigurable: true,
            showPathSkUnitsFilter: false,
            pathSkUnitsFilter: null,
            convertUnitTo: (opts.convertUnitTo ?? undefined) as unknown as string,
            sampleTime: opts.sampleTime ?? 1000,
            supportsPut: false
        }
    };
    return {
        title: 'Test Widget',
        filterSelfPaths: true,
        paths,
        color: 'contrast',
        putEnable: false
    };
}

describe('WidgetDataDirective', () => {
    let directive: WidgetDataDirective;
    let dataSvc: FakeDataService;

    beforeEach(() => {
        TestBed.configureTestingModule({
            providers: [
                WidgetDataDirective,
                { provide: DataService, useClass: FakeDataService },
                { provide: UnitsService, useClass: FakeUnitsService }
            ]
        });
        directive = TestBed.inject(WidgetDataDirective);
        dataSvc = TestBed.inject(DataService) as unknown as FakeDataService;
    });

    afterEach(() => {
        vi.useRealTimers();
        vi.restoreAllMocks();
    });

    it('subscribes and receives updates for a valid path', async () => {
        const cfg = makeCfg({ path: 'env.test', source: null, pathType: 'string', sampleTime: 50 });
        directive.applyDataConfigDiff(cfg);

        const received: unknown[] = [];
        directive.observe('p', update => {
            received.push(update?.data?.value);
            if (received.length === 2) {
                expect(received).toEqual(['A', 'B']);
                ;
            }
        });

        const subj = dataSvc.subjects.get('env.test|default')!;
        subj.next({ data: { value: 'A', timestamp: new Date() }, state: 'normal' } as IPathUpdate);
        subj.next({ data: { value: 'B', timestamp: new Date() }, state: 'normal' } as IPathUpdate);
    });

    it('resubscribes to DataService when source changes', async () => {
        const cfg1 = makeCfg({ path: 'env.switch', source: null, pathType: 'string', sampleTime: 50 });
        directive.applyDataConfigDiff(cfg1);

        const hits: string[] = [];
        directive.observe('p', update => {
            hits.push(String(update?.data?.value));
            if (hits.length === 3) {
                expect(hits).toEqual(['A1', 'B2', 'B3']);
                const sources = dataSvc.calls.map(c => c.source);
                expect(sources).toContain('default');
                expect(sources).toContain('n2k');
                ;
            }
        });

        const subjDefault = dataSvc.subjects.get('env.switch|default')!;
        subjDefault.next({ data: { value: 'A1', timestamp: new Date() }, state: 'normal' } as IPathUpdate);

        const cfg2 = makeCfg({ path: 'env.switch', source: 'n2k', pathType: 'string', sampleTime: 50 });
        directive.applyDataConfigDiff(cfg2);

        // Old source should no longer be listened to
        subjDefault.next({ data: { value: 'A2', timestamp: new Date() }, state: 'normal' } as IPathUpdate);

        const subjN2k = dataSvc.subjects.get('env.switch|n2k')!;
        subjN2k.next({ data: { value: 'B2', timestamp: new Date() }, state: 'normal' } as IPathUpdate);
        subjN2k.next({ data: { value: 'B3', timestamp: new Date() }, state: 'normal' } as IPathUpdate);
    });

    it('does not resubscribe within the default source cluster', () => {
        const cfg1 = makeCfg({ path: 'nav.x', source: undefined });
        directive.applyDataConfigDiff(cfg1);
        directive.observe('p', () => { });

        const initialCalls = dataSvc.calls.length;

        const cfg2 = makeCfg({ path: 'nav.x', source: '' });
        directive.applyDataConfigDiff(cfg2);

        const cfg3 = makeCfg({ path: 'nav.x', source: null });
        directive.applyDataConfigDiff(cfg3);

        expect(dataSvc.calls.length).toBe(initialCalls);
    });

    it('replaces observer when observe() is called with a new callback', async () => {
        const cfg = makeCfg({ path: 'env.obs', source: null });
        directive.applyDataConfigDiff(cfg);

        const hitsA: string[] = [];
        const hitsB: string[] = [];

        const cbA = (u: IPathUpdate) => hitsA.push(u?.data?.value);
        const cbB = (u: IPathUpdate) => {
            hitsB.push(u?.data?.value);
            if (hitsB.length === 2) {
                expect(hitsA).toEqual(['X1']);
                expect(hitsB).toEqual(['X2', 'X3']);
                ;
            }
        };

        directive.observe('p', cbA);
        const subj = dataSvc.subjects.get('env.obs|default')!;
        subj.next({ data: { value: 'X1', timestamp: new Date() }, state: 'normal' } as IPathUpdate);

        directive.observe('p', cbB);
        subj.next({ data: { value: 'X2', timestamp: new Date() }, state: 'normal' } as IPathUpdate);
        subj.next({ data: { value: 'X3', timestamp: new Date() }, state: 'normal' } as IPathUpdate);
    });

    it('cleans up subscription when path becomes empty and reports no data once', () => {
        const cfg1 = makeCfg({ path: 'env.clean', source: null });
        directive.applyDataConfigDiff(cfg1);

        const received: unknown[] = [];
        directive.observe('p', u => received.push(u?.data?.value));

        const subj = dataSvc.subjects.get('env.clean|default')!;
        subj.next({ data: { value: 'C1', timestamp: new Date() }, state: 'normal' } as IPathUpdate);
        expect(received).toEqual(['C1']);

        const cfg2 = makeCfg({ path: '' as string, source: null });
        directive.applyDataConfigDiff(cfg2);

        // The cleared path sends one null so the widget stops showing 'C1'; later values don't arrive.
        subj.next({ data: { value: 'C2', timestamp: new Date() }, state: 'normal' } as IPathUpdate);
        expect(received).toEqual(['C1', null]);
    });

    it('does nothing when observing the same signature twice', async () => {
        const cfg = makeCfg({ path: 'env.same', source: null, pathType: 'string', sampleTime: 50 });
        directive.applyDataConfigDiff(cfg);

        const hits: string[] = [];
        const cb = (u: IPathUpdate) => {
            hits.push(String(u?.data?.value));
            if (hits.length === 2) {
                // Only one subscription should have been created
                expect(dataSvc.calls.length).toBe(1);
                expect(dataSvc.calls[0]).toEqual({ path: 'env.same', source: 'default' });
                expect(hits).toEqual(['S1', 'S2']);
                ;
            }
        };

        // Call observe twice with the same callback and unchanged config
        directive.observe('p', cb);
        const subj = dataSvc.subjects.get('env.same|default')!;
        subj.next({ data: { value: 'S1', timestamp: new Date() }, state: 'normal' } as IPathUpdate);

        directive.observe('p', cb);
        // No new subscribePath call should occur
        expect(dataSvc.calls.length).toBe(1);
        subj.next({ data: { value: 'S2', timestamp: new Date() }, state: 'normal' } as IPathUpdate);
    });

    it('does not subscribe when observing empty path twice', () => {
        const cfg = makeCfg({ path: '' as string, source: null });
        directive.applyDataConfigDiff(cfg);

        const cb = () => { };
        directive.observe('p', cb);
        directive.observe('p', cb);

        // No DataService.subscribePath should have been called
        expect(dataSvc.calls.length).toBe(0);
    });

    it('rewires pipeline on signature change (convertUnitTo) while reusing base stream', () => {
        // Initial config: number path, no conversion
        const cfg1 = makeCfg({ path: 'env.rewire', source: null, pathType: 'number', sampleTime: 50 });
        directive.applyDataConfigDiff(cfg1);

        const hits: number[] = [];
        directive.observe('p', u => hits.push(u?.data?.value as number));

        // Single base subscription should be created
        expect(dataSvc.calls.length).toBe(1);
        expect(dataSvc.calls[0]).toEqual({ path: 'env.rewire', source: 'default' });

        const subj = dataSvc.subjects.get('env.rewire|default')!;
        subj.next({ data: { value: 2, timestamp: new Date() }, state: 'normal' } as IPathUpdate);
        expect(hits).toEqual([2]);

        // Change only convertUnitTo (part of signature), keep base identity (path+source) the same
        const cfg2 = makeCfg({ path: 'env.rewire', source: null, pathType: 'number', convertUnitTo: 'x10', sampleTime: 50 });
        directive.applyDataConfigDiff(cfg2);

        // DataService should NOT have been called again (base reused)
        expect(dataSvc.calls.length).toBe(1);

        // Next emission should reflect new pipeline (converted by x10)
        subj.next({ data: { value: 3, timestamp: new Date() }, state: 'normal' } as IPathUpdate);
        expect(hits).toEqual([2, 30]);
    });

    it('suppresses leading bootstrap null values when configured', async () => {
        vi.useFakeTimers();
        const cfg = makeCfg({ path: 'env.bootstrap', source: null, pathType: 'number', sampleTime: 50, suppressBootstrapNull: true });
        directive.applyDataConfigDiff(cfg);

        const hits: (number | null)[] = [];
        directive.observe('p', u => hits.push((u?.data?.value as number | null) ?? null));

        const subj = dataSvc.subjects.get('env.bootstrap|default')!;
        subj.next({ data: { value: null, timestamp: null }, state: 'normal' } as IPathUpdate);
        await vi.advanceTimersByTimeAsync(60);
        expect(hits).toEqual([]);

        subj.next({ data: { value: 12, timestamp: new Date() }, state: 'normal' } as IPathUpdate);
        expect(hits).toEqual([12]);
    });

    it('still emits later null values after the first non-null when suppressBootstrapNull is enabled', async () => {
        vi.useFakeTimers();
        const cfg = makeCfg({ path: 'env.bootstrap-reset', source: null, pathType: 'number', sampleTime: 30, suppressBootstrapNull: true });
        directive.applyDataConfigDiff(cfg);

        const hits: (number | null)[] = [];
        directive.observe('p', u => hits.push((u?.data?.value as number | null) ?? null));

        const subj = dataSvc.subjects.get('env.bootstrap-reset|default')!;
        subj.next({ data: { value: null, timestamp: null }, state: 'normal' } as IPathUpdate);
        await vi.advanceTimersByTimeAsync(35);
        expect(hits).toEqual([]);

        subj.next({ data: { value: 21, timestamp: new Date() }, state: 'normal' } as IPathUpdate);
        expect(hits).toEqual([21]);

        subj.next({ data: { value: null, timestamp: null }, state: 'normal' } as IPathUpdate);
        await vi.advanceTimersByTimeAsync(35);
        expect(hits).toEqual([21, null]);
    });

    it('lets a stale null through suppressBootstrapNull, so a path stale at startup is reported', async () => {
        vi.useFakeTimers();
        const cfg = makeCfg({ path: 'env.stale-boot', source: null, pathType: 'number', sampleTime: 50, suppressBootstrapNull: true });
        directive.applyDataConfigDiff(cfg);

        const hits: IPathUpdate[] = [];
        directive.observe('p', u => hits.push(u));

        const since = new Date('2026-03-28T10:01:15.000Z');
        dataSvc.subjects.get('env.stale-boot|default')!
            .next({ data: { value: null, timestamp: null }, state: 'normal', staleness: { stale: true, since, lastValue: null }, meta: null });

        expect(hits.map(u => [u.data.value, u.staleness])).toEqual([[null, { stale: true, since, lastValue: null }]]);
    });

    it('keeps staleness through unit conversion, converting the last good value too', async () => {
        vi.useFakeTimers();
        const cfg = makeCfg({ path: 'env.stale-units', source: null, pathType: 'number', sampleTime: 50, convertUnitTo: 'x10' });
        directive.applyDataConfigDiff(cfg);

        const hits: IPathUpdate[] = [];
        directive.observe('p', u => hits.push(u));

        const since = new Date('2026-03-28T10:01:15.000Z');
        dataSvc.subjects.get('env.stale-units|default')!
            .next({ data: { value: null, timestamp: null }, state: 'normal', staleness: { stale: true, since, lastValue: 3 }, meta: null });

        expect(hits[0].staleness).toEqual({ stale: true, since, lastValue: 30 });
    });

    it('treats suppressBootstrapNull as part of the path signature', () => {
        const cfg1 = makeCfg({ path: 'env.sig', source: null, pathType: 'number', sampleTime: 50, suppressBootstrapNull: false });
        directive.applyDataConfigDiff(cfg1);
        directive.observe('p', () => { });

        expect(dataSvc.calls.length).toBe(1);

        const cfg2 = makeCfg({ path: 'env.sig', source: null, pathType: 'number', sampleTime: 50, suppressBootstrapNull: true });
        directive.applyDataConfigDiff(cfg2);

        expect(dataSvc.calls.length).toBe(1);
    });

    it('applies sampleTime: emits initial immediately and latest per interval', async () => {
        vi.useFakeTimers();
        const cfg = makeCfg({ path: 'env.sample', source: null, pathType: 'string', sampleTime: 50 });
        directive.applyDataConfigDiff(cfg);

        const hits: string[] = [];
        directive.observe('p', u => hits.push(String(u?.data?.value)));

        const subj = dataSvc.subjects.get('env.sample|default')!;
        // Emit two quick values; first should be received immediately (initial$),
        // second should appear after the sample window as the latest sampled value.
        subj.next({ data: { value: 'A', timestamp: new Date() }, state: 'normal' } as IPathUpdate);
        subj.next({ data: { value: 'B', timestamp: new Date() }, state: 'normal' } as IPathUpdate);
        await vi.advanceTimersByTimeAsync(60);
        expect(hits).toEqual(['A', 'B']);

        // Next value appears at next sampling tick
        subj.next({ data: { value: 'C', timestamp: new Date() }, state: 'normal' } as IPathUpdate);
        await vi.advanceTimersByTimeAsync(60);
        expect(hits).toEqual(['A', 'B', 'C']);
    });

    it('applies convertUnitTo to numeric values (initial + sampled)', async () => {
        vi.useFakeTimers();
        const cfg = makeCfg({ path: 'env.units', source: null, pathType: 'number', sampleTime: 50, convertUnitTo: 'x10' });
        directive.applyDataConfigDiff(cfg);

        const hits: number[] = [];
        directive.observe('p', u => hits.push(u?.data?.value as number));

        const subj = dataSvc.subjects.get('env.units|default')!;
        // Initial should be converted immediately
        subj.next({ data: { value: 1, timestamp: new Date() }, state: 'normal' } as IPathUpdate);
        // Next two quick emissions; only latest sampled should be delivered after tick
        subj.next({ data: { value: 2, timestamp: new Date() }, state: 'normal' } as IPathUpdate);
        subj.next({ data: { value: 3, timestamp: new Date() }, state: 'normal' } as IPathUpdate);
        await vi.advanceTimersByTimeAsync(60);
        expect(hits).toEqual([10, 30]);
    });

    it('supports observer-level min/max compounding with sampling', async () => {
        vi.useFakeTimers();
        const cfg = makeCfg({ path: 'env.stats', source: null, pathType: 'number', sampleTime: 40 });
        directive.applyDataConfigDiff(cfg);

        const stats = { min: Number.POSITIVE_INFINITY, max: Number.NEGATIVE_INFINITY, values: [] as number[] };
        directive.observe('p', u => {
            const v = u?.data?.value as number;
            stats.values.push(v);
            if (v < stats.min)
                stats.min = v;
            if (v > stats.max)
                stats.max = v;
        });

        const subj = dataSvc.subjects.get('env.stats|default')!;
        // Initial emission updates min/max immediately
        subj.next({ data: { value: 5, timestamp: new Date() }, state: 'normal' } as IPathUpdate);
        expect(stats.values).toEqual([5]);
        expect(stats.min).toBe(5);
        expect(stats.max).toBe(5);

        // Burst of values within one sample window - only last should be sampled in next tick
        subj.next({ data: { value: 7, timestamp: new Date() }, state: 'normal' } as IPathUpdate);
        subj.next({ data: { value: 3, timestamp: new Date() }, state: 'normal' } as IPathUpdate);
        subj.next({ data: { value: 9, timestamp: new Date() }, state: 'normal' } as IPathUpdate);
        await vi.advanceTimersByTimeAsync(45);
        // After first sampling window: min/max should reflect 5 (initial) and 9 (sampled)
        expect(stats.values).toEqual([5, 9]);
        expect(stats.min).toBe(5);
        expect(stats.max).toBe(9);

        // Another burst leading to a new higher max; the lower value '1' occurs within
        // the sample window but is not the latest, so it is not observed by the subscriber.
        subj.next({ data: { value: 1, timestamp: new Date() }, state: 'normal' } as IPathUpdate);
        subj.next({ data: { value: 12, timestamp: new Date() }, state: 'normal' } as IPathUpdate);
        await vi.advanceTimersByTimeAsync(45);
        expect(stats.values).toEqual([5, 9, 12]);
        expect(stats.min).toBe(5);
        expect(stats.max).toBe(12);
    });

    it('updates sampling cadence when sampleTime changes without resubscribing base', async () => {
        vi.useFakeTimers();
        // Initial sampleTime: 100ms
        const cfg1 = makeCfg({ path: 'env.cadence', source: null, pathType: 'string', sampleTime: 100 });
        directive.applyDataConfigDiff(cfg1);

        const hits: string[] = [];
        directive.observe('p', u => hits.push(String(u?.data?.value)));

        // One base subscription should be created
        expect(dataSvc.calls.length).toBe(1);
        expect(dataSvc.calls[0]).toEqual({ path: 'env.cadence', source: 'default' });

        const subj = dataSvc.subjects.get('env.cadence|default')!;
        // Initial emission is immediate
        subj.next({ data: { value: 'A', timestamp: new Date() }, state: 'normal' } as IPathUpdate);
        // Burst within first 100ms window
        subj.next({ data: { value: 'B', timestamp: new Date() }, state: 'normal' } as IPathUpdate);
        subj.next({ data: { value: 'C', timestamp: new Date() }, state: 'normal' } as IPathUpdate);
        // Not yet at 100ms: should still only have initial
        await vi.advanceTimersByTimeAsync(90);
        expect(hits).toEqual(['A']);
        // Cross the first sampling boundary: latest ('C') is emitted
        await vi.advanceTimersByTimeAsync(20);
        expect(hits).toEqual(['A', 'C']);

        // Change only sampleTime to 30ms; base identity (path+source) unchanged
        const cfg2 = makeCfg({ path: 'env.cadence', source: null, pathType: 'string', sampleTime: 30 });
        directive.applyDataConfigDiff(cfg2);

        // DataService should NOT have been called again (no new base subscription)
        expect(dataSvc.calls.length).toBe(1);

        // New emissions under the new 30ms cadence
        subj.next({ data: { value: 'D', timestamp: new Date() }, state: 'normal' } as IPathUpdate);
        subj.next({ data: { value: 'E', timestamp: new Date() }, state: 'normal' } as IPathUpdate);
        // After rewire, the first next value ('D') is emitted immediately (initial$),
        // and then sampling resumes for subsequent values.
        await vi.advanceTimersByTimeAsync(20);
        expect(hits).toEqual(['A', 'C', 'D']);
        // After crossing 30ms boundary, latest ('E') should be emitted
        await vi.advanceTimersByTimeAsync(15);
        expect(hits).toEqual(['A', 'C', 'D', 'E']);

        // Next single value should appear after next 30ms window
        subj.next({ data: { value: 'F', timestamp: new Date() }, state: 'normal' } as IPathUpdate);
        await vi.advanceTimersByTimeAsync(35);
        expect(hits).toEqual(['A', 'C', 'D', 'E', 'F']);
    });

    it('gives a path key\'s metadata as a signal, asked for before or after it arrives', () => {
        directive.applyDataConfigDiff(makeCfg({ path: 'env.meta' }));
        const early = directive.metaOf('p');
        expect(early()).toBeNull();
        directive.observe('p', () => undefined);

        const zones = { zones: [{ lower: 0, upper: 10, state: 'alarm' }] } as unknown as IPathUpdate['meta'];
        dataSvc.subjects.get('env.meta|default')!.next({ data: { value: 'A', timestamp: new Date() }, state: 'normal', meta: zones } as IPathUpdate);

        expect(early()).toBe(zones);
        expect(directive.metaOf('p')()).toBe(zones);
    });

    it('clears a path key\'s metadata once the path is removed', () => {
        directive.applyDataConfigDiff(makeCfg({ path: 'env.meta2' }));
        const meta = directive.metaOf('p');
        directive.observe('p', () => undefined);
        dataSvc.subjects.get('env.meta2|default')!.next({ data: { value: 'A', timestamp: new Date() }, state: 'normal', meta: { units: 'm' } } as IPathUpdate);
        expect(meta()).toEqual({ units: 'm' });

        directive.applyDataConfigDiff(makeCfg({ path: '' as string }));
        expect(meta()).toBeNull();
    });
});

describe('WidgetDataDirective.chartedZones', () => {
    it('gives the zones of the path in the unit of the chart, follows another path, and none while the widget ignores them', () => {
        const updates = new Map<string, BehaviorSubject<IPathUpdate>>();
        const readPath = vi.fn((path: string) => {
            const meta = { zones: [{ state: 'warn', lower: path === 'self.a' ? 2 : 3 }] };
            const subject = new BehaviorSubject({ ...emptyPathUpdate(), meta } as unknown as IPathUpdate);
            updates.set(path, subject);
            return subject;
        });
        TestBed.configureTestingModule({
            providers: [WidgetDataDirective, { provide: DataService, useValue: { readPath } },
                { provide: UnitsService, useValue: { convertToUnit: (_unit: string, value: number) => value * 10, getSymbol: () => 'u' } }]
        });
        const path = signal('self.a');
        const directive = TestBed.inject(WidgetDataDirective);
        const zones = directive.chartedZones(() => ({ path: path(), source: null, unit: 'x10' }));
        TestBed.tick();
        expect(zones()).toEqual([{ state: 'warn', lower: 20 }]);
        expect(readPath).toHaveBeenLastCalledWith('self.a', 'default');

        path.set('self.b');
        TestBed.tick();
        expect(zones()).toEqual([{ state: 'warn', lower: 30 }]);
        expect(updates.get('self.a')?.observed).toBe(false);

        directive.applyDataConfigDiff({ ignoreZones: true } as WidgetConfig);
        expect(zones()).toEqual([]);
    });
});

describe('WidgetDataDirective stale signal', () => {
    let directive: WidgetDataDirective;
    let dataSvc: FakeDataService;
    const dataStreamLost = fakeDataStreamLost;

    const staleUpdate = (): IPathUpdate =>
        ({ data: { value: null, timestamp: null }, state: 'normal', staleness: { stale: true, since: new Date(), lastValue: null }, meta: null });
    const freshUpdate = (value: number): IPathUpdate =>
        ({ data: { value, timestamp: new Date() }, state: 'normal', staleness: { stale: false, since: null, lastValue: null }, meta: null });

    beforeEach(() => {
        dataStreamLost.set({ lost: false, since: null });
        TestBed.configureTestingModule({
            providers: [
                WidgetDataDirective,
                { provide: DataService, useClass: FakeDataService },
                { provide: UnitsService, useClass: FakeUnitsService }
            ]
        });
        directive = TestBed.inject(WidgetDataDirective);
        dataSvc = TestBed.inject(DataService) as unknown as FakeDataService;
        directive.applyDataConfigDiff(makeCfg({ path: 'env.stale', pathType: 'number' }));
        directive.observe('p', () => undefined);
    });

    it('is true while an observed path is stale, false again once it recovers', async () => {
        vi.useFakeTimers();
        directive.observe('p', () => 0); // rebuild the pipeline under fake timers
        const subj = dataSvc.subjects.get('env.stale|default')!;
        expect(directive.staleness().level).toBe('none');

        subj.next(staleUpdate());
        expect(directive.staleness().level).not.toBe('none');

        subj.next(freshUpdate(4));
        await vi.advanceTimersByTimeAsync(1000); // next sample
        expect(directive.staleness().level).toBe('none');
        vi.useRealTimers();
    });

    it('ignores a lost data stream: the dashboard shows it, not each widget', () => {
        dataStreamLost.set({ lost: true, since: new Date() });
        expect(directive.staleness().level).toBe('none');
        dataStreamLost.set({ lost: false, since: null });
    });

    it('forgets a stale path once the widget no longer reads it', () => {
        dataSvc.subjects.get('env.stale|default')!.next(staleUpdate());

        directive.applyDataConfigDiff(makeCfg({ path: 'env.other', pathType: 'number' }));

        expect(directive.staleness().level).toBe('none');
    });
});

describe('WidgetDataDirective releasing DataService registrations', () => {
    let directive: WidgetDataDirective;
    let dataSvc: FakeDataService;

    beforeEach(() => {
        TestBed.configureTestingModule({
            providers: [
                WidgetDataDirective,
                { provide: DataService, useClass: FakeDataService },
                { provide: UnitsService, useClass: FakeUnitsService }
            ]
        });
        directive = TestBed.inject(WidgetDataDirective);
        dataSvc = TestBed.inject(DataService) as unknown as FakeDataService;
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    it('releases every subscribed path when the directive is destroyed', () => {
        const cfg = makeCfg({ key: 'p1', path: 'navigation.speedOverGround', source: 'gps-1' });
        cfg.paths = {
            ...cfg.paths,
            p2: { ...(cfg.paths as Record<string, IWidgetPath>)['p1'], path: 'navigation.headingTrue', source: 'compass-1' }
        };
        directive.applyDataConfigDiff(cfg);
        directive.observe('p1', () => { });
        directive.observe('p2', () => { });

        expect(dataSvc.unsubCalls).toEqual([]);
        TestBed.resetTestingModule();

        expect(dataSvc.unsubCalls).toContainEqual({ path: 'navigation.speedOverGround', source: 'gps-1' });
        expect(dataSvc.unsubCalls).toContainEqual({ path: 'navigation.headingTrue', source: 'compass-1' });
        expect(dataSvc.unsubCalls.length).toBe(2);
    });

    it('releases the old path when a widget is reconfigured to point at a different path, and does not release the new one', () => {
        const cfgA = makeCfg({ path: 'navigation.speedOverGround', source: 'gps-1' });
        directive.applyDataConfigDiff(cfgA);
        directive.observe('p', () => { });
        expect(dataSvc.unsubCalls).toEqual([]);

        const cfgB = makeCfg({ path: 'navigation.headingTrue', source: 'compass-1' });
        directive.applyDataConfigDiff(cfgB);

        expect(dataSvc.unsubCalls).toEqual([{ path: 'navigation.speedOverGround', source: 'gps-1' }]);
    });

    it('does not release the registration when only the callback changes and the path stays the same', () => {
        const cfg = makeCfg({ path: 'navigation.speedOverGround', source: 'gps-1' });
        directive.applyDataConfigDiff(cfg);
        directive.observe('p', () => { });
        directive.observe('p', () => { }); // different callback, same path/source

        expect(dataSvc.calls.length).toBe(1); // only ever subscribed once
        expect(dataSvc.unsubCalls).toEqual([]);
    });

    it('releases a path removed from the widget config via applyDataConfigDiff', () => {
        const cfgA = makeCfg({ key: 'p1', path: 'navigation.speedOverGround', source: 'gps-1' });
        directive.applyDataConfigDiff(cfgA);
        directive.observe('p1', () => { });

        directive.applyDataConfigDiff(makeCfg({ key: 'p2', path: 'navigation.headingTrue', source: 'compass-1' }));

        expect(dataSvc.unsubCalls).toEqual([{ path: 'navigation.speedOverGround', source: 'gps-1' }]);
    });
});

describe('WidgetDataDirective shared DataService registrations (real DataService, two widgets)', () => {
    afterEach(() => {
        vi.useRealTimers();
    });

    it('destroying one widget does not break another widget still sharing the same (path, source)', async () => {
        vi.useFakeTimers();
        const dataPathUpdates$ = new Subject<IPathValueData>();
        TestBed.configureTestingModule({
            providers: [
                WidgetDataDirective,
                DataService,
                {
                    provide: SignalKDeltaService,
                    useValue: {
                        subscribeDataPathsUpdates: () => dataPathUpdates$.asObservable(),
                        subscribeMetadataUpdates: () => new Subject().asObservable(),
                        subscribeNotificationsUpdates: () => new Subject().asObservable(),
                    },
                },
                { provide: UnitsService, useClass: FakeUnitsService }
            ]
        });

        // directiveA: the module's own singleton instance (a first widget).
        const directiveA = TestBed.inject(WidgetDataDirective);
        // directiveB: a genuinely independent second instance (a second widget), created
        // inside the same injection context so its inject(DataService) resolves to the
        // SAME real DataService instance as directiveA - exactly like two separate
        // widget-host2 instances on a dashboard both pointing at the same sensor path.
        const directiveB = TestBed.runInInjectionContext(() => new WidgetDataDirective());

        // Widget configs store the fully-resolved path (as DataService itself keys on),
        // while the mock delta below uses the raw Signal K wire format (context + bare
        // path) - matching data.service.spec.ts's own convention.
        const cfg = makeCfg({ path: 'self.navigation.speedOverGround', source: 'gps-1' });

        // Seed the real value BEFORE either widget subscribes, so subscribePath()'s
        // initial snapshot (read from DataService's already-updated cache) already has
        // it - matching how a widget added to a dashboard after data has been flowing
        // for a while immediately shows the current value via the take(1) fast path,
        // rather than needing to wait a full sampleTime interval for the next sample.
        dataPathUpdates$.next({
            context: 'self', path: 'navigation.speedOverGround', source: 'gps-1',
            timestamp: '2026-01-01T00:00:01.000Z', value: 5.1,
        });

        directiveA.applyDataConfigDiff(cfg);
        const hitsA: IPathUpdate[] = [];
        directiveA.observe('p', u => hitsA.push(u));

        directiveB.applyDataConfigDiff(cfg);
        const hitsB: IPathUpdate[] = [];
        directiveB.observe('p', u => hitsB.push(u));

        await vi.advanceTimersByTimeAsync(0); // flush the take(1) fast-path
        expect(hitsA[hitsA.length - 1].data.value).toBe(5.1);
        expect(hitsB[hitsB.length - 1].data.value).toBe(5.1);

        // Widget A is destroyed (dashboard switch, widget removed, etc.). Widget B is
        // still using the exact same (path, source) and must keep receiving live data,
        // not have its shared Subject silently completed out from under it.
        directiveA.ngOnDestroy();

        dataPathUpdates$.next({
            context: 'self', path: 'navigation.speedOverGround', source: 'gps-1',
            timestamp: '2026-01-01T00:00:02.000Z', value: 7.7,
        });
        await vi.advanceTimersByTimeAsync(1100); // past the default 1000ms sampleTime
        expect(hitsB[hitsB.length - 1].data.value).toBe(7.7);
    });
});

describe('WidgetDataDirective wildcard paths (real DataService)', () => {
    let directive: WidgetDataDirective;
    let dataPathUpdates$: Subject<IPathValueData>;
    let metadataUpdates$: Subject<IMeta>;
    const reading = (path: string, value: unknown, extra: Partial<IPathValueData> = {}): IPathValueData =>
        ({ context: 'self', path, source: 'n2k.1', timestamp: '2026-01-01T00:00:01.000Z', value, ...extra });

    beforeEach(() => {
        dataPathUpdates$ = new Subject<IPathValueData>();
        metadataUpdates$ = new Subject<IMeta>();
        TestBed.configureTestingModule({
            providers: [
                WidgetDataDirective,
                DataService,
                {
                    provide: SignalKDeltaService,
                    useValue: {
                        subscribeDataPathsUpdates: () => dataPathUpdates$.asObservable(),
                        subscribeMetadataUpdates: () => metadataUpdates$.asObservable(),
                        subscribeNotificationsUpdates: () => new Subject().asObservable(),
                    },
                },
                { provide: UnitsService, useClass: FakeUnitsService }
            ]
        });
        directive = TestBed.inject(WidgetDataDirective);
    });

    afterEach(() => vi.useRealTimers());

    it('delivers the known paths before observe() returns, then each path\'s latest update once per sampleTime', async () => {
        vi.useFakeTimers();
        dataPathUpdates$.next(reading('propulsion.port.revolutions', 30));
        dataPathUpdates$.next(reading('navigation.speedOverGround', 5));
        directive.applyDataConfigDiff(makeCfg({ path: 'self.propulsion.*', pathType: 'number', convertUnitTo: 'x10', sampleTime: 500 }));

        const hits: [string, unknown][] = [];
        directive.observe('p', (update, path) => hits.push([path, update.data.value]));
        expect(hits).toEqual([['self.propulsion.port.revolutions', 30]]);

        dataPathUpdates$.next(reading('propulsion.port.revolutions', 31));
        dataPathUpdates$.next(reading('propulsion.starboard.revolutions', 40));
        dataPathUpdates$.next(reading('propulsion.port.revolutions', 32));
        await vi.advanceTimersByTimeAsync(499);
        expect(hits).toHaveLength(1);

        await vi.advanceTimersByTimeAsync(1);
        // The latest of each path, together; no unit conversion.
        expect(hits).toEqual([
            ['self.propulsion.port.revolutions', 30],
            ['self.propulsion.port.revolutions', 32],
            ['self.propulsion.starboard.revolutions', 40],
        ]);
    });

    it('delivers the first update at once when no path was known, then samples', async () => {
        vi.useFakeTimers();
        directive.applyDataConfigDiff(makeCfg({ path: 'self.propulsion.*', sampleTime: 500 }));
        const hits: unknown[] = [];
        directive.observe('p', update => hits.push(update.data.value));
        expect(hits).toEqual([]);

        dataPathUpdates$.next(reading('propulsion.port.revolutions', 30));
        expect(hits).toEqual([30]);

        dataPathUpdates$.next(reading('propulsion.port.revolutions', 31));
        expect(hits).toEqual([30]);
        await vi.advanceTimersByTimeAsync(500);
        expect(hits).toEqual([30, 31]);
    });

    it('tracks staleness per path found under the prefix', async () => {
        vi.useFakeTimers();
        directive.applyDataConfigDiff(makeCfg({ path: 'self.propulsion.*' }));
        directive.observe('p', () => undefined);
        dataPathUpdates$.next(reading('propulsion.port.revolutions', 30));
        dataPathUpdates$.next(reading('propulsion.starboard.revolutions', 31));

        dataPathUpdates$.next(reading('propulsion.port.revolutions', null, { staleSince: '2026-01-01T00:02:00.000Z', lastValue: 30 }));
        await vi.advanceTimersByTimeAsync(1000);
        expect(directive.staleness().level).not.toBe('none');

        dataPathUpdates$.next(reading('propulsion.port.revolutions', 29));
        await vi.advanceTimersByTimeAsync(1000);
        expect(directive.staleness().level).toBe('none');
    });

    it('delivers metadata changes as updates of the path', async () => {
        vi.useFakeTimers();
        dataPathUpdates$.next(reading('propulsion.port.revolutions', 30));
        directive.applyDataConfigDiff(makeCfg({ path: 'self.propulsion.*' }));
        const hits: [string, unknown, string | undefined][] = [];
        directive.observe('p', (update, path) => hits.push([path, update.data.value, update.meta?.displayName]));

        metadataUpdates$.next({ context: 'self', path: 'propulsion.port.revolutions', meta: { description: 'Revs', units: 'Hz', displayName: 'Main', properties: {} } });
        await vi.advanceTimersByTimeAsync(1000);

        expect(hits.at(-1)).toEqual(['self.propulsion.port.revolutions', 30, 'Main']);
    });

    it('swaps the callback of an unchanged wildcard without resubscribing, replaying each path\'s latest update', async () => {
        vi.useFakeTimers();
        dataPathUpdates$.next(reading('propulsion.port.revolutions', 30));
        directive.applyDataConfigDiff(makeCfg({ path: 'self.propulsion.*' }));
        const subscribeTree = vi.spyOn(TestBed.inject(DataService), 'subscribePathTreeWithMeta');
        const first: unknown[] = [];
        const second: unknown[] = [];
        directive.observe('p', u => first.push(u.data.value));
        directive.observe('p', u => second.push(u.data.value));
        expect(second).toEqual([30]); // replayed, so the new callback decides again

        dataPathUpdates$.next(reading('propulsion.port.revolutions', 31));
        await vi.advanceTimersByTimeAsync(1000);
        expect(first).toEqual([30]);
        expect(second).toEqual([30, 31]);
        expect(subscribeTree).toHaveBeenCalledTimes(1);
    });

    it('reports partial when some used paths are stale, all when every one is, with the last good reading', async () => {
        vi.useFakeTimers();
        dataPathUpdates$.next(reading('propulsion.port.revolutions', 30));
        dataPathUpdates$.next(reading('propulsion.starboard.revolutions', 31));
        directive.applyDataConfigDiff(makeCfg({ path: 'self.propulsion.*' }));
        directive.observe('p', () => undefined);
        expect(directive.staleness()).toEqual({ level: 'none', lastUpdate: null });

        dataPathUpdates$.next(reading('propulsion.port.revolutions', null,
            { timestamp: '2026-01-01T10:00:00.000Z', staleSince: '2026-01-01T10:01:15.000Z', lastValue: 30 }));
        await vi.advanceTimersByTimeAsync(1000);
        expect(directive.staleness().level).toBe('partial');

        dataPathUpdates$.next(reading('propulsion.starboard.revolutions', null,
            { timestamp: '2026-01-01T10:02:00.000Z', staleSince: '2026-01-01T10:03:15.000Z', lastValue: 31 }));
        await vi.advanceTimersByTimeAsync(1000);
        expect(directive.staleness()).toEqual({ level: 'all', lastUpdate: new Date('2026-01-01T10:02:00.000Z') });
    });

    it('does not count a path the widget does not use', async () => {
        vi.useFakeTimers();
        dataPathUpdates$.next(reading('propulsion.port.revolutions', 30));
        dataPathUpdates$.next(reading('propulsion.starboard.revolutions', 31));
        directive.applyDataConfigDiff(makeCfg({ path: 'self.propulsion.*' }));
        // The widget shows the port engine only.
        directive.observe('p', (_update, path) => path.startsWith('self.propulsion.port.'));

        dataPathUpdates$.next(reading('propulsion.starboard.revolutions', null, { staleSince: '2026-01-01T10:01:15.000Z', lastValue: 31 }));
        await vi.advanceTimersByTimeAsync(1000);
        expect(directive.staleness().level).toBe('none');

        dataPathUpdates$.next(reading('propulsion.port.revolutions', null, { staleSince: '2026-01-01T10:01:15.000Z', lastValue: 30 }));
        await vi.advanceTimersByTimeAsync(1000);
        expect(directive.staleness().level).toBe('all');
    });

    it('decides again which paths count when the callback changes (a new device selection)', () => {
        dataPathUpdates$.next(reading('propulsion.port.revolutions', 30));
        dataPathUpdates$.next(reading('propulsion.starboard.revolutions', null, { staleSince: '2026-01-01T10:01:15.000Z', lastValue: 31 }));
        directive.applyDataConfigDiff(makeCfg({ path: 'self.propulsion.*' }));
        directive.observe('p', (_u, path) => path.startsWith('self.propulsion.port.'));
        expect(directive.staleness().level).toBe('none');

        // The user now shows the starboard engine only: it is stale, and silent.
        directive.observe('p', (_u, path) => path.startsWith('self.propulsion.starboard.'));
        expect(directive.staleness().level).toBe('all');
    });

    it('counts a new path only once the widget has said it uses it', async () => {
        vi.useFakeTimers();
        dataPathUpdates$.next(reading('propulsion.port.revolutions', null, { staleSince: '2026-01-01T10:01:15.000Z', lastValue: 30 }));
        directive.applyDataConfigDiff(makeCfg({ path: 'self.propulsion.*', sampleTime: 500 }));
        directive.observe('p', (_u, path) => path.startsWith('self.propulsion.port.'));
        expect(directive.staleness().level).toBe('all');

        // A device the widget does not show appears: no flicker to partial while its sample waits.
        dataPathUpdates$.next(reading('propulsion.starboard.revolutions', 40));
        expect(directive.staleness().level).toBe('all');
        await vi.advanceTimersByTimeAsync(500);
        expect(directive.staleness().level).toBe('all');
    });

    it('gives a pending sample to the new callback when the callback is swapped', async () => {
        vi.useFakeTimers();
        dataPathUpdates$.next(reading('propulsion.port.revolutions', 30));
        directive.applyDataConfigDiff(makeCfg({ path: 'self.propulsion.*', sampleTime: 500 }));
        const first: unknown[] = [];
        const second: unknown[] = [];
        directive.observe('p', update => first.push(update.data.value));
        dataPathUpdates$.next(reading('propulsion.port.revolutions', 31)); // pending

        directive.observe('p', update => second.push(update.data.value));
        await vi.advanceTimersByTimeAsync(500);

        expect(first).toEqual([30]);
        expect(second).toEqual([31]);
    });

    it('changes the staleness together with the value, when data goes stale and when it comes back', async () => {
        vi.useFakeTimers();
        const stale = { staleSince: '2026-01-01T00:02:00.000Z', lastValue: 30 };
        dataPathUpdates$.next(reading('propulsion.port.revolutions', 30));
        directive.applyDataConfigDiff(makeCfg({ path: 'self.propulsion.*', sampleTime: 500 }));
        let widgetStale = false;
        directive.observe('p', update => { widgetStale = update.staleness.stale; });
        const seen = () => ({ card: directive.staleness().level, widgetStale });

        dataPathUpdates$.next(reading('propulsion.port.revolutions', null, stale));
        expect(seen()).toEqual({ card: 'none', widgetStale: false });
        await vi.advanceTimersByTimeAsync(500);
        expect(seen()).toEqual({ card: 'all', widgetStale: true });

        dataPathUpdates$.next(reading('propulsion.port.revolutions', 31));
        expect(seen()).toEqual({ card: 'all', widgetStale: true });
        await vi.advanceTimersByTimeAsync(500);
        expect(seen()).toEqual({ card: 'none', widgetStale: false });
    });

    it('counts the staleness of a pending sample when the callback is swapped', () => {
        vi.useFakeTimers();
        dataPathUpdates$.next(reading('propulsion.port.revolutions', 30));
        directive.applyDataConfigDiff(makeCfg({ path: 'self.propulsion.*', sampleTime: 500 }));
        directive.observe('p', () => undefined);
        dataPathUpdates$.next(reading('propulsion.port.revolutions', null, { staleSince: '2026-01-01T00:02:00.000Z', lastValue: 30 })); // pending

        directive.observe('p', () => true);
        expect(directive.staleness().level).toBe('all');
    });

    it('drops a pending sample when the directive is destroyed', async () => {
        vi.useFakeTimers();
        dataPathUpdates$.next(reading('propulsion.port.revolutions', 30));
        directive.applyDataConfigDiff(makeCfg({ path: 'self.propulsion.*', sampleTime: 500 }));
        const values: unknown[] = [];
        directive.observe('p', update => values.push(update.data.value));
        dataPathUpdates$.next(reading('propulsion.port.revolutions', 31)); // pending

        TestBed.resetTestingModule(); // destroys the directive's injector
        await vi.advanceTimersByTimeAsync(1000);

        expect(values).toEqual([30]);
    });

    it('stops the wildcard, its pending sample and its staleness when the path is removed', async () => {
        vi.useFakeTimers();
        const hits: string[] = [];
        directive.applyDataConfigDiff(makeCfg({ path: 'self.propulsion.*' }));
        directive.observe('p', (_update, path) => hits.push(path));
        dataPathUpdates$.next(reading('propulsion.port.revolutions', null, { staleSince: '2026-01-01T00:02:00.000Z', lastValue: 30 }));
        expect(directive.staleness().level).not.toBe('none');

        dataPathUpdates$.next(reading('propulsion.port.revolutions', 28)); // pending in the sample
        directive.applyDataConfigDiff(makeCfg({ path: '' }));
        dataPathUpdates$.next(reading('propulsion.port.revolutions', 29));
        await vi.advanceTimersByTimeAsync(2000);

        expect(directive.staleness().level).toBe('none');
        expect(hits).toEqual(['self.propulsion.port.revolutions', '']);
    });
});

describe('WidgetDataDirective releases everything when a widget goes (real DataService)', () => {
    it('leaves no DataService registration, tree listener or timer after 100 widgets came and went', async () => {
        vi.useFakeTimers();
        const dataPathUpdates$ = new Subject<IPathValueData>();
        TestBed.configureTestingModule({
            providers: [
                DataService,
                {
                    provide: SignalKDeltaService,
                    useValue: {
                        subscribeDataPathsUpdates: () => dataPathUpdates$.asObservable(),
                        subscribeMetadataUpdates: () => new Subject().asObservable(),
                        subscribeNotificationsUpdates: () => new Subject().asObservable(),
                    },
                },
                { provide: UnitsService, useClass: FakeUnitsService }
            ]
        });
        const data = TestBed.inject(DataService);
        const internals = data as unknown as { _pathRegister: unknown[]; _pathUpdates$: Subject<unknown> };
        const parent = TestBed.inject(EnvironmentInjector);
        const reading = (path: string, value: number): IPathValueData =>
            ({ context: 'self', path, source: 'n2k.1', timestamp: '2026-01-01T00:00:01.000Z', value });
        dataPathUpdates$.next(reading('propulsion.port.revolutions', 30));
        const timersBefore = vi.getTimerCount(); // DataService's own statistics interval

        for (let i = 0; i < 100; i++) {
            const injector = createEnvironmentInjector([WidgetDataDirective], parent);
            const directive = injector.get(WidgetDataDirective);
            directive.applyDataConfigDiff({
                ...makeCfg({ path: 'self.propulsion.*', sampleTime: 500 }),
                paths: {
                    devices: { ...makeCfg({ path: 'self.propulsion.*' }).paths!['p' as never] as object, path: 'self.propulsion.*', sampleTime: 500 } as never,
                    speed: { ...makeCfg({ path: 'self.navigation.speedOverGround' }).paths!['p' as never] as object, path: 'self.navigation.speedOverGround' } as never,
                }
            });
            directive.observe('devices', () => undefined);
            directive.observe('speed', () => undefined);
            dataPathUpdates$.next(reading('propulsion.port.revolutions', 31 + i)); // leaves a sample pending
            injector.destroy();
        }

        expect(internals._pathRegister).toHaveLength(0);
        expect(internals._pathUpdates$.observed).toBe(false);
        expect(vi.getTimerCount()).toBe(timersBefore);
        vi.useRealTimers();
    });
});

describe('WidgetDataDirective observeDataset', () => {
    const staleUpdate = (): IPathUpdate => ({ data: { value: null, timestamp: new Date('2026-01-01T10:00:00Z') }, state: 'normal', staleness: { stale: true, since: new Date(), lastValue: null }, meta: null });
    const freshUpdate = (): IPathUpdate => ({ data: { value: 4, timestamp: new Date() }, state: 'normal', staleness: { stale: false, since: null, lastValue: null }, meta: null });

    it('delivers the dataset points and reports its source as stale, until the subscription stops', () => {
        const points$ = new Subject<IDatasetServiceDatapoint[] | IDatasetServiceDatapoint>();
        const source$ = new BehaviorSubject<IPathUpdate>(freshUpdate());
        TestBed.configureTestingModule({
            providers: [
                WidgetDataDirective,
                { provide: DataService, useClass: FakeDataService },
                { provide: UnitsService, useClass: FakeUnitsService },
                { provide: DatasetStreamService, useValue: {
                    getDatasetBatchThenLiveObservable: (uuid: string) => uuid === 'ds-1' ? points$.asObservable() : null,
                    getDatasetSourceObservable: () => source$.asObservable()
                } }
            ]
        });
        const directive = TestBed.inject(WidgetDataDirective);
        const received: unknown[] = [];
        const ages: boolean[] = [];

        expect(directive.observeDataset('unknown', () => undefined)).toBeNull();
        const sub = directive.observeDataset('ds-1', point => received.push(point), staleness => ages.push(staleness.stale))!;
        expect(ages).toEqual([false]);
        points$.next([]);
        expect(received).toEqual([[]]);
        expect(directive.staleness().level).toBe('none');

        source$.next(staleUpdate());
        expect(directive.staleness()).toEqual({ level: 'all', lastUpdate: new Date('2026-01-01T10:00:00Z') });
        expect(ages).toEqual([false, true]);

        sub.unsubscribe();
        expect(directive.staleness().level).toBe('none');
    });
});
