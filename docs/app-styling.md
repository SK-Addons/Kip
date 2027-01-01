# Styling the app

What to reuse for KIP's interface: its pages, bars, menus and dialogs. It follows Material 3: its components, its patterns and its tokens. Widgets have their own design and their own page: [widget-styling.md](widget-styling.md). A rule of one is not applied to the other.

## Interface or widget

The folder of a file says which rules it follows:

| Folder | Rules |
| ------ | ----- |
| `src/app/kip-ui/`, `src/styles/interface/` | Interface: this page |
| `src/app/widget-kit/options/`, and a widget's own option controls (`src/app/widgets/<name>/*-option/`) | Interface: this page. They are in the widgets' folders because widgets use them, and a widget may not import `kip-ui/` |
| The rest of `src/app/widgets/` and `src/app/widget-kit/`, the card around a widget included (`widget-kit/host/`) | Widget: [widget-styling.md](widget-styling.md) |
| `src/styles/theme/`, `src/styles/data-state/`, `src/styles/fonts/` | Both use them |

Hover, press and focus are the same for both ([below](#hover-press-and-focus)).

## What the lint checks

`npm run lint` refuses, in the files of the interface only:

- a colour, a text size, a weight, a letter spacing or a corner written by hand, in a style or given to a Material component, and a font without its letter spacing (`kip/material-tokens`);
- `:active` alone (`kip/press-state`, [Hover, press and focus](#hover-press-and-focus));
- a `style="…"` in a template.

An exception says why, on the line above: `// stylelint-disable-next-line kip/material-tokens -- the size of an icon`. It is for what has no token: an icon that `text-icon` cannot size, a share of another size, the text of the dashboard tiles. The rules are in `tools/stylelint/`, the files they cover in `stylelint.config.mjs`. They do not see a wrong choice of pattern: the table below is for that.

## Which Material 3 pattern

Look here before you draw a page. When nothing fits, look for the pattern in Material 3, then ask: a new look is the last choice.

| I need | Material 3 pattern | In KIP |
| ------ | ------------------ | ------ |
| A list of settings | Segmented list, in titled groups | `settings-section` and `settings-item` ([Settings pages](#settings-pages)) |
| A list to browse, whose items open | Segmented list; the open item on `secondary-container` | `button[list-row]` (`kip-ui/shared/list-row/`), as in the Configurations tab; with columns, a table on `_segmented-list.scss`, as in the Data Inspector |
| Details beside a list | List-detail layout: a side panel, a bottom sheet or a page of its own on a phone | `mat-drawer` at the end; model: the Data Inspector |
| To filter a list | Filter chips; more choices than chips can hold, a menu | `mat-chip-listbox` in `chip-row`; `menu-chip` |
| To search a list | Filled text field, over the list | `search-field` (`_lists.scss`) |
| One of two to five short choices | Segmented button | `mat-button-toggle-group` (`.settings-choice`) |
| One of a few choices that need a sentence each | Radio buttons | `mat-radio-group` |
| One of many choices | Select, or autocomplete when it is to be searched | `mat-select`, `choice-select` when the choices need explaining, `mat-autocomplete` ([Lists of choices](#lists-of-choices)) |
| On or off | Switch; checkbox in a list or over a set | [Checkbox or switch](#checkbox-or-switch) |
| The main action of a page or a dialog | Filled button, one at most | `matButton="filled"` |
| The other actions | Outlined or text button; icon button where space is short | `matButton="outlined"`, `matButton`, `matIconButton` |
| The actions on an item | Menu, or bottom sheet | `mat-menu`; the bottom sheets of widgets and dashboards |
| To ask, or to fill in a few fields | Dialog | `DialogService` ([Dialogs](#dialogs)) |
| To say that something happened | Snackbar | `ToastService` |
| To say why something does not work here | Supporting text, with an icon | `settings-warning` |
| To group what belongs together | Filled card on `surface-container-high` | `block` (`_blocks.scss`), `options-section` |
| An empty list | Title and supporting text, centred | `empty-list` (`_lists.scss`) |

## Where a style belongs

| Level | Place | What it holds |
| ----- | ----- | ------------- |
| Values | Material system tokens (`--mat-sys-*`), then `src/styles/theme/` for what Material does not have | Colours, corners, elevation, state layer opacities |
| State of the data | `src/styles/data-state/` | The zone a value is in (`_zones.scss`) and stale data (`_stale.scss`), as global classes |
| Shared pieces of the interface | `src/styles/interface/` | What several parts of KIP use: one SCSS partial per subject, as mixins; the global ones are listed in its `_index.scss` |
| Shared pieces of one part of KIP | The folder of that part in `src/app/kip-ui/` | What only its components use, as the side bars (`menus/_side-bar.scss`), the Options page or the edit mode of the dashboard |
| Shared pieces of the widgets | `src/app/widget-kit/`, in the folder of the subject | Components and SCSS partials |
| Component | Its own `.scss` file | Its size, spacing and content, and the pieces it uses |

- `src/styles.scss` only lists the global files, in the order the browser reads them.
- A style used in one place stays in its component. When a second place needs it, it moves to the folder that holds both: that of their part of KIP, else the shared pieces of its side, interface or widgets. Only what tells the state of a piece of data goes in `data-state/`.
- The browser gets a mixin once for each component that includes it: keep it short.
- To show the zone of a card or a row, put `kip-state-bar` and `state-<state>` on it, with `kip-state-border`, `kip-state-tint` or `kip-state-blink`: nothing to import. Stale data: `[kipStale]` ([widget-styling.md](widget-styling.md#stale-data)).
- Use the Material token, or the component's `mat.*-overrides` mixin, before any KIP token; never a hex value. A new KIP token needs a value in each theme.
- Check a change in the three themes: light, dark and night. The light theme is Material 3's light scheme, from the same palettes as the dark one. The dashboard alone differs, to be read in full sun: its background (`surface-dim`, the darkest surface), its white cards and KIP's colours (`_m3light.scss`), each at least 4.5:1 on white. The night theme keeps the eyes used to the dark: red only, on dark red surfaces, with no pale tone. Its Material roles are in `_m3night.scss` (`$scheme`).

## Text

| Text | Role |
| ---- | ---- |
| Primary: titles, values, labels of controls | `--mat-sys-on-surface` |
| Secondary: descriptions, hints, tab intros, field labels, placeholders, details | `--mat-sys-on-surface-variant` |
| Section titles, text buttons | `--mat-sys-primary` |
| Errors | `--mat-sys-error` (Material's `mat-error` in a field) |

A text takes its size, weight, line height and letter spacing together from Material 3's type scale: `@include text.type(body-medium)` (`_text.scss`), never `font: var(--mat-sys-body-medium)` alone, which has no letter spacing. A role with a mixin of its own (`section-title`, `section-text`, `item-detail`, `choice-headline`…) takes that one.

`--mat-sys-outline` is for borders and the unselected switch, never for text: it is not a text role, and its contrast is too low for small text in some themes.

In the dark theme, `on-surface-variant` is neutral-variant 80, as in the M3 dark scheme (`theme/_material.scss`): Angular Material's own mapping (neutral-variant 90) is nearly `on-surface`, and secondary text would not step back.

## Form fields

A field keeps the line under it for its hint or its error (Material's default `subscriptSizing: 'fixed'`), so an error never moves the form. Every such field has 8px after that line (`_controls.scss`), with a hint or without one: a hint or an error never touches the next field, and the rows of a form keep one rhythm. No other gap or margin between fields stacked one under the other. A compact field in a toolbar, such as a search, sets `subscriptSizing="dynamic"`; so does the Configurations page.

The fields of the widget options have no placeholder: their label says what goes in, and an example or a unit goes in the hint line ("In milliseconds"). What a field needs to be filled in is that line, Material 3's supporting text under it: one short line, not a line of text above the field.

A number with limits says them in that line ("From 0 to 5"), unless it has a hint of its own; its error says them too.

## Lists of choices

A choice with a description, as a path in the list of a Path field, is a Material 3 list item (`choice-item`, `widget-kit/options/choice-item/`): its name in Body Large over its whole description in Body Medium and `on-surface-variant`, 8px above and under it. That space sets the items apart, not a line. A path breaks anywhere rather than being cut. Such a list takes up to 40 % of the screen (`kip-choice-list`). A short list whose choices need a word of explanation, as the sources and the units, is a `choice-select`: closed, the field shows the name alone, and what must stay in sight is its hint. In a menu, the same item, with the class `kip-choice-menu` on the `mat-menu` and `chosen` on the one in use, as the filter of a Path field. A menu item without a description stays one line; a mark on it is trailing text in `on-surface-variant`.

## Sections and columns

Options that belong together sit in a section (`options-section`, `widget-kit/options/layout/`): a block on `surface-container-high`, as those of the Options page, 16px corners, 16px inside, without a line but the `error` one of an option to correct, a 48px title bar in Title Small and `primary`, and 8px under its content only. A closed section is its title bar. Sections are 16px apart, inside a body with 24px of padding (16px on a phone), on the background of KIP's pages (`--mat-sys-background`), as Add Widget; KIP's other dialogs are on `surface-container-high`, as Material 3 draws them. The devices of a widget are always flat: no block, the title at the tab's edge and the content 16px in, as Material 3 sets a list under its header. So is a group of cards, such as the arrays of the Solar Charger or the banks of a BMS (`flat`).

Inside a section, fields go in two columns with Material 3's 24px gutter, one column on a phone (`options-grid`). Sections that say the same of several places, such as the corners of Windsteer, can go two by two (`half: true`), their fields in one column; on a phone, one under the other. A colour, a list or a widget's own control takes the whole row. A switch declared `wide` is alone on its row but keeps the width of a column.

The settings of a field that belong to it, such as the source and sample time of a path, are a group inset 32px under it, without a line, against its right edge: one alone takes the last column.

## Settings pages

The settings of the Options page sit in Material 3 Expressive's segmented list (`kip-ui/pages/options/shared/`): a group is a `settings-section`, its title in Title Small and `primary`, its text, if it needs one, 4px under the title; then one `settings-item` per setting, a block on `surface-container-high` with 16px inside, the blocks 2px apart, their corners 4px, 16px at the group's ends. A row to click, such as a profile, is a `button[list-row]` in the section: the same block with the states of a tile. A list whose items are something else, as the table rows of the Data Inspector, takes the same look from `_segmented-list.scss`. The labels of its switches and radio buttons are Body Large. What depends on a switch is a `settings-dependent` under it, 64px in, in the width left; greyed and disabled while the switch is off. Why settings are greyed or do not work now is a `settings-warning` (`kip-ui/shared/`, on any page of KIP): in a section, a section's text above its settings; under a switch (`control`), a control's hint. A control without a label of its own (radio buttons, a segmented button, a slider) has a field's label over it (`.settings-label`, as over the colour swatches: Body Small in `on-surface-variant`), 16px from what is above and 4px over its choices. Two to five short choices are a segmented button (`mat-button-toggle-group`, `.settings-choice`). A card that no setting's block can hold, as Sign-in and Signal K Traffic, keeps its own look (`settings-card` mixin).

## Help texts

A help text, on every page and dialog of KIP but the widgets themselves, has one of two levels, set by what it explains, both in `on-surface-variant` (the mixins of `styles/interface/_text.scss`):

- **A control's hint** (`control-hint`): Material 3's supporting text, Body Small, 4px under its control, where the control's text starts: 16px under a filled field (its `mat-hint`), under a switch's label, 0 under chips, swatches or a button, or in place of a control (what was found, or that nothing was). Its error takes its place, in `error`. In Settings: `.settings-hint`, `settings-warning control`.

A disabled control is greyed whole, its texts included, in on-surface at 38 % (`$disabled-text-color`), as Material 3 greys a disabled control; it shows no error, since a disabled field is not checked. Material greys its own parts; the hint of a field (`mat-hint`) follows through Material's own state class (`_controls.scss`). A widget option's texts that Material does not draw (its control's hint, a switch's remark, the title over the swatches) take `$control-text-color`, which `widget-option` greys while its field is disabled (`enabledWhen`, its own or its group's). A switch's hint or remark, in its label, is greyed with it by Material's own disabled state (`_controls.scss`), in the options and in Settings (`.settings-hint`).
- **A section's, a panel's or a tab's text** (`section-text`): what a set of controls is for, Body Medium, any number of lines. It stays close to what it explains and apart from what follows: 4px under its section's title and 16px above the controls; a tab's intro 12px under the tabs and 24px above its list. Why a section or a panel is disabled, or does not work now, takes the same style, after its icon. A section whose title is a checkbox has a control's hint instead: what the checkbox turns on, under the title's text, as a switch's remark under its label. In Settings: `.settings-tab-intro`, `.settings-description`, `settings-warning`. A dialog's supporting text is Body Medium too (Material's own).

## Checkbox or switch

| Control | For |
| ------- | --- |
| Switch | One setting, on or off, in the body of a section |
| Checkbox | What opens or closes a set (the title of a section: its options are hidden while it is off), and states or choices in a list |

A disabled section has its title and checkbox at 38 % and says why in its body.

Every switch of KIP, in the widget options as on the Settings pages, has one look (`_controls.scss`): the switch at the start, as Material sets it, then its label 12px after it, with what to know under it, in the label (`.remark`, `.settings-hint`); the row is 48px high and the whole label toggles it. Stacked switches have no space between their rows, so they line up, each near its label. A widget option's switch fills its row (`toggle-option`). What depends on a switch, a warning or a control under it, lines up with its label, 64px in (`$switch-label-inset`).

## Colour

A theme colour is chosen from swatches (`color-option`): 28px dots in 40px targets 2px apart, so the 8 of them fit one row on most phones, the chosen one ringed in `primary`, the arrow keys moving the choice. Over them, the name of the colour chosen alone ("Blue"), in that colour: in the night theme, the swatches all look alike. The option's label names the swatches for screen readers only: on screen, its section says what they colour, so a section holds one colour at most.

## Lists of items

Items the user adds, as the controls of a panel, are a list (`list-option`): a line at the top says how it works, then a Material accordion (`mat-accordion`) with one panel per item, each a card. Its header is a 72px row, Material 3's two-line list item: a Material Symbol for what it is, its name (in its colour) over a summary, and the expand arrow. A tap opens the panel on its settings, one panel open at a time, a line in the panel's outline under its header. All panels closed, one is held and dragged to reorder (a 300ms hold with a finger, so that a swipe still scrolls). The open panel ends with an action row: the buttons that move it one place up or down, the way to reorder without dragging, and Delete, at once, with an Undo in the toast. An item with an error has its name, its outline and its summary in `error`, the summary saying what is missing; Save opens it. A dashed "+ Add" row ends the list, empty or not; an empty list says so, centred, with no icon.

## Devices

The devices a widget shows are Material 3 filter chips in their own section (`devices-option`): one per device found, then those chosen that Signal K does not send now ("· not found now"), so they can be taken off. A line in Body Small under them says what the widget shows: none chosen is every device found, new ones too, or for the members of a bank, none. Before any is found, the section says they show once Signal K sends their data.

## Dialogs

Every dialog is on `surface-container-high`, as Material 3 asks: `_overlays.scss` sets it once, and a dialog sets no background of its own. Add Widget and the options of a widget are pages in a dialog, on the background of KIP's pages (`kip-dialog-flow`).

## Phone

KIP has one width breakpoint: a phone, under 600px (Material's compact window). Styles take it from `styles/interface/_breakpoints.scss` (`@include breakpoints.phone`, or `phone-portrait`), never a width of their own; code takes CDK's `Breakpoints.XSmall` or `HandsetPortrait`, the same widths, so styles and code switch together. The Data Inspector alone keeps its phone layout on a phone on its side (`Breakpoints.Handset`), too low for the details beside the list: its styles follow a class, not the width.

## Hover, press and focus

| The user | KIP's own elements: tiles, rows, cards | Material's controls |
| -------- | -------------------------------------- | ------------------- |
| Has the mouse over it | A light tint | A light tint |
| Presses it with the mouse, or taps it | A 2px frame with a stronger tint; after a tap, for a moment | A stronger tint |
| Scrolls with a finger that starts on it | Nothing | Nothing; a button may show its tint while the finger is on it |
| Reaches it with the keyboard | The 2px frame | Material's focus |

What is chosen has a colour of its own (`secondary-container`), not a frame.

A component writes none of this: it includes `states.item` (`_states.scss`), which tiles and `list-row` have, or `hovered`, `pressed` and `framed` when its shape is special, as a table row. Material's controls take theirs from their own styles and `_control-states.scss`. Two choices are KIP's, not Material 3's: no wave (`main.ts`), and the frame of a press.

- **Hover:** a touch screen keeps a hover after a tap, or a scroll that starts on an item, so none shows where nothing hovers. A hover of KIP's goes in `@media (hover: hover)`, as `hovered` does.
- **Press:** never `:active` alone. With a finger, it starts at the touch, under every finger that scrolls. `showTaps()` (`core/input/tap-feedback.util.ts`) puts `kip-tapped` on what was tapped, once the tap is sure. It knows the buttons, the links and the ARIA roles that take a click; anything else has the class `kip-tappable`.
- **A tap that changes the page:** when what it opens takes the place of the list, as in Add Widget, `tapSeen()` lets it show first, 120ms, with a finger only.
- **Focus:** it shows with the keyboard only: `:focus-visible` in KIP's styles, and `provideOverlayDefaults()` for Material's. Where the focus goes, and what each key does: [architecture.md](architecture.md#keyboard-focus).
- **Tap highlight:** `_app.scss` removes the browser's.

Not these rules: the edit mode of the dashboard (`_grid-edit.scss`), where the outline of a widget says which one is held and what can be done with it, and the controls of the widgets, which act from the touch.

Whatever a finger moves after a hold (300ms, `DRAG_START_DELAY`, the same as gridstack's) says when it can move: the phone vibrates where the browser can (`signalDragHold()`; Chrome on Android, not Safari), and its outline thickens, as a widget's on the dashboard. A dashboard tile in Settings and an item of a list of options share the look of tiles (`tile-held`, then `tile-dragged` while it moves, `_tile.scss`) and `DragHoldDirective`; the dashboard watches gridstack's holds (`watchGridHold()`).

## Page margins

The margin around a page's content, under its header, depends on what the user does there:

| Page | Token | Size | Pages |
| ---- | ----- | ---- | ----- |
| To read or fill in: text, forms, settings | `--kip-page-margin` | 24px | Options, Help |
| To work in: a table, tiles, lists that need the room | `--kip-work-page-margin` | 16px | Data Inspector, Remote Control |

What scrolls goes to the edges of the page, with the margin inside it: the scroll bar of a phone is then in the margin, not over the content.

## Which shared piece

| I need | I use |
| ------ | ----- |
| Something to click, hold or drag: a dashboard, a large icon button | `_tile.scss` |
| A side bar, its scrolling list, its cards and its full-width keys | `kip-ui/menus/_side-bar.scss` |
| A card or row with the bar and the border of its alarm state, tinted or blinking if needed | The `kip-state-…` classes (`data-state/_zones.scss`) |
| Widgets and containers in edit mode, over gridstack | `kip-ui/dashboard/dashboard/_grid-edit.scss` |
| The header of a page or a dialog: its title, back and close buttons, its height | `_header-bar.scss` |
| Filter chips on one row that scrolls, with arrows and a fade | `chip-row` (`kip-ui/shared/chip-row/`) |
| A button that opens a menu of choices, beside filter chips or in a panel | `menu-chip` (`_chips.scss`) |
| A row to click in a list: its icon, its name over a detail, its states | `button[list-row]` (`kip-ui/shared/list-row/`) |
| The hover, press and focus of an element of KIP's own | `states.item` (`_states.scss`) |
| Where a value is in its zones | `zones-bar` (`kip-ui/shared/zones-bar/`) |
| A tab of the Options page, its texts and its segmented buttons | `kip-ui/pages/options/_settings-page.scss` (global classes) |
| An 18px icon in a line of text | `text-icon` (`_text.scss`) |
| An item's name over what it is | `choice-text`, `choice-headline` and `choice-supporting` (`_lists.scss`) |
| A small secondary text: a count, a path under its name | `item-detail` (`_text.scss`) |

Each file's comments say where its mixins go.

## Icons

`src/assets/svg/icons.svg` holds the icons of KIP's screens and, named `dashboard-<name>`, those a user can give a dashboard. They follow the rules of a widget's icon ([widget-styling.md](widget-styling.md#icon)), except:

- The accent is `var(--mat-sys-primary)`, or `var(--mat-sys-tertiary)` for a dashboard. An icon may have one tone only.
- `toast-<severity>`, the icons of the toasts, are filled shapes in one tone, `currentColor`: the toast gives the colour of its severity (`--kip-toast-…-color` in `theme/_tokens.scss`), and the sign is a hole. Each severity has its own outline, which tells them apart in the night theme, where all is red.
- `dashboard-sos` alone has a colour of its own: the red of an alarm (`--kip-zone-alarm-color`), darkened for its letters to be read.

`kip-ui/kip-icons.spec.ts` checks every icon.

## Tiles

A tile's accent colour says what it is for: it is in its frame, and in its icon. Its line says what happens to it.

| Accent | Token | For |
| ------ | ----- | --- |
| Yellow | `--mat-sys-tertiary` | A dashboard to open: the Actions bar, Remote Control |
| Blue | `--mat-sys-primary` | Actions, and what is managed: a dashboard in Settings, an item of a list of options |

A dashboard in Settings keeps its yellow in its number, on `surface-container-highest`: the same dashboard as in the Actions bar.

In the light theme, `--mat-sys-tertiary` is dark enough for text and looks brown on a drawing. `theme/_material.scss` gives the icons, the dashboard tiles and the dashboard indicator a brighter yellow under the same token.

The tile of the dashboard shown is filled with `tertiary-container` at 50 % over the tile's `surface-container`. Its icon and name keep the colours of the other tiles.

The dashboard indicator (`dashboard-scroller`), shown for a moment on a swipe (or its keyboard shortcut) to the next or previous dashboard, and for no other change, names the active one in a pill with the fill and the accent line of the tile of the dashboard shown. The bar behind it has `tertiary-container` at 10 % over `surface-container-high`. The other icons are grey: `on-surface` at 55 %, their accent too.

| Line | Meaning |
| ---- | ------- |
| Thin and grey | It can be used |
| Thick | It is pressed, held or has the keyboard focus |
| Dashed | Where it will land |
| Thin, dashed and grey, on no surface | It adds an item: Add Dashboard, the "+ Add" row of a list |

The edit mode of widgets has the same thick and dashed lines.

```scss
.dashboard-item {
  @include tile(var(--mat-sys-primary));
}
```
