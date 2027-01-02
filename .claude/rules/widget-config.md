---
paths:
  - "src/app/widget-kit/options/**"
  - "src/app/widgets/*/*-option/**"
  - "src/app/kip-ui/widget-options/**"
  - "src/app/core/widget/widget-options.ts"
  - "src/app/widgets/*/*.config.ts"
---

# Widget options rules

## Options declared by the widget

- An option is an entry of `OPTIONS` in the widget's `.config.ts`, with a value for its key in `DEFAULT_CONFIG`. The dialog names no widget: nothing to add there.
- The standard options (`STANDARD_KEYS`: Title, Show Title, colour, Ignore Zones, own vessel) are KIP's: their key in `DEFAULT_CONFIG` is all a widget writes.
- The kind sets the width; `wide` only on a text, number, toggle, select or unit that needs the whole row.
- Each option goes in a group: a shared section, or one the widget names. Paths and their units need no option: KIP puts them in Data and Units. Except the unit of a path that the user chooses to show or not (the corners of Windsteer and Racesteer): a `unit` option on `paths.<key>.convertUnitTo`, beside that choice. Decimal places: `DECIMAL_PLACES` (`widget-kit/options/common-options.ts`).
- A group holds one colour at most: its title says what the swatches colour, they show no label.
- Readout, Scale and Layout are shared sections (`section: 'readout'`…): KIP gives their title and their order, before the widget's own sections (`label`), which follow in the order declared. A widget's own section never takes one of their titles.
- A layout to change: first what the widget declares in its `OPTIONS` (groups and their order, `half`, `wide`, `hint`, `enabledWhen` / `shownWhen`). A style or a control changes only for what every widget shows the same way, in the shared control, the form or `styles.scss`; never for one widget.
- A number input takes `kipNumberField`.
- Items the user adds (`kind: 'list'`) hold everything of their own, path included, in one object. Do not add a second array or map matched by id.
- A control that only one widget needs: `kind: 'own'`, its component and rules in a `*-option/` folder of the widget. `OPTIONS_FORM` gives it the rest of the config; one that chooses a path sets `choosesPath`. If a second widget needs it, make it a kind.
- Where an option goes. The config describes, it does nothing:
  - Its label, choices, limits and conditions are in `OPTIONS`. KIP writes the error messages.
  - It changes other values, fetches something or needs a look of its own: `own`.
  - A property joins `core/widget/widget-options.ts` only if any widget can use it and it is said in one line. No rule language: conditions are plain functions.
- An option that another one makes useless is disabled (`enabledWhen`). One that has no meaning for the type the user chose is not shown (`shownWhen`). Both keep its value.
- A group says it once for all its options (`enabledWhen`, with `disabledHint` to say why; `shownWhen`), and a tab can be hidden (`shownWhen`). A group with a `key` (a boolean of the config) has a checkbox in its title: off, its options are hidden and keep their values.

## Config

- A path the code sets is in `PATHS` with its `path` (the dialog does not show it); `pathRequired: false` makes a path the user sets optional: without data on the boat, KIP does not ask for it. Say it of every path that the widget can do without.
- `suggestedPaths` in `PATHS` when the boat may have a better path than the one of `DEFAULT_CONFIG`: best first, taken only when the widget is added. `noDataHint` on a path of the code that the user can turn on elsewhere, such as an output of a plugin: what to do, never in the widget itself.
- `numericUnitsOnly: true` in `PATHS` for a number that the widget draws (a needle, a bar, a curve) in a unit that the user chooses: the units that write a text (a position, a duration) are then not offered. Not for a number that it only writes.
- Option changes reach the widget through its config signal (`widgetConfig()`); the widget reacts, it does not read the form.
- Saved configs from earlier versions must still open: normalize old values instead of rejecting them.
