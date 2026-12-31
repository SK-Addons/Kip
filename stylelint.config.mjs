/**
 * The styles of KIP's interface: its pages, dialogs, bars and menus, and the options of the widgets (docs/app-styling.md,
 * "Interface or widget"). The widgets have their own design, which this does not check.
 *
 * An exception says why, next to it: `// stylelint-disable-next-line kip/material-tokens -- the reason`.
 *
 * @type {import('stylelint').Config}
 */
export default {
  customSyntax: 'postcss-scss',
  plugins: ['./tools/stylelint/interface-styles.mjs'],
  rules: { 'kip/material-tokens': null, 'kip/press-state': null },
  overrides: [{
    files: [
      'src/app/kip-ui/**/*.scss',
      'src/app/widget-kit/options/**/*.scss',
      'src/app/widgets/*/*-option/**/*.scss',
      'src/styles/interface/**/*.scss'
    ],
    rules: { 'kip/material-tokens': true, 'kip/press-state': true }
  }],
  reportDescriptionlessDisables: true,
  reportNeedlessDisables: true
};
