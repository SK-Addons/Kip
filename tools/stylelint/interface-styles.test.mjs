import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import stylelint from 'stylelint';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const PAGE = 'src/app/kip-ui/pages/options/probe.component.scss';

/** The rules that refuse a style, with KIP's own configuration, in a file of that name. */
async function check(code, file = PAGE) {
  const { results: [result] } = await stylelint.lint({ code, codeFilename: path.join(ROOT, file), cwd: ROOT });
  assert.ok(!result?.parseErrors?.length, JSON.stringify(result?.parseErrors));
  return (result?.warnings ?? []).map(({ rule }) => rule);
}

const TOKENS = 'kip/material-tokens';
const PRESS = 'kip/press-state';

const REFUSED = {
  'a hex colour': ['.a { color: #fff; }', TOKENS],
  'a colour in a shadow': ['.a { box-shadow: 0 2px 8px rgba(0, 0, 0, 0.1); }', TOKENS],
  'a named colour': ['.a { background: black; }', TOKENS],
  'a rarer colour': ['.a { color: crimson; } ', TOKENS],
  'a colour beside a token': ['.a { background: var(--mat-sys-surface, #111); }', TOKENS],
  'a colour in a variable': ['$grey: #888;', TOKENS],
  'a text size': ['.a { font-size: 14px; }', TOKENS],
  'a relative text size': ['.a { font-size: 1.1em; }', TOKENS],
  'a weight': ['.a { font-weight: 600; }', TOKENS],
  'bold': ['.a { font-weight: bold; }', TOKENS],
  'a size in a word': ['.a { font-size: small; }', TOKENS],
  'a size in the place of a missing variable': ['.a { font-size: var(--size, 14px); }', TOKENS],
  'a size named first': ['$size: 14px;\n.a { font-size: $size; }', TOKENS],
  'a size in a property of its own': ['.a { --size: 14px; font-size: var(--size); }', TOKENS],
  'a negative letter spacing': ['.a { letter-spacing: -.5px; }', TOKENS],
  'a letter spacing': ['.a { letter-spacing: 0.5px; }', TOKENS],
  'a corner': ['.a { border-radius: 4px; }', TOKENS],
  'a corner beside a token': ['.a { border-radius: var(--mat-sys-corner-small) 4px; }', TOKENS],
  'one corner of four': ['.a { border-top-left-radius: 4px; }', TOKENS],
  'a font without its letter spacing': ['.a { font: var(--mat-sys-body-medium); }', TOKENS],
  'a font written by hand': ['.a { font: 500 14px Roboto; }', TOKENS],
  'a colour given to a component': ['.a { @include mat.button-overrides((filled-container-color: #123456)); }', TOKENS],
  'a corner given to a component, after others': ['.a { @include mat.button-overrides((\n  // The height\n  tonal-container-height: 28px,\n  tonal-container-shape: 14px,\n)); }', TOKENS],
  'a text size given to a component': ['.a { @include mat.button-overrides((filled-label-text-size: 13px)); }', TOKENS],
  'the texts of a dialog': ['.a { @include mat.dialog-overrides((subhead-size: 20px)); }', TOKENS],
  'a weight of a table': ['.a { @include mat.table-overrides((header-headline-weight: 600)); }', TOKENS],
  'a corner of the theme': ['.a { @include mat.theme-overrides((corner-small: 4px)); }', TOKENS],
  ':active alone': ['.a:active { opacity: 1; }', PRESS],
  ':active for a mouse only by its hover': ['@media (hover: hover) { .a { &:active::after { opacity: 1; } } }', PRESS]
};

const ALLOWED = {
  'tokens': '.a { color: var(--mat-sys-primary); border-radius: var(--mat-sys-corner-small); font-weight: var(--mat-sys-label-large-weight); }',
  'a mix of tokens': '.a { background: color-mix(in srgb, var(--mat-sys-scrim) 45%, transparent); }',
  'the shared pieces': '.a { @include text.type(body-medium); @include text.text-icon(20px); @include states.item; }',
  'no corner, a circle, and an inherited value': '.a { border-radius: 0; } .b { border-radius: 50%; } .c { border-radius: inherit; font: inherit; }',
  'a size worked out from another': '.a { font-size: calc(var(--handle) * 0.7); border-radius: calc(var(--mat-sys-corner-small) - 1px); }',
  'a word or an address that looks like a colour': '.a { content: "Red alert"; fill: url(#fade); }',
  'a colour made from a token': '.a { color: rgb(from var(--mat-sys-primary) r g b / 50%); }',
  'a mask': '.a { mask-image: linear-gradient(transparent, black 10px); -webkit-mask: linear-gradient(#000 0 0); }',
  'a colour in the name of a variable or a class': '.red { color: var(--kip-blue-color); }',
  'the sizes that have no token': '.a { width: 40px; padding: 8px 16px; border: 1px solid var(--mat-sys-outline); }',
  'sizes given to a component that are not a text nor a corner': '.a { @include mat.table-overrides((row-item-container-height: 48px, header-container-height: 40px)); }',
  ':active while the mouse is down': '@include states.while-down { .a:active { opacity: 1; } }',
  'an exception that says why': '.a {\n  // stylelint-disable-next-line kip/material-tokens -- the size of an icon\n  font-size: 16px;\n}'
};

for (const [name, [code, rule]] of Object.entries(REFUSED)) {
  test(`refuses ${name}`, async () => assert.deepEqual(await check(code), [rule]));
}

for (const [name, code] of Object.entries(ALLOWED)) {
  test(`allows ${name}`, async () => assert.deepEqual(await check(code), []));
}

test('refuses an exception without its reason, and one that excepts nothing', async () => {
  assert.deepEqual(await check('.a {\n  // stylelint-disable-next-line kip/material-tokens\n  font-size: 16px;\n}'), ['--report-descriptionless-disables']);
  assert.deepEqual(await check('.a {\n  // stylelint-disable-next-line kip/material-tokens -- why\n  width: 16px;\n}'), ['--report-needless-disables']);
});

test('covers the interface and the options of the widgets, not the widgets nor the themes', async () => {
  const code = '.a { color: #fff; font-size: 14px; }';
  const covered = {
    'src/app/kip-ui/menus/_side-bar.scss': true,
    'src/app/widget-kit/options/path-option/probe.scss': true,
    'src/app/widgets/autopilot/autopilot-option/probe.scss': true,
    'src/styles/interface/_probe.scss': true,
    'src/app/widgets/autopilot/probe.scss': false,
    'src/app/widget-kit/gauges/probe.scss': false,
    'src/app/widget-kit/host/widget-host2/probe.scss': false,
    'src/styles/theme/_m3dark.scss': false,
    'src/styles/data-state/_zones.scss': false
  };
  for (const [file, isCovered] of Object.entries(covered)) {
    assert.equal((await check(code, file)).length > 0, isCovered, file);
  }
});
