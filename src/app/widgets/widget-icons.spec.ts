import { readdirSync, readFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { cwd } from 'node:process';
import { describe, expect, it } from 'vitest';
import { iconProblems, parseSvg } from '../../test-helpers/icon-rules';

// Keeps the widget icons uniform. Their rules: docs/widget-styling.md, "Icon".

const ACCENT = 'var(--kip-icon-accent-color)';

const APP = join(cwd(), 'src/app');
const ICONS = readdirSync(APP, { recursive: true, encoding: 'utf-8' })
  .filter(file => file.endsWith('.icon.svg'))
  .map(file => ({ name: basename(file, '.icon.svg').replace(/^widget-/, ''), source: readFileSync(join(APP, file), 'utf-8') }));

const problemsOf = (source: string) => iconProblems(parseSvg(source), { accent: ACCENT, twoTones: true });

describe('Widget icons', () => {
  it.each(ICONS)('$name has a standard icon', ({ source }) => {
    expect(problemsOf(source)).toEqual([]);
  });

  it.each([
    ['a file that is not an SVG', 'hello', 'not a valid SVG'],
    ['a fixed colour', '<path fill="#575757" />', 'colour not allowed: #575757'],
    ['a mask', '<mask><path fill="white" /></mask>', 'element not allowed: mask'],
    ['an id inside', '<path id="hull" fill="currentColor" />', 'an id inside the icon'],
    ['an image', '<image href="a.png" />', 'element not allowed: image'],
    ['a style', '<g style="fill:red" />', 'style or class: use attributes'],
    ['a shape without fill', '<path d="M0 0h1" />', 'a shape without fill, black in every theme'],
    ['a single tone', '<path fill="currentColor" />', `second tone missing: ${ACCENT}`]
  ])('refuses %s', (_case, content, problem) => {
    const source = content.startsWith('<') ? `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1 1">${content}</svg>` : content;

    expect(problemsOf(source)).toContain(problem);
  });
});
