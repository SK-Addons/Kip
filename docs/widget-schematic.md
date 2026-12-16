## Host2 Widget Schematic

The `create-host2-widget` schematic scaffolds a Host2 widget that shows one Signal K path as a single reading, and registers it in `WidgetService`.

See also:
- Rules: `.claude/rules/widgets.md`
- Styles, theme and shared building blocks: `docs/widget-styling.md`
- Guides: `.claude/skills/kip-widget-creation/SKILL.md`, `.claude/skills/kip-host2-widget/SKILL.md`

### Command

```
npm run generate:widget -- \
  --name speed-over-ground \
  --title "Speed Over Ground" \
  --description "Displays SOG from navigation.speedOverGround" \
  --icon numericWidget \
  --register-widget Core \
  --path-type number \
  --path-default self.navigation.speedOverGround \
  --convert-unit-to knots \
  --sample-time 1000
```

`npm run generate:widget` runs `npx schematics ./tools/schematics/collection.json:create-host2-widget --dry-run=false`.

Flags are kebab-case and map to the camelCase options in `schema.json` (`--register-widget` → `registerWidget`). Boolean options take `--no-` to turn them off (`--no-add-spec`).

### Prompts

In a terminal, the schematics CLI prompts for every option that has an `x-prompt` in `schema.json` and was not given on the command line. Pass `--interactive=false` to use the defaults instead (scripts, CI). `--description`, `--icon`, `--convert-unit-to` and `--sample-time` are never prompted.

### Options

| Option (flag) | Default | Notes |
| ------------- | ------- | ----- |
| `name` | (required) | Kebab-case base name; `widget-` is added to the selector and folder |
| `title` | `Widget Label` | Widget name in the Add Widget dialog and the default `displayName` |
| `description` (`--description`) | TODO text | Description in the Add Widget dialog |
| `icon` (`--icon`) | `placeholder-icon` | Symbol id in `src/assets/svg/icons.svg` |
| `registerWidget` (`--register-widget`) | (required) | `Core`, `Gauge`, `Component`, `Racing`, or `No` to skip `WidgetService` |
| `pathType` (`--path-type`) | `number` | `number`, `string`, `boolean` or `Date` |
| `pathDefault` (`--path-default`) | none | Default Signal K path, e.g. `self.navigation.speedOverGround` |
| `convertUnitTo` (`--convert-unit-to`) | `unitless` | Display unit of a number path; ignored for other types |
| `sampleTime` (`--sample-time`) | `1000` | Milliseconds between sampled updates |
| `zonesSupport` (`--zones-support`) | `false` | Colours the reading by zone state and adds the `ignoreZones` option |
| `addSpec` (`--add-spec`) | `true` | Generates the widget spec |
| `todoBlock` (`--todo-block`) | `true` | Adds TODO guidance comments to the component |
| `debugLogging` (`--debug-logging`) | `false` | Logs the schematic's steps |

### What Gets Generated

```
src/app/widgets/widget-<name>/widget-<name>.component.ts
src/app/widgets/widget-<name>/widget-<name>.component.html
src/app/widgets/widget-<name>/widget-<name>.component.scss
src/app/widgets/widget-<name>/widget-<name>.component.spec.ts (unless --no-add-spec)
```

The component follows `.claude/rules/widgets.md`: a complete `DEFAULT_CONFIG` with one path key, `signalKPath`; the stream observed from a config effect inside `untracked()`; `widget-layout` for the title and the space under it, and `widget-fit-text` for the reading; the widget's colour given by name to `widget-layout`, and `resolveZoneAwareColor` for the reading with zones. Number readings use `formatFixed`, a `numDecimal` option, and show the path's unit after the value.

The spec renders the widget with fake runtime and stream directives and checks the placeholder, that no stream is observed without a path, the displayed value and, with zones, the zone colour and `ignoreZones`.

Unless `registerWidget` is `No`, the schematic also updates `src/app/core/services/widget.service.ts`:
1. Adds a lazy loader to `_componentTypeMap`: `WidgetXComponent: () => import('../../widgets/widget-x/widget-x.component').then(m => m.WidgetXComponent)`. There is no static import, so the widget ships in its own chunk.
2. Adds the definition to `_widgetDefinition`, after the last entry of its category (or at the end).

Only these lines are added; the rest of the file, commented-out entries included, is left as written. The schematic stops with an error if it cannot find either structure, and refuses to overwrite an existing widget folder.

### After Generation Checklist

- Set a real `--icon`, or replace `placeholder-icon` in the definition with a symbol id from `src/assets/svg/icons.svg`.
- Replace the TODO description if `--description` was not given.
- Add paths or options to `DEFAULT_CONFIG` as needed (observe new paths in the same effect).
- Extend the spec with the widget's own behaviour.

### Use Schematic vs Manual

Use the schematic for a new standard Host2 widget. Create the widget by hand when it needs non-standard runtime or stream wiring, or when it is a shared component rather than a widget. Manual widgets follow the same Host2 rules and registration.

### Removing a Generated Widget

1. Delete the folder `src/app/widgets/widget-<name>`.
2. Remove the widget's `_componentTypeMap` loader and `_widgetDefinition` entry from `WidgetService`.

### Testing the Schematic

`npm run test:schematics` runs `tools/schematics/create-host2-widget/test` with Vitest in Node. The test runs the schematic against the real `widget.service.ts`, so a change to the service's shape breaks it. CI runs it with the app tests.

### Development Notes

- Template files are EJS. Files that would otherwise be compiled or linted as source (`.ts`) end in `.template`; a rule strips the suffix after generation.
- `utils/formatting.js` holds the `widget.service.ts` edits.
