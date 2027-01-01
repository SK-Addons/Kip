---
name: kip-widget-creation
description: "Create a new KIP widget, from the choice of its name and model to the schematic, registration, icon, tests and help."
---

# KIP Widget Creation

## 1. Choose

- Read `docs/widget-styling.md`. Choose HTML or SVG, the shared building blocks, and the model widget it gives for this kind. Open the model: the widget rules load with it.
- Choose the name, title, description, category, and what the icon shows.
- Choose whether the widget has its own options, supports the history dialog (numeric paths), and shows Signal K zones. Ask if the options or the meaning of the zones are not clear.
- Use the schematic. Create the widget by hand only when it needs non-standard runtime or stream wiring; the same files and registration are then expected.

## 2. Generate

Run `npm run generate:widget`. The flags are in `docs/widget-schematic.md`, Options; do not guess them. If it fails or files are missing, find out why before you go on.

## 3. Complete

Open the generated `.component.ts`, `.config.ts` and `.definition.ts` before you change them: their rules load with them.

- **Definition:** its description, and what applies of its sizes, plugins, `hasControls` and `automaticHistory`.
- **Config:** each path the user sets, in `DEFAULT_CONFIG` and `PATHS` (`numericUnitsOnly: true` for a number that the widget draws); each option, in `DEFAULT_CONFIG` and `OPTIONS`. Model: `widgets/horizon/`.
- **Icon:** draw it in the widget's `.icon.svg` (`docs/widget-styling.md`, Icon).
- **Registry:** move its entry to its place in its category.
- **Chart or trend, if it keeps one:** its dataset, with the `kip-dataset-orchestration` skill.
- **History, if supported:** a series exists for the widget's path (`GET /plugins/kip/series`), and the history dialog shows the right series, in a stable order.
- **Zones, if shown:** the zone state sets the theme's colour roles, and `ignoreZones` turns it off.
- **Help, for a widget users can add:** the widget lists in `README.md` and `src/assets/help-docs/dashboards.md`; a help page when it needs one, listed in `src/assets/help-docs/menu.json`.

## 4. Check

- The change holds only the widget's folder, its import and entry in the registry, its help and, for a chart or trend, its dataset. If anything else of KIP must change (`core/`, `widget-kit/`, `kip-ui/`), ask first; a piece for the kit follows the `kip-widget-kit-piece` skill.
- Tests cover the config and its paths, a missing path, at least one behaviour of the widget's subject, and the options, history and zones it supports.
- `npm run lint`, `npm test` and `npm run build:dev` pass.
- Tell the user what is left to see on a screen: the icon in the Add Widget dialog, the options once saved, and the light, dark and night themes, with and without the red night mode.
