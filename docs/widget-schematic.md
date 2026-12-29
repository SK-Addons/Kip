## Host2 Widget Schematic

The `create-host2-widget` schematic scaffolds a Host2 widget that shows one Signal K path as a single reading, and adds it to the widget registry.

See also:
- Rules: `.claude/rules/widgets.md`
- Styles, theme and shared building blocks: `docs/widget-styling.md`
- Guide: `.claude/skills/kip-widget-creation/SKILL.md`

### Command

```
npm run generate:widget -- \
  --name speed-over-ground \
  --title "Speed Over Ground" \
  --description "Displays SOG from navigation.speedOverGround" \
  --register-widget Core \
  --path-type number \
  --path-default self.navigation.speedOverGround \
  --convert-unit-to knots \
  --sample-time 1000
```

`npm run generate:widget` runs `npx schematics ./tools/schematics/collection.json:create-host2-widget --dry-run=false`.

Flags are kebab-case and map to the camelCase options in `schema.json` (`--register-widget` → `registerWidget`). Boolean options take `--no-` to turn them off (`--no-add-spec`).

### Prompts

In a terminal, the schematics CLI prompts for every option that has an `x-prompt` in `schema.json` and was not given on the command line. Pass `--interactive=false` to use the defaults instead (scripts, CI). `--description`, `--convert-unit-to` and `--sample-time` are never prompted.

### Options

| Option (flag) | Default | Notes |
| ------------- | ------- | ----- |
| `name` | (required) | Kebab-case base name; `widget-` is added to the selector and the file names, not to the folder |
| `title` | `Widget Label` | Widget name in the Add Widget dialog and the default `title` |
| `description` (`--description`) | TODO text | Description in the Add Widget dialog |
| `registerWidget` (`--register-widget`) | (required) | `Core`, `Gauge`, `Component`, `Racing`, or `No` to leave it out of the registry |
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
src/app/widgets/<name>/widget-<name>.definition.ts
src/app/widgets/<name>/widget-<name>.config.ts
src/app/widgets/<name>/widget-<name>.icon.svg
src/app/widgets/<name>/widget-<name>.component.ts
src/app/widgets/<name>/widget-<name>.component.html
src/app/widgets/<name>/widget-<name>.component.scss
src/app/widgets/<name>/widget-<name>.component.spec.ts (unless --no-add-spec)
```

The definition describes the widget and loads its component on first use. The icon is a placeholder. The config is a complete `DEFAULT_CONFIG` with one path key, `signalKPath`, which also gives the config its type, `PATHS` with what the path is, and, for a number, `OPTIONS` with its decimal places (`DECIMAL_PLACES`) in the shared Readout section (`section: 'readout'`). KIP gives the Title, Show Title, colour and Ignore Zones options from their keys. The component follows `.claude/rules/widgets.md`: the path's value from `reading()`, with `[kipStale]` on the element that shows it; `widget-layout` for the title and the space under it, and `widget-fit-text` for the reading; the widget's colour given by name to `widget-layout`, and `zoneColorVar` for the reading with zones. Readings are written with `readingText`; number ones have a `numDecimal` option and show the path's unit after the value.

The spec renders the widget with fake runtime and stream directives and checks the placeholder, the displayed value, the stale mask and, with zones, the zone colour.

Unless `registerWidget` is `No`, the schematic also adds the widget to `src/app/widgets/widget-registry.ts`: its import, and its entry at the end of the list. The Add Widget dialog lists each category in the order of the registry. The schematic stops with an error if it cannot find the list, and refuses to overwrite an existing widget folder. With `No`, add the widget's folder to `NOT_REGISTERED` in `widget-registry.spec.ts`: that test fails for a widget that is in neither.

### After Generation Checklist

- Draw the icon in `widget-<name>.icon.svg` (`docs/widget-styling.md`, Icon).
- Replace the TODO description if `--description` was not given.
- Add paths to `DEFAULT_CONFIG` as needed (one `reading()` for each), and options to both `DEFAULT_CONFIG` and `OPTIONS`, each in a group the widget names (the standard ones only to `DEFAULT_CONFIG`).
- Extend the spec with the widget's own behaviour.

### Use Schematic vs Manual

Use the schematic for a new standard Host2 widget. Create the widget by hand when it needs non-standard runtime or stream wiring, or when it is a piece of the widget kit rather than a widget. Manual widgets follow the same Host2 rules and registration.

### Removing a Generated Widget

1. Delete the folder `src/app/widgets/<name>`.
2. Remove its import and its entry from `src/app/widgets/widget-registry.ts`.

### Testing the Schematic

`npm run test:schematics` runs `tools/schematics/create-host2-widget/test` with Vitest in Node. The test runs the schematic against the real `widget-registry.ts`, so a change to its shape breaks it. CI runs it with the app tests.

### Development Notes

- Template files are EJS. Files that would otherwise be compiled or linted as source (`.ts`) end in `.template`; a rule strips the suffix after generation.
- `utils/registry.js` holds the `widget-registry.ts` edits.
