# Styling widgets

What to reuse when a widget needs colours, text, spacing or a drawing. This page names the building blocks; each one's own comments hold the details.

## HTML or SVG

| Use | When | Why |
| --- | ---- | --- |
| HTML | Readings, rows, cards, bars, buttons | Text and layout adapt to the tile's shape, and controls stay accessible |
| SVG | Dials, compasses, pointers, arcs: anything round or that turns | The drawing scales as one piece, stays sharp at any size, and takes theme colours from CSS |
| Canvas | Charts only, through Chart.js | Many points redrawn often. Steel gauges and Horizon also use it, through the steelseries library |

Mix them when it helps: Wind Steer is an SVG dial with HTML readouts in the corners.

## Which building block

| I need | I use |
| ------ | ----- |
| A title on top, the content under it | `<widget-layout>` |
| A title in another arrangement | `<widget-title>` |
| A text inside an SVG drawing, such as a dial's title | `fitSvgText()` in `core/utils/widget-text.util.ts` |
| One large reading that fills the tile | `<widget-fit-text>`, with its `unit` input for the symbol |
| A reading as text: value, unit, zone colour, stale mask | `<widget-value>`, with a `reading()` |
| A linear gauge | `<bar-gauge>`, with a `reading()` |
| A thin bar that a reading fills, with its zones | `<level-bar>`, in a row (AC Power, Tanks, Engine) |
| An arc that a reading fills, with text in its centre | `<arc-gauge>`, in a card (AC Power, Alternator) |
| A round gauge | `<svg-dial-gauge>`, with a `reading()` |
| A compass | `<svg-compass-dial>`, with a `reading()` |
| A small history chart under a reading | `<minichart>` |
| A fill that fades under a chart's line | `gradientFill()` in `charts/gradient-fill.ts` |
| A dot on the current value of a streaming chart | `currentPoint()` in `charts/current-point.ts` gives its place |
| A switch, push button or light | `<boolean-control>` |
| Another dial | `gauges/_dial-surface.scss` and `gauges/dial-geometry.ts` |
| A card or marker that turns about the centre of a dial | `TurningElement` in `gauges/turning-element.ts` (Windsteer) |
| A scale on an arc: band, ticks, numerals and needle | `gauges/arc-scale.ts` and `gauges/_arc-scale.scss` |
| Readouts in the corners of a dial | `gauges/_corner-readout.scss` and `gauges/corner-readout.ts` |
| A line of small readings with a dot between them (`12.3 A · 160 W`) | `<widget-details>` |
| Rows or cards of devices | `devices/_electrical-modern.scss`, with the readings of `deviceReadings()` |
| A panel of controls, its buttons | `controls/_control-panel.scss`, `controls/_panel-button.scss` |
| A racing tile | `racing/_racing-tile.scss` |
| The unit after a value | `.kip-unit`, or `.kip-degree` for `°`: see Units |
| A moving needle, bar or value | `core/utils/widget-tween.util.ts` |
| A stale reading among fresh ones (under a mask) | `[kipStale]` and `kipStaleGroup` in `stale/`: see Stale data |

These are in `src/app/widget-kit/`, except the paths that start with `core/`. What belongs in the kit: `docs/architecture.md`, "Folders".

## Title and content

```html
<widget-layout [titleText]="title()" [color]="colorRole()">
  <span widgetHeaderEnd>OCS</span>
  <widget-fit-text [candidates]="[[valueText()]]" />
</widget-layout>
```

- `widget-layout` adds the padding, shows the title and gives its content the space left. The content is any HTML: the first element fills the space that the others leave. `widgetHeaderEnd` puts an element at the right of the title.
- The size of the title is the user's choice in Options › Display: fixed (small, medium, large), or 10% of the tile. `ThemeService` puts a class on the body, `widget-title/_title-tokens.scss` turns it into `--kip-title-size`, and `widget-title` reads it. A widget never sets, reads or assumes this size.
- The fixed sizes follow the shorter side of the window, so they suit a phone and a large screen without detecting the device. A title never shrinks to fit: a long one ends with an ellipsis.
- In the content, `100cqw` and `100cqh` are the space under the title, not the tile.
- `color` is the name of the widget's colour. The title gets its dim shade, the content inherits the full one; a widget with zones gives its value its own colour.

## Colours

- The user picks one widget colour. It has three tones: `color` for the value, `dim` for titles and secondary text (a container's title uses `color`: it stands on its own surface), `dimmer` for backgrounds and fills.
- In SCSS, the same tones are `--kip-<name>-color`, `--kip-<name>-dim-color` and `--kip-<name>-dimmer-color`. `contrast` is the neutral one: white on dark themes, black on light. `paletteColorVar(color, shade)` gives the variable for a colour name; `getColors(color, theme)` gives the values, for a canvas or a D3 drawing.
- Zone states: `<widget-value>` and the gauges take the colour from their `reading()`. In a drawing of the widget's own, `zoneColorVar(reading().state)`. Zones colour the value; titles and unit symbols keep the widget colour.
- Tile background: `--kip-widget-card-background-color`. Group background: `--kip-group-background-color`. Unfilled part of a bar or ring: `--kip-widget-track-color`.

## Icon

A widget's icon, for the Add Widget dialog, is `widget-<name>.icon.svg` in its folder: a plain SVG with a `viewBox`, in two tones that follow the theme.

- `currentColor` for the drawing: the colour of the text around it. `var(--kip-icon-accent-color)` for the accent. `none` for what is not painted. No other colour; `fill-opacity` and `stroke-opacity` give the lighter shades.
- A gap or a hole shows what is behind the icon, never a background colour: it is part of the shape (`fill-rule="evenodd"`, or the outline drawn around it), at full strength, not half erased. Model: `charger`. No `mask`: the copies of an icon in the page all take the mask of the first, which hides them when that one is hidden.
- Shapes and groups only: no text, image, gradient, `style`, `class` or `id`.

`widgets/widget-icons.spec.ts` checks every icon.

## Units

The unit after a main reading has one style, in `src/styles.scss`: `.kip-degree` for `°` (raised), `.kip-unit` for all others (on the baseline).

- Put the symbol inside the value's element: its size follows the value's.
- It takes the dim shade of the widget's colour. Zones colour the value, never the symbol. A widget, or a part of one, with its own colour sets `--kip-unit-color`.
- A symbol in its own SVG `<text>`: `SvgValueLayout`. The width of a symbol, in a calculation: `unitWidthEm()`.
- Numbers are written as the language of the browser does (`1,234.5`, `1 234,5`): `<widget-value>` and the gauges do it, and `formatNumber()` (`core/utils/number-format.util.ts`) elsewhere. A power of an electrical widget goes to kW from 1000 W up (`power` on `<widget-value>`), but stays in watts beside the maximum it is compared to.
- Units inside small detail lines ("12.3 A · 160 W") stay plain text: `<widget-details>` does it, and `plainUnit` on `<widget-value>`.

## Spacing and text size

- Padding inside the tile: `--kip-widget-card-padding`. Space between rows or keys: `--kip-widget-card-gap`.
- A tile can have any size or shape. Size HTML text from the tile with container units (`cqw`, `cqh`), not fixed pixels or the window's size. Size an SVG drawing with its `viewBox`.
- To fit a text in code, use `core/utils/widget-text.util.ts` rather than a new measuring function.

## Light, dark and night

`ThemeService` switches the theme and the night mode for the whole app. A widget has no night code of its own:

- Dimmed night mode is a filter over the whole app: nothing to do.
- Red night mode and the light theme change the colour variables: a widget that uses them, or the `theme` input, follows.
- A canvas keeps the colours it was drawn with: redraw it when the `theme` input changes.

## Edit mode

A widget has no edit mode style of its own. Each layer has one job:

| Layer | Where | Gives |
| ----- | ----- | ----- |
| Material tokens | `src/themes/`, applied in `src/styles.scss` | The colours of each theme |
| Edit mode look | `src/styles-common/_grid-edit.scss` | The veil, outlines and controls of widgets and groups, and what shows that one is held or where it will land. Its `--kip-edit-*` tokens take their colours from the theme, and it overrides gridstack's own styles |
| Components | Their own style file | What is the same in both modes: a widget's card, a group's surface, layout and title |

To change how edit mode looks, change `_grid-edit.scss` only. It draws over the widgets, with gridstack's own resize handles and classes: there is no layer to keep aligned with them.

The code only adds what the styles cannot know:

- `GroupWidgetComponent` has the element that only moves a group. Its title row and its empty areas also open the menu and the options.
- `DashboardComponent` marks a group without room for the widget over it, and the small widget that the user pressed. The styles decide which widgets are too small for their resize controls; `handles-out.util.ts`, beside it, shows these around the pressed one and keeps them on the dashboard.

## Stale data

What a stale reading looks like is decided once, in `src/styles-common/_stale-data.scss`; a widget only says which element shows which reading (`[kipStale]`, `kipStaleGroup`: `.claude/rules/widgets.md`, Stale data).

- One mask (`styles-common/_stale-mask.scss`) lies over what is stale: the colour of the surface, nearly opaque, over a grey filter, with a bar in `--kip-stale-mark-color` (the error colour) on its start side. What is under it, drawings included, fades to a ghost of itself but keeps its own colours and its place: a widget has nothing to colour, move or make room for. Hard to read is the intent: the value is not to be relied on. The night theme fades a little less and has no grey filter, since its dark reds would turn black.
- The mask spills around a reading: `--kip-stale-mask-spill` on its start side, a little less elsewhere. A container that clips its content leaves that room (`clip-path`, as `.elec` does), and a group with padding of its own can start its mask at its edge (`::after`, as the engine columns do).
- When all the widget's data is stale, the host lays the same mask over the card, with "No data · 14 min ago" in the card's bottom padding.
- A widget the user acts through (`hasControls` in its definition) gets a light mask on its card (`--kip-stale-mask-light-opacity`): its controls still work, so they stay readable.
- What is not a reading and still holds, such as an active alarm lamp, is never masked: `[kipStaleGroupLive]` on its group. The group and the card then leave the masks to the readings.
- The mask needs an HTML element: `[kipStale]` goes on an HTML or component element, not on one inside an `<svg>`.
- A live part that must stay visible over a stale one (the lamps on a dial) comes after it in the template.
- On a surface other than a widget card, set `--kip-stale-surface-color` to that surface.
- A line that says data is stale takes the `kip-stale-message` class (the message colour, above the mask) and says how old it is with `formatStaleAge()` (`stale/stale-age.ts`), as the card does.

## Drawing in SVG

- Write the drawing in the component's template (an `.svg` file for a full dial), with a fixed `viewBox`. Angular creates the elements; signals bind what changes rarely (labels, colours, ticks, visibility).
- D3 does the maths and the motion, not the structure. Use it through the shared helpers: `dial-geometry.ts` for arcs, ticks and pointers, `widget-tween.util.ts` for animation. If a shape is missing there, add it there.
- Import the D3 module you need (`d3-shape`, `d3-interpolate`), never the whole `d3` package.
- An animated attribute is written by the tween only: do not also bind it in the template, and do not animate it with CSS or `requestAnimationFrame`.
- Shrink a long label with `fitSvgText`.
- Colour with CSS classes and theme variables, not colours pasted from a drawing tool.

AIS Radar creates its elements with D3 selections, because its targets come and go; do not take it as a model for a gauge.

## Widgets to take as a model

| Kind | Model |
| ---- | ----- |
| Single reading | A widget from `npm run generate:widget` |
| Linear gauge | `widget-simple-linear` |
| Round gauge | `widget-gauge-ng-radial` |
| SVG drawing of its own | `widget-heel-gauge` |
| Dial with corner readouts | `svg-windsteer` |
| Devices | `widget-bms` |
| Chart | `widget-data-chart` |
