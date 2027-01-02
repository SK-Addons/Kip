import { ComponentFixture, TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NO_READING, type Reading } from '../../../widget-kit/runtime/widget-reading';
import { formatNumber } from '../../../widget-kit/text/number-format.util';
import { type RacesteerCorner, SvgRacesteerComponent } from './svg-racesteer.component';

const readingOf = (value: number | null, unit = ''): Reading<number> => ({ ...NO_READING, received: true, value, unit });
const stale = (value: number): Reading<number> =>
    ({ ...readingOf(value), staleness: { stale: true, since: new Date('2026-01-01T10:00:00Z'), lastValue: value } });

const cornersWith = (speed: Reading<number>): RacesteerCorner[] => [
    { place: 'topRight', label: 'Speed', color: 'contrast', reading: speed, isPerformance: true },
    { place: 'bottomRight', label: 'WPT VMG', color: 'orange', reading: readingOf(4.8, 'kn'), detail: { label: 'BRG', reading: readingOf(110, '°T') } },
    { place: 'bottomLeft', label: 'DPT', color: 'blue', reading: readingOf(8, 'm') }
];

describe('SvgRacesteerComponent layout', () => {
    /** Top of the heading's digits in its line box, and their baseline, in ems (Roboto, line-height 1). */
    const DIGIT_TOP_EM = 0.13;
    const BASELINE_EM = 0.84;
    /** Standard tile padding, and the space between the heading and the dial. */
    const PADDING = 10;
    const HEADING_DIAL_GAP = 5;

    let fixture: ComponentFixture<SvgRacesteerComponent>;
    let component: SvgRacesteerComponent;

    beforeEach(async () => {
        await TestBed.configureTestingModule({ imports: [SvgRacesteerComponent] }).compileComponents();
        createComponent();
    });

    afterEach(() => vi.unstubAllGlobals());

    const createComponent = () => {
        fixture = TestBed.createComponent(SvgRacesteerComponent);
        component = fixture.componentInstance;
        Object.entries({
            heading: readingOf(47), polarSpeedRatio: 0.8, corners: cornersWith(readingOf(6.3, 'kn')), cornerSize: 'large',
            trueWindAngle: 90, targetAngle: 86, targetAngleError: 4,
            targetVMG: 5.4, VMG: 4.8, driftEnabled: false, waypointEnabled: true, waypointBearing: readingOf(110),
            gradianColor: { start: 'blue', stop: 'green' },
        }).forEach(([key, value]) => fixture.componentRef.setInput(key, value));
    };

    const layoutAt = (width: number, height: number) => {
        component['tileSize'].set({ width, height });
        return component['layout']();
    };

    it.each([[300, 200], [400, 300], [900, 600], [1600, 900]])('leaves the tile padding above the heading and below the dial in a %i x %i tile', (width, height) => {
        const l = layoutAt(width, height);

        expect(l.headingTop + DIGIT_TOP_EM * l.headingSize).toBeCloseTo(PADDING);
        expect(height - (l.dialCenterY + l.dialRadius)).toBeCloseTo(PADDING);
        expect(l.headingTop + BASELINE_EM * l.headingSize).toBeLessThan(l.dialCenterY - l.dialRadius);
    });

    it('leaves the tile padding beside the dial in a narrow tile, with the heading just above the dial', () => {
        const l = layoutAt(300, 600);

        expect(l.dialRadius).toBeCloseTo(300 / 2 - PADDING);
        expect(l.dialCenterY - l.dialRadius - (l.headingTop + BASELINE_EM * l.headingSize)).toBeCloseTo(HEADING_DIAL_GAP);
    });

    it('keeps the dial, the heading and the corners at their size whatever the values', () => {
        const before = layoutAt(600, 480);
        const room = component['cornerRoom']();
        expect(room).toBeGreaterThan(0);

        fixture.componentRef.setInput('corners', cornersWith(readingOf(100.1, 'kn')));
        expect(component['layout']()).toEqual(before);
        expect(component['cornerRoom']()).toBe(room);
    });

    it('is drawn at the size of its tile as soon as the browser gives it, without waiting for a change detection', () => {
        let measured!: (contentRect: { width: number; height: number }) => void;
        vi.stubGlobal('ResizeObserver', class {
            constructor(callback: ResizeObserverCallback) {
                measured = contentRect => callback([{ contentRect } as ResizeObserverEntry], this as unknown as ResizeObserver);
            }
            observe(): void { /* measured by the test */ }
            disconnect(): void { /* nothing to stop */ }
        });
        createComponent();
        fixture.detectChanges();

        const band = () => parseFloat((fixture.nativeElement.querySelector('svg') as SVGElement).style.getPropertyValue('--heading-band'));
        const before = band();
        measured({ width: 400, height: 300 });

        expect(band()).toBeGreaterThan(before);
        expect(band()).toBeCloseTo(component['layout']().band);
    });
});

describe('SvgRacesteerComponent markers', () => {
    let fixture: ComponentFixture<SvgRacesteerComponent>;
    let component: SvgRacesteerComponent;

    const set = (inputs: Record<string, unknown>) => {
        Object.entries(inputs).forEach(([key, value]) => fixture.componentRef.setInput(key, value));
        fixture.detectChanges();
    };
    const angleOf = (name: 'rotatingDial' | 'twaIndicator' | 'wptIndicator' | 'setIndicator' | 'tackIndicator') =>
        Number(/rotate\(([\d.]+)/.exec(component[name]().nativeElement.getAttribute('transform') ?? '')?.[1]);
    const isShown = (selector: string) => {
        const element = fixture.nativeElement.querySelector(selector) as SVGElement;
        return (element.getAttribute('display') ?? element.style.display) !== 'none';
    };
    const text = (selector: string) => fixture.nativeElement.querySelector(selector).textContent;
    const isMasked = (selector: string) => fixture.nativeElement.querySelector(selector).classList.contains('kip-stale-mask');
    const DATA = {
        heading: readingOf(90), trueWindAngle: 45, waypointBearing: readingOf(110), driftSet: 180, driftFlow: 0.5, targetAngle: 50
    };

    beforeEach(async () => {
        // The browser draws no frame: an animated element stays where it is.
        vi.spyOn(window, 'requestAnimationFrame').mockImplementation(() => 1);
        await TestBed.configureTestingModule({ imports: [SvgRacesteerComponent] }).compileComponents();
        fixture = TestBed.createComponent(SvgRacesteerComponent);
        component = fixture.componentInstance;
        set({
            ...DATA, corners: cornersWith(readingOf(6.3)), cornerSize: 'large', polarSpeedRatio: 0.8, targetAngleError: -5, targetVMG: 5.4, VMG: 4.8,
            driftEnabled: true, waypointEnabled: true, gradianColor: { start: 'blue', stop: 'green' }
        });
    });

    afterEach(() => vi.restoreAllMocks());

    it('places the compass directions from the heading, and the winds from the bow', () => {
        expect(angleOf('rotatingDial')).toBe(270);
        expect(angleOf('wptIndicator')).toBe(20);
        expect(angleOf('setIndicator')).toBe(90);
        expect(angleOf('twaIndicator')).toBe(45);
        expect(angleOf('tackIndicator')).toBe(50);
    });

    it('starts no animation for a change smaller than a degree', () => {
        const turn = vi.spyOn(component as unknown as { turn: () => void }, 'turn');

        set({ heading: readingOf(90.2), waypointBearing: readingOf(110.3) });
        expect(turn).not.toHaveBeenCalled();

        set({ heading: readingOf(92), waypointBearing: readingOf(113) });
        expect(turn).toHaveBeenCalled();
    });

    it('turns the waypoint and the current with the heading alone, not the wind', () => {
        Object.assign(component, { ANIMATION_DURATION: 0 });

        set({ heading: readingOf(130) });

        expect(angleOf('rotatingDial')).toBe(230);
        expect(angleOf('wptIndicator')).toBe(340);
        expect(angleOf('setIndicator')).toBe(50);
        expect(angleOf('twaIndicator')).toBe(45);
    });

    it.each([
        { name: 'without heading data', heading: readingOf(null), digits: /^--/, masked: false },
        { name: 'with a stale heading', heading: stale(90), digits: /^90/, masked: true }
    ])('$name, hides what is placed from it on the dial', ({ heading, digits, masked }) => {
        set({ heading });

        expect(text('.heading-digits')).toMatch(digits);
        expect(isMasked('.heading-digits')).toBe(masked);
        expect(fixture.nativeElement.querySelector('#barsAndText').classList).toContain('no-labels');
        expect(angleOf('rotatingDial')).toBe(0);
        expect(component['waypointActive']()).toBe(false);
        expect(isShown('#setArrow')).toBe(false);
        expect(isShown('#layerDrift')).toBe(true);
        expect(component['twaIndicator']().nativeElement.getAttribute('display')).toBe('inline');
    });

    it('without true wind data, hides its marker and the laylines', () => {
        expect(isShown('#LayerLayline')).toBe(true);

        set({ trueWindAngle: null });

        expect(component['twaIndicator']().nativeElement.getAttribute('display')).toBe('none');
        expect(isShown('#LayerLayline')).toBe(false);
    });

    it('without a target angle, hides the laylines and the wind sectors, which are placed from it', () => {
        set({ trueWindMinHistoric: 120, trueWindMidHistoric: 125, trueWindMaxHistoric: 130 });
        expect([isShown('#LayerLayline'), isShown('#LayerWindShift')]).toEqual([true, true]);

        set({ targetAngle: null });
        expect([isShown('#LayerLayline'), isShown('#LayerWindShift')]).toEqual([false, false]);

        set({ targetAngle: 60 });
        expect([isShown('#LayerLayline'), isShown('#LayerWindShift')]).toEqual([true, true]);
    });

    /** The angle to the bow of the line of a tack. */
    const lineOf = (tack: 'Port' | 'Stbd') => {
        const [x, y] = /L (\d+),(\d+)/.exec(fixture.nativeElement.querySelector(`#${tack}Layline`).getAttribute('d'))!.slice(1).map(Number);
        return Math.round(Math.atan2(x - 600, 620 - y) * 180 / Math.PI);
    };

    it.each([
        { name: 'starboard tack', wind: 42, target: 42, starboard: 0, port: 84 },
        { name: 'port tack', wind: -42, target: -42, starboard: -84, port: 0 },
        { name: 'starboard tack, too low', wind: 62, target: 42, starboard: 20, port: 104 },
        { name: 'starboard gybe', wind: 150, target: 150, starboard: 0, port: -60 },
        { name: 'port gybe', wind: -150, target: -150, starboard: 60, port: 0 }
    ])('draws the line of each tack where the bow has to go, on $name', ({ wind, target, starboard, port }) => {
        Object.assign(component, { ANIMATION_DURATION: 0 });
        set({ trueWindAngle: wind, targetAngle: target });

        expect(lineOf('Stbd')).toBeCloseTo(starboard, -0.5);
        expect(lineOf('Port')).toBeCloseTo(port, -0.5);
    });

    it('draws the sector of each tack around its line', () => {
        // True wind from 20 to 30 on the card, target 42: starboard tack from 338 to 348, port tack from 62 to 72.
        set({ targetAngle: 42, trueWindMinHistoric: 20, trueWindMidHistoric: 25, trueWindMaxHistoric: 30 });
        const wedge = (id: string) => [...(fixture.nativeElement.querySelector(id).getAttribute('d') as string).matchAll(/(-?[\d.]+),(-?[\d.]+)(?=[AL])/g)]
            .map(([, x, y]) => Math.round((Math.atan2(Number(x), -Number(y)) * 180 / Math.PI + 360) % 360));

        expect(wedge('#StbdSectorShift')).toContain(338);
        expect(wedge('#portSectorShift')).toContain(62);
    });

    it('shows the VMG of the boat and its gap to the target, downwind as upwind', () => {
        const vmg = () => ['.center-value', '.center-offset'].map(selector => parseFloat(text(selector).replace(',', '.').replace('−', '-')));
        set({ VMG: 4.8, targetVMG: 5.4 });
        expect(vmg()).toEqual([4.8, -0.6]);
        const upwind = component['vmgColor']();

        set({ VMG: -4.8 });
        expect(vmg()).toEqual([4.8, -0.6]);
        expect(component['vmgColor']()).toBe(upwind);
    });

    it('colours the wind marker by the distance to the target angle, and plainly without one', () => {
        set({ gradianColor: { start: '#000000', stop: '#ffffff' }, targetAngleError: 0 });
        expect(component['windColor']()).toBe('rgb(255, 255, 255)');
        set({ targetAngleError: -48 });
        expect(component['windColor']()).toBe('rgb(0, 0, 0)');
        set({ targetAngleError: null });
        expect(component['windColor']()).toBe('var(--kip-contrast-color)');
    });

    it('keeps the last value of a stale corner, under its mask, and gives the boat speed the colour of the speed line', () => {
        set({ corners: cornersWith(stale(6.3)), polarSpeedRatio: 1, gradianColor: { start: '#000000', stop: '#ffffff' } });
        const corner = fixture.nativeElement.querySelector('corner-readout.topRight') as HTMLElement;

        expect(corner.querySelector('.value')?.textContent).toContain(formatNumber(6.3, 1));
        expect(corner.classList).toContain('kip-stale-mask');
        expect((corner.querySelector('.line') as HTMLElement).style.color).toBe('rgb(255, 255, 255)');
    });

    it('keeps the values of the bottom corners on one line when only one has a small line', () => {
        expect(fixture.nativeElement.querySelector('.bottomLeft .detail')).not.toBeNull();
        expect(fixture.nativeElement.querySelector('.topRight .detail')).toBeNull();
    });

    it('draws the dial, the markers and the laylines at once when their data comes back', () => {
        const laylines = () => ['#PortLayline', '#StbdLayline'].map(id => fixture.nativeElement.querySelector(id).getAttribute('d'));
        const before = laylines();
        set({ heading: readingOf(null), trueWindAngle: null, waypointBearing: readingOf(null), driftSet: null });

        set({ ...DATA, heading: readingOf(10), trueWindAngle: 100 });

        expect(angleOf('rotatingDial')).toBe(350);
        expect(angleOf('wptIndicator')).toBe(100);
        expect(angleOf('setIndicator')).toBe(170);
        expect(angleOf('twaIndicator')).toBe(100);
        expect(laylines()).not.toEqual(before);
    });

    it('turns the current arrow about its own centre, the centre of the dial', () => {
        const group = component['setIndicator']().nativeElement;
        const arrow = group.querySelector('path')!;

        expect(group.getAttribute('transform')).toBe('rotate(90 600 620)');
        // The path is drawn about y = 600 (see its data), then moved to the centre at 620.
        expect(arrow.getAttribute('transform')).toBe('translate(0, 20)');
        expect(fixture.nativeElement.querySelector('#layerDrift').hasAttribute('transform')).toBe(false);
    });

    it.each([[359.4, '359'], [359.6, '0'], [0.4, '0'], [-10, '350']])('reads a heading of %s as %s', (compassHeading, shown) => {
        set({ heading: readingOf(compassHeading) });

        expect(component['headingValue']()).toBe(shown);
    });
});
