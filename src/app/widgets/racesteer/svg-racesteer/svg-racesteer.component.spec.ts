import { ComponentFixture, TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NO_READING, type Reading } from '../../../widget-kit/runtime/widget-reading';
import { formatNumber } from '../../../widget-kit/text/number-format.util';
import { SvgRacesteerComponent } from './svg-racesteer.component';

const readingOf = (value: number | null, unit = ''): Reading<number> => ({ ...NO_READING, received: true, value, unit });
const stale = (value: number): Reading<number> =>
    ({ ...readingOf(value), staleness: { stale: true, since: new Date('2026-01-01T10:00:00Z'), lastValue: value } });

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
            heading: readingOf(47), tackTrue: readingOf(130), polarSpeedRatio: 0.8, boatSpeed: readingOf(6.3, 'kn'),
            trueWindAngle: 90, trueWindSpeed: readingOf(10.6, 'kn'), targetAngle: 86, optimalWindAngle: 40,
            targetVMG: 5.4, VMG: 4.8, driftEnabled: false, waypointEnabled: true, vmgToWaypoint: readingOf(4.8, 'kn'), waypointBearing: readingOf(110),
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
            ...DATA, tackTrue: readingOf(180), boatSpeed: readingOf(6.3), trueWindSpeed: readingOf(10.6), vmgToWaypoint: readingOf(4.8), polarSpeedRatio: 0.8, optimalWindAngle: 40, targetVMG: 5.4, VMG: 4.8,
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
        { name: 'without heading data', heading: readingOf(null), digits: /^--/, tack: /^--/, masked: false },
        { name: 'with a stale heading', heading: stale(90), digits: /^90/, tack: /^90/, masked: true }
    ])('$name, hides what is placed from it on the dial', ({ heading, digits, tack, masked }) => {
        set({ heading });

        expect(text('.heading-digits')).toMatch(digits);
        expect(text('.tack .c-value')).toMatch(tack);
        expect(isMasked('.heading-digits')).toBe(masked);
        expect(isMasked('.tack')).toBe(masked);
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

    it('keeps the last value of a stale corner, under its mask', () => {
        set({ boatSpeed: stale(6.3), trueWindSpeed: stale(10.6) });

        expect(text('.speed .c-value')).toBe(formatNumber(6.3, 1));
        expect(text('.tws .c-value')).toBe(formatNumber(10.6, 1));
        expect([isMasked('.speed'), isMasked('.tws'), isMasked('.tack')]).toEqual([true, true, false]);
    });

    it('masks the part of the waypoint corner that is stale, or the corner once both are', () => {
        set({ waypointBearing: stale(110) });
        expect(text('.wpt .c-sub')).toMatch(/^BRG 110/);
        expect(component['waypointActive']()).toBe(false);
        expect([isMasked('.wpt'), isMasked('.wpt .c-sub'), isMasked('.wpt .c-reading')]).toEqual([false, true, false]);

        set({ vmgToWaypoint: stale(4.8) });
        expect([isMasked('.wpt'), isMasked('.wpt .c-sub'), isMasked('.wpt .c-reading')]).toEqual([true, false, false]);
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
