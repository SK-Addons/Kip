# Styling widgets

What to reuse when a widget needs colours, text, spacing or a drawing. This page names the building blocks; each one's own comments hold the details.

Widgets have their own design, made to be read at a distance: text sized from the tile, zone colours, the dashboard's own surfaces in each theme. The Material 3 patterns and text sizes of KIP's interface are not for them. The options of a widget are interface. Which rules a file follows, and where a style goes: [app-styling.md](app-styling.md#interface-or-widget).

## HTML or SVG

| Use | When | Why |
| --- | ---- | --- |
| HTML | Readings, rows, cards, bars, buttons | Text and layout adapt to the tile's shape, and controls stay accessible |
| SVG | Dials, compasses, pointers, arcs: anything round or that turns | The drawing scales as one piece, stays sharp at any size, and takes theme colours from CSS |
| Canvas | Charts only, through Chart.js | Many points redrawn often. One exception: Classic Steel, drawn by the steelseries library |

Mix them when it helps: Windsteer is an SVG dial with HTML readouts in the corners.

## Which building block

Paths are from `src/app/widget-kit/`, here and in the rest of the page, unless they start with `src/`.

| I need | I use |
| ------ | ----- |
| A title on top, the content under it | `<widget-layout>` |
| A title in another arrangement | `<widget-title>` |
| A text inside an SVG drawing, such as a dial's title | `fitSvgText()` in `text/text.util.ts` |
| One large reading that fills the tile | `<widget-fit-text>`. It takes texts, not a `reading()`: give it `unit`, `[kipStale]` and, with zones, `[color]` |
| A reading as text: value, unit, zone colour, stale mask | `<widget-value>`, with a `reading()` |
| A linear gauge | `<bar-gauge>`, with a `reading()` |
| A thin bar that a reading fills, with its zones | `<level-bar>`, in a row, with a `reading()` and the inputs that `barFill()` gives (`devices/electrical-format.ts`) |
| An arc that a reading fills, with text in its centre | `<arc-gauge>`, in a card, with a `reading()` and the inputs that `barFill()` gives |
| A round gauge | `<svg-dial-gauge>`, with a `reading()` |
| A compass | `<svg-compass-dial>`, with a `reading()` |
| The range and ticks of a gauge's scale | `adjustLinearScaleAndMajorTicks()` in `gauges/data-scales.util.ts` |
| The zones on a scale of the widget's own | `zoneHighlights()` in `gauges/zones-highlight.util.ts`; on a canvas, `zonesOnScale()` with `zoneThemeColor()` |
| A small history chart under a reading | `<minichart>` |
| A fill that fades under a chart's line | `gradientFill()` in `charts/gradient-fill.ts` |
| A dot on the current value of a streaming chart | `drawCurrentPoint()` in `charts/current-point.ts`: a contrast dot in a halo of the line's colour |
| A theme colour with an opacity, in a canvas | `withAlpha()` in `charts/gradient-fill.ts` |
| Another widget inside this one | `<widget-embedded>` (Autopilot) |
| A switch, push button or light | `<boolean-control>` |
| The dial of a steering widget | `gauges/_steering-dial.scss`: its rim, card, sides, wind and current, in the same colours on every one (Windsteer, Racesteer, Autopilot) |
| Another dial | `gauges/_dial-surface.scss` and `gauges/dial-geometry.ts`; the ring and face alone, `gauges/_dial-rim.scss` |
| A card or marker that turns about the centre of a dial | `TurningElement` in `gauges/turning-element.ts` (Windsteer) |
| A scale on an arc: band, ticks, numerals and needle | `gauges/arc-scale.ts` and `gauges/_arc-scale.scss` |
| A reading in a corner of the tile, around a dial | `<corner-readout>`, with a `reading()` and the room that the dial leaves, from `largestFit()` and `cornerReferenceEm()` in `gauges/corner-readout.ts` (Windsteer). Racesteer has its own layout of them, on `gauges/_corner-readout.scss` |
| A line of small readings with a dot between them (`12.3 A · 160 W`) | `<widget-details>` |
| Rows or cards of devices | `devices/_electrical-modern.scss`, with the readings of `deviceReadings()`. On `.elec`, set `--items` (how many rows or cards) and `--value-color` (the widget's colour) |
| A panel of controls, its buttons | `controls/_control-panel.scss`, `controls/_panel-button.scss`; `controlColors()` in `controls/control-colors.ts` for the colours of a control, on and off |
| A racing tile | `racing/_racing-tile.scss` |
| The unit after a value | `.kip-unit`, or `.kip-degree` for `°`: see Units |
| A moving needle, bar or value | `tweenValue()` or `tweenTo()` in `gauges/tween.util.ts`, for the time that `gaugeTweenMs()` gives |
| A stale reading among fresh ones (under a mask) | `[kipStale]` and `kipStaleGroup` in `stale/`: see Stale data |

## Title and content

```html
<widget-layout [titleText]="title()" [color]="colorRole()">
  <span widgetHeaderEnd>OCS</span>
  <widget-fit-text [kipStale]="reading()" [candidates]="[[valueText()]]" [unit]="reading().unit" [color]="valueColor()" />
</widget-layout>
```

- `widget-layout` adds the padding, shows the title and gives its content the space left. The content is any HTML: the first element fills the space that the others leave. `widgetHeaderEnd` puts an element at the right of the title.
- The user chooses the size of the titles in Options › Display: a widget never sets, reads or assumes it. A long title ends with an ellipsis.
- In the content, `100cqw` and `100cqh` are the space under the title, not the tile.
- `color` is the name of the widget's colour. The title gets its dim shade, the content inherits the full one; a widget with zones gives its value its own colour.

## Hover, press and focus

A widget follows the rules of the app: [app-styling.md](app-styling.md#hover-press-and-focus), except its controls, which act and show it from the touch. Nothing in it can have the focus while the dashboard is edited: its whole card has it.

## Colours

- The user picks one widget colour. It has three tones: the full colour for the value, `dim` for titles and secondary text, `dimmer` for backgrounds and fills.
- In SCSS, the same tones are `--kip-<name>-color`, `--kip-<name>-dim-color` and `--kip-<name>-dimmer-color`. `contrast` is the neutral one: white in the dark theme, black in the light one, red in the red night mode. In code, `paletteColorVar(color, shade)` gives the variable for a colour name, with `'full'` (the default), `'dim'` or `'dimmer'`; `getColors(color, theme)` gives the values, as `{ color, dim, dimmer }`, for a canvas.
- A row or card in the colour of its zone, with a bar, a tint or a blink: the `kip-state-…` classes (`src/styles/data-state/_zones.scss`), nothing to import.
- Zone states: `<widget-value>` and the gauges take the colour from their `reading()`. In a drawing of the widget's own, `zoneColorVar(reading().state)`. Zones colour the value; titles and unit symbols keep the widget colour. Normal and nominal have no colour: the value keeps the one of the widget.
- Port and starboard: `--kip-port-color` and `--kip-starboard-color`, never the colour of an alarm.
- Tile background: `--kip-widget-card-background-color`. Group background: `--kip-group-background-color`. Unfilled part of a bar or ring: `--kip-widget-track-color`.

## Icon

A widget's icon, for the Add Widget dialog, is `widget-<name>.icon.svg` in its folder: a plain SVG with a `viewBox`, in two tones that follow the theme.

- `currentColor` for the drawing: the colour of the text around it. `var(--kip-icon-accent-color)` for the accent. `none` for what is not painted. Both tones are used, and no other colour; `fill-opacity` and `stroke-opacity` give the lighter shades.
- A gap or a hole shows what is behind the icon, never a background colour: it is part of the shape (`fill-rule="evenodd"`, or the outline drawn around it), at full strength, not half erased. Model: `charger`. No `mask`: the copies of an icon in the page all take the mask of the first, which hides them when that one is hidden.
- Every shape has a `fill`, its own or its group's: without one it is black in every theme.
- Shapes and groups only: no text, image, gradient, `style`, `class` or `id`.

`src/app/widgets/widget-icons.spec.ts` checks every icon.

## Units

The unit after a main reading has one style, in `text/_units.scss`: `.kip-degree` for `°` (raised), `.kip-unit` for all others (on the baseline).

- Put the symbol inside the value's element: its size follows the value's.
- It takes the dim shade of the widget's colour. Zones colour the value, never the symbol. A widget, or a part of one, with its own colour sets `--kip-unit-color`.
- A symbol in its own SVG `<text>`: `SvgValueLayout`. The width of a symbol, in a calculation: `unitWidthEm()`.
- Numbers are written as the language of the browser does (`1,234.5`, `1 234,5`): `<widget-value>` and the gauges do it, and `formatNumber()` (`text/number-format.util.ts`) elsewhere. Coordinates keep a point in every language, to compare and copy between devices. A power of an electrical widget goes to kW from 1000 W up (`power` on `<widget-value>`), but stays in watts beside the maximum it is compared to.
- Units inside small detail lines ("12.3 A · 160 W") stay plain text: `<widget-details>` does it, and `plainUnit` on `<widget-value>`.

## Spacing and text size

- Padding inside the tile: `--kip-widget-card-padding`. Space between rows or keys: `--kip-widget-card-gap`.
- A tile can have any size or shape. Size HTML text from the tile with container units (`cqw`, `cqh`), not fixed pixels or the window's size. Size an SVG drawing with its `viewBox`.
- To size a text in code, use the measures of `text/text.util.ts`: `readingWidthEm()` gives the width of a reading in em, the same whatever its digits.

## Light, dark and night

`ThemeService` switches the theme and the night mode for the whole app. A widget has no night code of its own:

- Dimmed night mode is a filter over the whole app, there only while it dims: nothing to do.
- Red night mode and the light theme change the colour variables: a widget that uses them, or the `theme` input, follows.
- A canvas keeps the colours it was drawn with: redraw it when the `theme` input changes.

## Stale data

One mask covers what is stale, the same on a reading, a group and a card. `[kipStale]` and `kipStaleGroup` (`stale/`) say which element shows which reading; `<widget-value>`, `<level-bar>` and the gauges mark themselves.

- The mask hides the value on purpose and moves nothing: a widget has no stale colour, marker or room to add.
- The mask spills around a reading: `--kip-stale-mask-spill` on its start side, a little less elsewhere. A container that clips its content leaves that room (`clip-path`, as `.elec` does), and a group with padding of its own can start its mask at its edge (`::after`, as the engine columns do).
- A live part that must stay visible over a stale one (the lamps on a dial) comes after it in the template and is positioned (`position: relative` or `absolute`).
- On a surface other than a widget card, set `--kip-stale-surface-color` to that surface.

## Drawing in SVG

- Write the drawing in the component's template (an `.svg` file for a full dial), with a fixed `viewBox`. Angular creates the elements; signals bind what changes rarely (labels, colours, ticks, visibility).
- D3 does the maths and the motion, not the structure. Use it through the shared helpers: `dial-geometry.ts` for arcs, ticks and pointers, `tween.util.ts` for animation. If a shape is missing there, add it there.
- Import the D3 module you need (`d3-shape`, `d3-interpolate`), never the whole `d3` package.
- Needles, pointers, cards and the bars of gauges move with the tween, which alone writes the attribute: do not also bind it in the template, nor give it a CSS transition.
- The fill of a small bar or arc (`<level-bar>`, `<arc-gauge>`) is bound in the template, with a CSS transition.
- No `requestAnimationFrame`.
- Colour with CSS classes and theme variables, not colours pasted from a drawing tool.

Do not take AIS Radar as a model: it creates its elements with D3 selections, because its targets come and go.

## Widgets to take as a model

| Kind | Model |
| ---- | ----- |
| Single reading | A widget from `npm run generate:widget` |
| Linear gauge | `widget-simple-linear` |
| Round gauge | `widget-radial` |
| SVG drawing of its own | `widget-clinometer` (without zones) |
| Dial with corner readouts | `svg-windsteer` |
| Devices | `widget-charger`; with bars and arcs, `widget-ac` |
| Panel of controls | `widget-boolean-switch` |
| Chart | `widget-data-chart` |
