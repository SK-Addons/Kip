import { readdirSync, readFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { cwd } from 'node:process';
import { describe, expect, it } from 'vitest';

// Keeps the widget icons uniform. Their rules: docs/widget-styling.md, "Icon".

const DRAWING = 'currentColor';
const ACCENT = 'var(--kip-icon-accent-color)';
const SHAPES = ['path', 'rect', 'circle', 'ellipse', 'line', 'polyline', 'polygon'];
const ELEMENTS = ['svg', 'g', 'defs', 'mask', ...SHAPES];
/** Icons drawn before the two-tone rule. Redraw one and take it out; never add one. */
const ONE_TONE = [
  'anchor-alarm', 'autopilot', 'data-chart', 'freeboardsk', 'gauge-ng-compass', 'hoekens-anchor-alarm', 'iframe', 'label',
  'position', 'race-timer', 'racer-line', 'racer-timer', 'racesteer', 'simple-linear', 'windsteer'
];

const APP = join(cwd(), 'src/app');
const ICONS = readdirSync(APP, { recursive: true, encoding: 'utf-8' })
  .filter(file => file.endsWith('.icon.svg'))
  .map(file => ({ name: basename(file, '.icon.svg').replace(/^widget-/, ''), source: readFileSync(join(APP, file), 'utf-8') }));

/** What is not standard in an icon, one sentence for each problem. */
function problemsOf(source: string, oneTone = false): string[] {
  const svg = new DOMParser().parseFromString(source, 'image/svg+xml').documentElement;
  if (svg.tagName !== 'svg') return ['not a valid SVG'];

  const elements = [svg, ...svg.querySelectorAll('*')];
  const colours = (list: Element[]) => list.flatMap(element => [element.getAttribute('fill'), element.getAttribute('stroke')]).filter(colour => colour !== null);
  const refuse = (list: string[], allowed: string[], what: string) => list.filter(item => !allowed.includes(item)).map(item => `${what} not allowed: ${item}`);
  // In a mask, white and black are not colours: they say what shows and what is cut out.
  const used = colours(elements.filter(element => !element.closest('mask')));
  const masks = colours(elements.filter(element => element.closest('mask')));

  return [
    ...(svg.hasAttribute('viewBox') ? [] : ['no viewBox']),
    ...refuse(elements.map(element => element.tagName), ELEMENTS, 'element'),
    ...refuse(used, [DRAWING, ACCENT, 'none'], 'colour'),
    ...refuse(masks, ['white', 'black', 'none'], 'colour in a mask'),
    ...(svg.querySelector('[style], [class]') ? ['style or class: use attributes'] : []),
    ...(elements.some(element => element.tagName !== 'line' && SHAPES.includes(element.tagName) && !element.closest('[fill]')) ? ['a shape without fill, black in every theme'] : []),
    ...(used.includes(DRAWING) ? [] : [`first tone missing: ${DRAWING}`]),
    ...(used.includes(ACCENT) === oneTone ? [oneTone ? 'two tones now: take it out of ONE_TONE' : `second tone missing: ${ACCENT}`] : [])
  ];
}

describe('Widget icons', () => {
  it.each(ICONS)('$name has a standard icon', ({ name, source }) => {
    expect(problemsOf(source, ONE_TONE.includes(name))).toEqual([]);
  });

  it.each([
    ['a file that is not an SVG', 'hello', 'not a valid SVG'],
    ['a fixed colour', '<path fill="#575757" />', 'colour not allowed: #575757'],
    ['a theme colour in a mask', '<mask id="cut"><path fill="currentColor" /></mask>', 'colour in a mask not allowed: currentColor'],
    ['an image', '<image href="a.png" />', 'element not allowed: image'],
    ['a style', '<g style="fill:red" />', 'style or class: use attributes'],
    ['a shape without fill', '<path d="M0 0h1" />', 'a shape without fill, black in every theme'],
    ['a single tone', '<path fill="currentColor" />', `second tone missing: ${ACCENT}`]
  ])('refuses %s', (_case, content, problem) => {
    const source = content.startsWith('<') ? `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1 1">${content}</svg>` : content;

    expect(problemsOf(source)).toContain(problem);
  });
});
