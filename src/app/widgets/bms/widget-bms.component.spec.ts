import { ComponentFixture, TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { Subject } from 'rxjs';
import { WidgetBmsComponent } from './widget-bms.component';
import { DEFAULT_CONFIG } from './widget-bms.config';
import { IPathUpdateWithPath, FRESH_STALENESS } from '../../core/data/data.service';
import { WidgetDataDirective } from '../../core/widget/widget-data.directive';
import { FakeWidgetData } from '../../../test-helpers/fake-widget-data';
import { WidgetRuntimeDirective } from '../../core/widget/widget-runtime.directive';
import { UnitsService } from '../../core/data/units.service';
import { States } from '../../core/interfaces/signalk-interfaces';
import type { ITheme } from '../../core/theme/theme.service';

describe('WidgetBmsComponent', () => {
    let fixture: ComponentFixture<WidgetBmsComponent>;
    let component: WidgetBmsComponent;
    let liveSubject: Subject<IPathUpdateWithPath>;
    let streams: FakeWidgetData;

    const runtimeOptions = {
        color: 'contrast',
        ignoreZones: false,
        bmsLayout: 'rows' as 'rows' | 'rings',
        bms: {
            trackedDevices: [] as { id: string }[],
            banks: [] as unknown[],
            cardMode: {
                displayMode: 'full' as 'full' | 'compact',
                metrics: [] as string[]
            }
        }
    };

    const runtimeMock = {
        options: () => runtimeOptions
    };

    const unitsMock = {
        convertToUnit: (unit: string, value: unknown) => {
            if (unit === 'D HH:MM:SS' && typeof value === 'number') {
                return `${Math.floor(value / 3600)}:${Math.floor((value % 3600) / 60).toString().padStart(2, '0')}:${Math.floor(value % 60).toString().padStart(2, '0')}`;
            }
            // 1 Ah = 3600 C, as UnitsService converts it.
            if (unit === 'Ah' && typeof value === 'number') {
                return value / 3600;
            }
            return value;
        },
        getDefaults: () => ({ Temperature: 'celsius' }),
        getSymbol: (measure: string) => (measure === 'celsius' ? '°C' : measure)
    };

    const themeMock = {
        contrast: '#fff',
        green: '#00aa00',
        orange: '#ff8800',
        dim: '#ccc',
        dimmer: '#999',
        zoneNominal: '#00ff00',
        zoneWarn: '#ffaa00',
        zoneAlarm: '#ff0000',
        zoneAlert: '#ff00ff'
    } as unknown as ITheme;

    const makeUpdate = (path: string, value: number | string | null): IPathUpdateWithPath => ({
        path,
        update: {
            data: { value, timestamp: new Date('2026-01-01T00:00:00.000Z') },
            state: States.Normal,
            staleness: FRESH_STALENESS, meta: null
        }
    });

    beforeEach(async () => {
        liveSubject = new Subject<IPathUpdateWithPath>();
        runtimeOptions.color = 'contrast';
        runtimeOptions.ignoreZones = false;
        runtimeOptions.bmsLayout = 'rows';
        runtimeOptions.bms.trackedDevices = [];
        runtimeOptions.bms.banks = [];
        runtimeOptions.bms.cardMode.displayMode = 'full';
        runtimeOptions.bms.cardMode.metrics = [];

        await TestBed.configureTestingModule({
            imports: [WidgetBmsComponent],
            providers: [
                // Resolved when the component is created, so each test's createWith() sets its paths first.
                { provide: WidgetDataDirective, useFactory: () => streams },
                { provide: WidgetRuntimeDirective, useValue: runtimeMock },
                { provide: UnitsService, useValue: unitsMock }
            ]
        }).compileComponents();
    });

    const createWith = (initial: IPathUpdateWithPath[]) => {
        streams = new FakeWidgetData({ devices: { initial, live$: liveSubject.asObservable() } });
        fixture = TestBed.createComponent(WidgetBmsComponent);
        component = fixture.componentInstance;
        fixture.componentRef.setInput('id', 'w-bms-1');
        fixture.componentRef.setInput('type', 'widget-bms');
        fixture.componentRef.setInput('theme', themeMock);
        fixture.detectChanges();
        return fixture.nativeElement as HTMLElement;
    };

    it('paints the initial cached paths at once, then applies each live update', () => {
        createWith([
            makeUpdate('self.electrical.batteries.bat1.voltage', 12.4),
            makeUpdate('self.electrical.batteries.bat2.voltage', 12.6)
        ]);

        expect(DEFAULT_CONFIG.paths).toMatchObject({ devices: { path: 'self.electrical.batteries.*', isPathConfigurable: false } });
        expect(streams.observed).toContain('devices');
        const discovered = () => (component as unknown as { discoveredBatteryIds: () => string[] }).discoveredBatteryIds();
        expect(discovered()).toEqual(['bat1', 'bat2']);

        liveSubject.next(makeUpdate('self.electrical.batteries.bat3.voltage', 12.7));
        liveSubject.next(makeUpdate('self.electrical.batteries.bat1.voltage', 12.9));

        expect(discovered()).toEqual(['bat1', 'bat2', 'bat3']);
        expect(items().find(i => i.id === 'bat3')?.voltsText).toBe('12.7');
        expect(items().find(i => i.id === 'bat1')?.voltsText).toBe('12.9');
    });

    const items = () => (component as unknown as {
        modernItems: () => { id: string; name: string; isBank: boolean; socValue: string; stateText: string; voltsText: string; ampsText: string; details: string; timeText: string; litSegments: number }[];
    }).modernItems();

    it('shows the remaining capacity in Ah, from the coulombs Signal K sends', () => {
        createWith([
            makeUpdate('self.electrical.batteries.house.current', 18.4),
            makeUpdate('self.electrical.batteries.house.voltage', 13.2),
            makeUpdate('self.electrical.batteries.house.capacity.actual', 720000),
            makeUpdate('self.electrical.batteries.house.capacity.remaining', 360000),
            makeUpdate('self.electrical.batteries.start.capacity.actual', 180000),
            makeUpdate('self.electrical.batteries.start.capacity.remaining', 27000)
        ]);

        expect(items().find(i => i.id === 'house')?.details).toBe('243 W · 100 Ah');
        expect(items().find(i => i.id === 'start')?.details).toBe('7.5 Ah');
    });

    it('builds one row per battery with charge state, details and time', () => {
        const host = createWith([
            makeUpdate('self.electrical.batteries.house.name', 'House'),
            makeUpdate('self.electrical.batteries.house.capacity.stateOfCharge', 0.78),
            makeUpdate('self.electrical.batteries.house.voltage', 13.2),
            makeUpdate('self.electrical.batteries.house.current', 18.4),
            makeUpdate('self.electrical.batteries.house.capacity.timeRemaining', 5400),
            makeUpdate('self.electrical.batteries.start.capacity.stateOfCharge', 0.95),
            makeUpdate('self.electrical.batteries.start.current', -0.6),
            makeUpdate('self.electrical.batteries.spare.current', 0.1)
        ]);

        const byId = (id: string) => items().find(i => i.id === id)!;
        const [house, start, spare] = [byId('house'), byId('start'), byId('spare')];
        expect(house).toMatchObject({ name: 'House', socValue: '78', stateText: 'Charging', timeText: '1 h 30 m to full' });
        expect(house).toMatchObject({ voltsText: '13.2', ampsText: '+18.4', details: '243 W' });
        expect(house.litSegments).toBe(8);
        expect(start).toMatchObject({ name: 'Battery start', socValue: '95', stateText: 'Discharging' });
        expect(spare).toMatchObject({ socValue: '--', stateText: 'Idle' });

        expect(host.querySelectorAll('.erow')).toHaveLength(3);
        expect(host.querySelector('.ring')).toBeNull();
    });

    it('uses the widget colour for charge and status, and the zone colour for readings in a zone', () => {
        const warn = (path: string, value: number): IPathUpdateWithPath => ({ ...makeUpdate(path, value), update: { data: { value, timestamp: new Date() }, state: States.Warn, staleness: FRESH_STALENESS, meta: null } });
        createWith([
            makeUpdate('self.electrical.batteries.house.capacity.stateOfCharge', 0.78),
            makeUpdate('self.electrical.batteries.house.current', 18.4),
            warn('self.electrical.batteries.start.temperature', 330),
            warn('self.electrical.batteries.start.capacity.stateOfCharge', 0.2)
        ]);

        const all = (component as unknown as {
            modernItems: () => { id: string; socColor: string; stateColor: string; ampsColor: string; detailsColor: string }[];
        }).modernItems();
        const house = all.find(i => i.id === 'house');
        const start = all.find(i => i.id === 'start');
        expect(house).toMatchObject({ socColor: '#fff', stateColor: '#fff', ampsColor: '#fff' });
        expect(start).toMatchObject({ socColor: '#ffaa00', detailsColor: '#ffaa00' });
        // No zone pill or glow: the state is carried by the colours alone.
        expect((fixture.nativeElement as HTMLElement).querySelector('.pill, .zone-cue')).toBeNull();
    });

    it('shows the KIP widget title', () => {
        const host = createWith([makeUpdate('self.electrical.batteries.bat1.capacity.stateOfCharge', 0.5), makeUpdate('self.electrical.batteries.bat2.capacity.stateOfCharge', 0.9)]);
        expect(host.querySelector('widget-title')).not.toBeNull();
        expect((component as unknown as { displayLabel: () => string }).displayLabel()).toBe('Batteries');
    });

    it('lists banks before batteries that are not in a bank', () => {
        runtimeOptions.bms.banks = [{ id: 'bank-1', name: 'House Bank', batteryIds: ['bat1'], connectionMode: 'parallel' }];
        createWith([
            makeUpdate('self.electrical.batteries.bat1.capacity.stateOfCharge', 0.5),
            makeUpdate('self.electrical.batteries.bat2.capacity.stateOfCharge', 0.9)
        ]);

        expect(items().map(i => [i.name, i.isBank])).toEqual([['House Bank', true], ['Battery bat2', false]]);
    });

    it('shows no bank total while a member has no reading, and no power for a battery without current', () => {
        runtimeOptions.bms.banks = [{ id: 'bank-1', name: 'House Bank', batteryIds: ['bat1', 'bat2'], connectionMode: 'parallel' }];
        createWith([
            makeUpdate('self.electrical.batteries.bat1.voltage', 13),
            makeUpdate('self.electrical.batteries.bat1.current', 10),
            makeUpdate('self.electrical.batteries.bat2.voltage', 13),
            makeUpdate('self.electrical.batteries.bat2.current', 5)
        ]);
        const bank = () => items().find(i => i.isBank)!;
        expect(bank()).toMatchObject({ ampsText: '+15.0', details: '195 W' });

        liveSubject.next(makeUpdate('self.electrical.batteries.bat2.current', null));
        expect(bank()).toMatchObject({ ampsText: '', details: '' });
    });

    it('reports a path used for a selected or banked battery, unused for another battery or an unread key', () => {
        runtimeOptions.bms.trackedDevices = [{ id: 'bat2' }];
        runtimeOptions.bms.banks = [{ id: 'bank-1', name: 'House Bank', batteryIds: ['bat1'], connectionMode: 'parallel' }];
        createWith([
            makeUpdate('self.electrical.batteries.bat1.voltage', 12.4),
            makeUpdate('self.electrical.batteries.bat2.voltage', 12.6),
            makeUpdate('self.electrical.batteries.bat3.voltage', 12.7),
            makeUpdate('self.electrical.batteries.bat2.lifetimeDischarge', 1000)
        ]);

        expect(streams.used.get('self.electrical.batteries.bat1.voltage')).toBe(true);
        expect(streams.used.get('self.electrical.batteries.bat2.voltage')).toBe(true);
        expect(streams.used.get('self.electrical.batteries.bat3.voltage')).toBe(false);
        expect(streams.used.get('self.electrical.batteries.bat2.lifetimeDischarge')).toBe(false);
    });

    it('applies descriptive paths but reports them unused: their staleness does not count', () => {
        createWith([
            makeUpdate('self.electrical.batteries.house.name', 'House'),
            makeUpdate('self.electrical.batteries.house.capacity.nominal', 720000),
            makeUpdate('self.electrical.batteries.house.capacity.stateOfCharge', 0.78)
        ]);

        expect(items().find(i => i.id === 'house')?.name).toBe('House');
        expect(streams.used.get('self.electrical.batteries.house.name')).toBe(false);
        expect(streams.used.get('self.electrical.batteries.house.capacity.nominal')).toBe(false);
        expect(streams.used.get('self.electrical.batteries.house.capacity.stateOfCharge')).toBe(true);
    });

    it('renders rings when the rings layout is selected', () => {
        runtimeOptions.bmsLayout = 'rings';
        const host = createWith([makeUpdate('self.electrical.batteries.bat1.capacity.stateOfCharge', 0.5)]);

        expect(host.querySelectorAll('.ecard .ring')).toHaveLength(1);
        expect(host.querySelector('.ring-value')?.getAttribute('stroke-dasharray')).toBe(`${0.5 * 2 * Math.PI * 42} 1000`);
    });
});
