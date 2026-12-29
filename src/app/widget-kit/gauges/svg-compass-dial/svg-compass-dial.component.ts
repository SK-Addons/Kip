import { Component, ElementRef, OnDestroy, afterRenderEffect, computed, input, untracked, viewChild } from '@angular/core';
import { DIAL_CX, DIAL_CY, R_BEZEL, R_FACE, R_TICK, polar, range, taper, ticks } from '../dial-geometry';
import { interpolateAngle, normalizeAngle } from '../../../core/utils/angle.util';
import { stopTween, tweenTo } from '../../../core/utils/widget-tween.util';
import { SvgValueLayout, fitSvgText } from '../../../core/utils/widget-text.util';
import { zoneColorVar } from '../../../core/theme/theme-colors.util';
import { type Reading, readingText } from '../../../core/widget/widget-reading';
import { StaleReadingDirective } from '../../stale/stale-reading.directive';

/** 'card' rotates the card under a fixed needle at the top, pointing down; 'needle' keeps the card fixed and swings the needle. */
export type CompassDialMode = 'card' | 'needle';

interface ICompassLabel { bearing: number; x: number; y: number; text: string; kind: 'north' | 'point' | 'numeral'; }

// Inside the major ticks with room to spare, so labels never touch them.
const R_LABEL = 90;
const R_NEEDLE_BASE = 58;
const NEEDLE_HALF_WIDTH = 7;
const NEEDLE_LENGTH = R_TICK - R_NEEDLE_BASE;
/** Room for the title between the card labels, and its font sizes (user units). */
const LABEL_MAX_WIDTH = 130;
const LABEL_MAX_SIZE = 18;
const LABEL_MIN_SIZE = 12;
/** Room for the value and its unit between the E and W labels, and the value's font sizes. */
const VALUE_MAX_WIDTH = 140;
const VALUE_SIZE = 52;
const VALUE_MIN_SIZE = 20;
const POINTS_8 = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
const CARDINALS: Record<number, string> = { 0: 'N', 90: 'E', 180: 'S', 270: 'W' };
const TWEEN = 'heading';

/**
 * Presentational SVG compass: bezel and face, a 360° card with ticks and
 * labels, and a needle: fixed at the top and pointing down over a rotating
 * card, or turning over a fixed card. Card labels stay upright as the card turns.
 *
 * It takes the angle, unit, zone colour of the value and stale mask from its `reading`.
 *
 * The card rotation, label rotations and needle are animated with
 * widget-tween (d3-transition) and are not bound in the template.
 *
 * @example
 * <svg-compass-dial label="Heading" [reading]="heading()" mode="card" />
 */
@Component({
  selector: 'svg-compass-dial',
  templateUrl: './svg-compass-dial.component.svg',
  styleUrl: './svg-compass-dial.component.scss',
  hostDirectives: [{ directive: StaleReadingDirective, inputs: ['kipStale: reading'] }],
})
export class SvgCompassDialComponent implements OnDestroy {
  public readonly label = input<string>('');
  /** The heading or angle to show, 0-360 degrees; with no number in it, the needle is hidden. */
  public readonly reading = input.required<Reading<unknown>>();
  public readonly mode = input<CompassDialMode>('card');
  /** Label every 30° with degrees instead of every 45° with compass points. */
  public readonly useNumbers = input<boolean>(false);
  public readonly showValue = input<boolean>(true);
  /** Colour of the needle, and of the value while its zone has none. */
  public readonly color = input<string>('var(--kip-contrast-color)');
  /** Card ring and compass point letters (dim shade of the widget colour, like KIP's canvas compass). */
  public readonly scaleColor = input<string>('var(--kip-contrast-dim-color)');
  public readonly animationMs = input<number>(0);

  protected readonly cx = DIAL_CX;
  protected readonly cy = DIAL_CY;
  protected readonly rBezel = R_BEZEL;
  protected readonly rFace = R_FACE;

  private readonly svg = viewChild.required<ElementRef<SVGSVGElement>>('svg');
  private readonly card = viewChild.required<ElementRef<SVGGElement>>('card');
  private readonly labelGroup = viewChild.required<ElementRef<SVGGElement>>('labelGroup');
  private readonly needleShape = viewChild.required<ElementRef<SVGPolygonElement>>('needle');
  private readonly labelEl = viewChild.required<ElementRef<SVGTextElement>>('labelEl');
  private readonly valueEl = viewChild<ElementRef<SVGTextElement>>('valueEl');
  private readonly unitEl = viewChild<ElementRef<SVGTextElement>>('unitEl');

  /** Angle currently drawn. */
  private shown: number | null = null;

  /** The angle to draw; null when there is none. */
  private readonly angle = computed(() => {
    const { value } = this.reading();
    return typeof value === 'number' ? value : null;
  });
  protected readonly shownText = computed(() => readingText(this.reading().value, 0));
  protected readonly valueColor = computed(() => zoneColorVar(this.reading().state) ?? this.color());

  private readonly labelStep = computed(() => this.useNumbers() ? 30 : 45);

  /** Like KIP's canvas compass: a tick every 10° between numerals, one tick between compass points. */
  protected readonly midTickPath = computed(() => {
    const step = this.useNumbers() ? 10 : 22.5;
    return ticks(R_TICK, 10, range(0, 360, step).filter(b => b % this.labelStep() !== 0));
  });
  protected readonly majorTickPath = computed(() => ticks(R_TICK, 15, range(this.labelStep(), 360, this.labelStep())));
  protected readonly northTickPath = ticks(R_TICK, 18, [0]);

  protected readonly labels = computed<ICompassLabel[]>(() => range(0, 360, this.labelStep()).map(bearing => {
    const cardinal = CARDINALS[bearing];
    const text = this.useNumbers() ? (cardinal ?? `${bearing}`) : POINTS_8[bearing / 45];
    // Letters take the scale colour; degree numerals stay neutral.
    const kind = bearing === 0 ? 'north' : cardinal || !this.useNumbers() ? 'point' : 'numeral';
    const [x, y] = polar(R_LABEL, bearing);
    return { bearing, x, y, text, kind };
  }));

  /** 8-point compass direction of the current value, e.g. 'SW'. */
  protected readonly direction = computed(() => {
    const value = this.angle();
    return value === null ? '' : POINTS_8[Math.round(normalizeAngle(value) / 45) % 8];
  });

  protected readonly ariaLabel = computed(() => `${this.label()} ${this.shownText()}${this.reading().unit} ${this.direction()}`.trim());

  constructor() {
    afterRenderEffect(() => fitSvgText(this.labelEl().nativeElement, this.label(), LABEL_MAX_WIDTH, LABEL_MAX_SIZE, LABEL_MIN_SIZE));
    this.placeValue();
    this.animate();
  }

  /** The value and its unit shrink if they don't fit between the card labels. */
  private placeValue(): void {
    const layout = new SvgValueLayout({ centerX: DIAL_CX, maxWidth: VALUE_MAX_WIDTH, minSize: VALUE_MIN_SIZE });
    afterRenderEffect(() => {
      const value = this.valueEl()?.nativeElement;
      const unit = this.unitEl()?.nativeElement;
      if (!value || !unit) return;
      layout.place(value, unit, this.shownText(), this.reading().unit, VALUE_SIZE);
    });
  }

  private animate(): void {
    afterRenderEffect(() => {
      const value = this.angle();
      const duration = this.animationMs();
      // Labels and mode change what is drawn: draw the fixed parts, then place the moving ones.
      this.labels();
      this.mode();
      untracked(() => {
        this.drawStatic();
        if (value == null) return this.clear();
        // Drawn again after no reading: show the needle (hidden by clear()) before it moves.
        if (this.shown === null) this.needleShape().nativeElement.removeAttribute('visibility');
        tweenTo(this.svg().nativeElement, TWEEN, this.shown, normalizeAngle(value), duration, interpolateAngle, v => this.render(v));
      });
    });
  }

  ngOnDestroy(): void {
    stopTween(this.svg().nativeElement, TWEEN);
  }

  /** Draws what doesn't move in the current mode: the card (needle mode) or the needle (card mode). */
  private drawStatic(): void {
    if (this.mode() === 'card') {
      // Fixed at the top, base on the bezel, pointing down at the heading.
      this.needleShape().nativeElement.setAttribute('points', taper(R_BEZEL - 2, NEEDLE_HALF_WIDTH, R_BEZEL - 2 - NEEDLE_LENGTH, 0));
    } else {
      this.rotateCard(0);
    }
  }

  /** No reading: the needle goes (the card stays put), and the next heading is drawn at once rather than turned to. */
  private clear(): void {
    stopTween(this.svg().nativeElement, TWEEN);
    this.shown = null;
    this.needleShape().nativeElement.setAttribute('visibility', 'hidden');
  }

  /** Draws what moves: the card turns under the fixed needle, or the needle turns over the fixed card. */
  private render(angle: number): void {
    this.shown = angle;
    if (this.mode() === 'card') {
      this.rotateCard(-angle);
    } else {
      // Reaches the outer end of the ticks.
      this.needleShape().nativeElement.setAttribute('points', taper(R_NEEDLE_BASE, NEEDLE_HALF_WIDTH, R_TICK, angle));
    }
  }

  private rotateCard(rotation: number): void {
    this.card().nativeElement.setAttribute('transform', `rotate(${rotation.toFixed(2)} ${DIAL_CX} ${DIAL_CY})`);
    // Labels turn with the card; turning each back around its own centre keeps it upright.
    const texts = this.labelGroup().nativeElement.children;
    this.labels().forEach((l, i) => {
      texts[i]?.setAttribute('transform', `rotate(${(-rotation).toFixed(2)} ${l.x.toFixed(2)} ${l.y.toFixed(2)})`);
    });
  }
}
