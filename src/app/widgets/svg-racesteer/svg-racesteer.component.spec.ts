import { ComponentFixture, TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { SvgRacesteerComponent } from './svg-racesteer.component';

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
        fixture = TestBed.createComponent(SvgRacesteerComponent);
        component = fixture.componentInstance;
        Object.entries({
            compassHeading: 47, tackTrue: 130, polarSpeedRatio: 0.8, boatSpeed: 6.3, boatSpeedUnit: 'kn',
            trueWindAngle: 90, trueWindSpeed: 10.6, trueWindSpeedUnit: 'kn', targetAngle: 86, optimalWindAngle: 40,
            targetVMG: 5.4, VMG: 4.8, driftEnabled: false, waypointEnabled: true, vmgToWaypoint: 4.8, vmgToWaypointUnit: 'kn',
            gradianColor: { start: 'blue', stop: 'green' },
        }).forEach(([key, value]) => fixture.componentRef.setInput(key, value));
    });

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
});
