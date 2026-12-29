---
name: kip-widget-kit-piece
description: "Add a reusable piece to the widget kit (gauge, control, layout, stale display, kind of option), or move one there from a widget that a second widget needs."
---

# KIP Widget Kit Piece

## 1. Decide

- Look for a piece that does it, or nearly, in `docs/widget-styling.md`, "Which building block". Prefer an input added to it over a second piece.
- Used by one widget only: it stays in a subfolder of that widget. It joins the kit when a second widget needs it.
- Choose the folder of its subject in `src/app/widget-kit/`. Ask before you create a subject.

## 2. Build

- **Component:** a `Reading` (`widget-kit/runtime/widget-reading.ts`), or values and units, and colours come as inputs, actions go out as outputs. It knows no Signal K path, no config and no widget. Model: `widget-kit/gauges/bar-gauge/`.
- **Helper:** a plain function, in the folder of its subject. A service only for shared state.
- **Kind of option:** its type in `core/widget/widget-options.ts`, its control and rules in a folder of `widget-kit/options/`, its line in `option-kinds.ts`. The widget says what can be set in one line; a condition is a plain function. Model: `widget-kit/options/number-option/`.
- Moved from a widget: the widget uses the piece in the same change, and keeps no copy.

## 3. Check

- Tests give the piece its inputs and check what it shows and sends, its empty and stale states included. No widget in them.
- Its line in the table of `docs/widget-styling.md`, for a piece that widgets put in their template.
- `npm run lint`, `npm test` and `npm run build:dev` pass.
- Tell the user which widgets use it, and what is left to see on a screen: small and large sizes, and the light, dark and night themes.
