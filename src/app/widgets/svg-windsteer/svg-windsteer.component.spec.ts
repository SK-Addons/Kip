import { ComponentFixture, TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { SvgWindsteerComponent } from './svg-windsteer.component';

describe('SvgWindsteerComponent', () => {
    let fixture: ComponentFixture<SvgWindsteerComponent>;
    let component: SvgWindsteerComponent;

    const setRequiredInputs = (overrides: Record<string, unknown> = {}): void => {
        const defaults: Record<string, unknown> = {
            compassHeading: 15,
            compassModeEnabled: true,
            courseOverGroundEnabled: true,
            trueWindAngle: 20,
            twsEnabled: true,
            twaEnabled: true,
            trueWindSpeed: 12,
            trueWindSpeedUnit: 'knots',
            appWindAngle: 18,
            awsEnabled: true,
            appWindSpeed: 10,
            appWindSpeedUnit: 'knots',
            closeHauledLineEnabled: false,
            windSectorEnabled: false,
            driftEnabled: true,
            waypointEnabled: true,
            driftSet: 7,
            waypointAngle: 30,
            courseOverGroundAngle: 16
        };

        Object.entries({ ...defaults, ...overrides }).forEach(([key, value]) => {
            fixture.componentRef.setInput(key, value);
        });
    };

    beforeEach(async () => {
        await TestBed.configureTestingModule({
            imports: [SvgWindsteerComponent]
        }).compileComponents();

        fixture = TestBed.createComponent(SvgWindsteerComponent);
        component = fixture.componentInstance;
    });

    it('renders first values without rotation animation', () => {
        // Set up component with initial values
        setRequiredInputs();
        fixture.detectChanges();

        // Verify that the dial and COG are set to their correct initial values (not animating)
        const dialElement = component['rotatingDial']()?.nativeElement;
        const cogElement = component['cogIndicator']()?.nativeElement;

        // On first render, the transform should be set immediately (not animated)
        // Dial should be at -15 degrees (compass heading 15, drawn as 345), COG should be at 1 degree (16 - 15)
        expect(dialElement?.getAttribute('transform')).toMatch(/rotate\(345 /);
        expect(cogElement?.getAttribute('transform')).toMatch(/rotate\(1 /);
    });

    it('animates on subsequent updates after initialization', () => {
        const rafSpy = vi.spyOn(window, 'requestAnimationFrame').mockImplementation(() => 1);

        setRequiredInputs();
        fixture.detectChanges();
        rafSpy.mockClear();

        fixture.componentRef.setInput('appWindAngle', 42);
        fixture.detectChanges();

        expect(rafSpy).toHaveBeenCalled();
    });

    describe('when the boat turns and only the heading changes', () => {
        /** Last angle given to each element, at once: the tween runs in its own tests. */
        const angleOf = (element: Element): number =>
            Number(/rotate\(([\d.]+)/.exec(element.getAttribute('transform') ?? '')?.[1]);
        const drawAtOnce = () => Object.assign(component, { ANIMATION_DURATION: 0 });
        const turnTo = (compassHeading: number) => {
            fixture.componentRef.setInput('compassHeading', compassHeading);
            fixture.detectChanges();
        };

        beforeEach(() => {
            drawAtOnce();
            setRequiredInputs({
                compassHeading: 90, courseOverGroundAngle: 95, waypointAngle: 110, driftSet: 180,
                appWindAngle: 36, trueWindAngle: 45, closeHauledLineEnabled: true, laylineAngle: 40
            });
            fixture.detectChanges();
        });

        it('keeps the compass directions on the dial: course, waypoint and current', () => {
            turnTo(130);

            expect(angleOf(component['rotatingDial']().nativeElement)).toBe(230);
            expect(angleOf(component['cogIndicator']().nativeElement)).toBe(325);
            expect(angleOf(component['wptIndicator']().nativeElement)).toBe(340);
            expect(angleOf(component['setIndicator']().nativeElement)).toBe(50);
        });

        it('keeps the angles to the bow: winds and close-hauled lines', () => {
            const lines = () => [component['portLayline'](), component['stbdLayline']()].map(line => line.nativeElement.getAttribute('d'));
            const before = lines();

            turnTo(130);

            expect(angleOf(component['awaIndicator']().nativeElement)).toBe(36);
            expect(angleOf(component['twaIndicator']().nativeElement)).toBe(45);
            expect(lines()).toEqual(before);
            expect(component['rotatingDial']().nativeElement.contains(component['stbdLayline']().nativeElement)).toBe(false);
            expect(component['rotatingDial']().nativeElement.contains(component['stbdSector']().nativeElement)).toBe(false);
        });

        it('does not turn the dial nor the markers with compass mode off', () => {
            fixture.componentRef.setInput('compassModeEnabled', false);
            turnTo(130);

            expect(angleOf(component['rotatingDial']().nativeElement)).toBe(0);
            expect(angleOf(component['twaIndicator']().nativeElement)).toBe(45);
        });
    });

    it('hides the markers set to a compass direction without heading data, and keeps the wind', () => {
        const isShown = (marker: 'cogIndicator' | 'wptIndicator' | 'setIndicator' | 'awaIndicator' | 'twaIndicator') => {
            const element = component[marker]().nativeElement;
            return (element.getAttribute('display') ?? element.style.display) !== 'none';
        };
        setRequiredInputs({ headingEnabled: false });
        fixture.detectChanges();
        expect([isShown('cogIndicator'), isShown('wptIndicator'), isShown('setIndicator')]).toEqual([false, false, false]);
        expect([isShown('awaIndicator'), isShown('twaIndicator')]).toEqual([true, true]);

        fixture.componentRef.setInput('headingEnabled', true);
        fixture.detectChanges();
        expect([isShown('cogIndicator'), isShown('wptIndicator'), isShown('setIndicator')]).toEqual([true, true, true]);
    });

    describe('wind sectors', () => {
        const draw = (inputs: Record<string, unknown>) => {
            Object.entries(inputs).forEach(([key, value]) => fixture.componentRef.setInput(key, value));
            fixture.detectChanges();
        };
        const layer = () => fixture.nativeElement.querySelector('#LayerWindShift') as SVGGElement;
        const sector = () => component['stbdSector']().nativeElement.getAttribute('d');
        /** The sector drawn for a wind from `min` to `max` to starboard of the bow, with no close-hauled angle. */
        const history = (min: number, max: number) => ({ trueWindMinHistoric: min, trueWindMidHistoric: (min + max) / 2, trueWindMaxHistoric: max });

        beforeEach(() => {
            Object.assign(component, { ANIMATION_DURATION: 0 });
            setRequiredInputs({ windSectorEnabled: true, laylineAngle: 0, appWindAngle: 30, ...history(28, 40) });
            fixture.detectChanges();
        });

        it('are hidden when there is no wind history left, and shown again with a new one', () => {
            expect(layer().style.display).toBe('inline');

            draw({ trueWindMinHistoric: undefined, trueWindMidHistoric: undefined, trueWindMaxHistoric: undefined });
            expect(layer().style.display).toBe('none');

            draw(history(50, 60));
            expect(layer().style.display).toBe('inline');
        });

        it('follow the apparent wind at once with compass mode off, as they are drawn from it', () => {
            draw({ compassModeEnabled: false });
            draw({ appWindAngle: 35 });
            const followed = sector();

            // The same angles to the wind, -7 to +5, drawn from nothing.
            draw({ appWindAngle: 50, ...history(43, 55) });
            expect(followed).toBe(sector());
        });
    });

    it('treats waypoint angle 0 as valid data', () => {
        setRequiredInputs({ waypointAngle: 0, waypointEnabled: true });
        fixture.detectChanges();

        expect((component as unknown as {
            waypointActive: () => boolean;
        }).waypointActive()).toBe(true);
        // Drawn relative to the heading (15° in these inputs) in the fixed indicator layer: -15, drawn as 345.
        const wptElement = component['wptIndicator']().nativeElement;
        expect(wptElement.getAttribute('transform')).toMatch(/rotate\(345 /);
    });
});
