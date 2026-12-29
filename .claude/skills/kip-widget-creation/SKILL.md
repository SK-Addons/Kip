---
name: kip-widget-creation
description: "Create a new KIP widget, from the choice of its name and model to the schematic, registration, icon, tests and help."
---

# KIP Widget Creation

## 1. Decide

- Read `docs/widget-styling.md`. Choose HTML or SVG, the shared building blocks, and the model widget it gives for this kind. Open the model: the widget rules load with it.
- Choose the name, title, description, category, and what the icon shows.
- Decide whether the widget has its own options, supports the history dialog (numeric paths), and shows Signal K zones. Ask if the options or the meaning of the zones are not clear.
- Use the schematic. Create the widget by hand only when it needs non-standard runtime or stream wiring; the same files and registration are then expected.

## 2. Generate

Run `npm run generate:widget`. The flags are in `docs/widget-schematic.md`, Options; do not guess them. If it fails or files are missing, find out why before you go on.

## 3. Complete

- **Config:** every option, and each path the user sets with its default `path`, `source`, `sampleTime` and unit, in `DEFAULT_CONFIG` (`.config.ts`). What each path is (title, type, filters) goes in `PATHS`, and so does a path or unit the code sets. The config type comes from `DEFAULT_CONFIG` (`ConfigOf<typeof DEFAULT_CONFIG>`), and the component reads the config with `widgetConfig(DEFAULT_CONFIG)`. A widget that the KIP plugin must not record sets `automaticHistory: false` in its definition.
- **Definition:** name, description, category and plugins in `.definition.ts`, and the widget in `widgets/widget-registry.ts`. Sizes only where they differ from `WIDGET_SIZE` (`core/widget/widget-definition.ts`); the definition takes the whole `.config.ts` as `config`. `hasControls: true` when the user acts through the widget (buttons, switches).
- **Icon:** draw it in the widget's `.icon.svg`, in two tones (`docs/widget-styling.md`, Icon). Model: `widgets/horizon/`.
- **Options, if any:** `OPTIONS` in `.config.ts`. The kinds of options are in `core/widget/widget-options.ts`; model: `widgets/horizon/`. Title, Show Title, Color, Ignore Zones configuration and Restrict to own vessel come from their key in `DEFAULT_CONFIG` (`title`, `showTitle`, `color`, `ignoreZones`, `filterSelfPaths`): never in `OPTIONS`. Decimal places: `DECIMAL_PLACES`. Each option goes in a group (`kind: 'group'`, a titled section of the Display tab): a shared one, whose title and place KIP gives (`section: 'readout' | 'scale' | 'layout'`), or one the widget names (`label`), which comes after them; a group that turns a feature on and off takes its boolean as `key`, the checkbox of its title. Paths and their units need no option: KIP puts them in Data and Units.
- **History, if supported:** a series exists for the widget's path (`GET /plugins/kip/series`), and the history dialog shows the right series, in a stable order.
- **Zones, if shown:** the zone state sets the theme's colour roles, and `ignoreZones` turns it off.
- **Help, for a widget users can add:** the widget lists in `README.md` and `src/assets/help-docs/dashboards.md`; a help page when it needs one, listed in `src/assets/help-docs/menu.json`.

## 4. Check

- The change holds only the widget's folder, its line in the registry and its help. If KIP itself must change (`core/`, `widget-kit/`, `kip-ui/`), ask first; a piece for the kit follows the `kip-widget-kit-piece` skill.
- Tests cover the config and its paths, a missing path, at least one behaviour of the widget's subject, and the options, history and zones it supports.
- `npm run lint`, `npm test` and `npm run build:dev` pass.
- Tell the user what is left to see on a screen: the icon in the Add Widget dialog, the options once saved, and the light, dark and night themes, with and without the red night mode.
