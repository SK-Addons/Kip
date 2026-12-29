## Host2 Widget Schematic

The `create-host2-widget` schematic scaffolds a Host2 widget that shows one Signal K path as a single reading, and adds it to the widget registry.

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
| `name` | (required) | Kebab-case base name, at least 3 characters, starting with a letter; `widget-` is added to the selector and the file names, not to the folder. Choose it with care: saved dashboards hold the selector, which never changes |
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

- **Definition:** the widget's name, description, icon and category, and how to load its component.
- **Config:** `DEFAULT_CONFIG`, the default of everything the user sets, with one path, `signalKPath`; `PATHS`, what that path is; for a number, `OPTIONS`, with its decimal places.
- **Icon:** a placeholder.
- **Component:** the reading of the path under the title, as large as it fits, with its unit, its stale mask and, with zones, its zone colour.
- **Spec:** the placeholder, the value, the stale mask and, with zones, the zone colour, with fake config and data.

The schematic also adds the widget to `src/app/widgets/widget-registry.ts`: its import, and its entry at the end of the list. With `registerWidget` at `No`, it does not: add the widget's folder to `NOT_REGISTERED` in `widget-registry.spec.ts`, because that test fails for a widget that is in neither. The schematic stops with an error if it cannot find the list or if the widget exists.

### After Generation Checklist

1. **Definition:** replace the TODO description if `--description` was not given. Add what applies: the sizes, where the standard ones do not suit; the plugins the widget needs; `hasControls: true` when the user acts through it (buttons, switches); `automaticHistory: false` when the KIP plugin must not record its paths. `WidgetDefinition` (`src/app/core/widget/widget-definition.ts`) describes each one.
2. **Paths:** for each path the user sets, its default in `DEFAULT_CONFIG` and its description in `PATHS`, under the same key. A path that the code sets is in `PATHS` only. Read each one with `reading()`.
3. **Options:** for each option, its default in `DEFAULT_CONFIG` and its control in `OPTIONS`, in a group. `title`, `showTitle`, `color`, `ignoreZones` and `filterSelfPaths` are in `DEFAULT_CONFIG` only: KIP gives their controls.
4. **Icon:** draw it in `widget-<name>.icon.svg` (`docs/widget-styling.md`, Icon).
5. **Registry:** move the entry to its place. The Add Widget dialog lists each category in the order of the registry.
6. **Spec:** add tests of the widget's own behaviour.
7. **Help:** add the widget to the lists of widgets in `README.md` and `src/assets/help-docs/dashboards.md`.
8. **Check:** `npm run lint`, `npm test` and `npm run build:dev` pass. With `npm run dev`, look at the widget at several sizes, at its options once saved, and in the light, dark and night themes.

### Use Schematic vs Manual

Use the schematic for a new standard Host2 widget. Create the widget by hand when it needs non-standard runtime or stream wiring, or when it is a piece of the widget kit rather than a widget. Manual widgets follow the same Host2 rules and registration.

### Removing a Generated Widget

1. Delete the folder `src/app/widgets/<name>`.
2. Remove its import and its entry from `src/app/widgets/widget-registry.ts`, or its folder from `NOT_REGISTERED` in `widget-registry.spec.ts`.
3. Remove it from the lists of widgets in `README.md` and `src/assets/help-docs/dashboards.md`.

### Testing the Schematic

`npm run test:schematics` runs `tools/schematics/create-host2-widget/test` with Vitest in Node. The test runs the schematic against the real `widget-registry.ts`, so a change to its shape breaks it. CI runs it with the app tests.

### Development Notes

- Template files are EJS. Files that would otherwise be compiled or linted as source (`.ts`) end in `.template`; a rule strips the suffix after generation.
- `utils/registry.js` holds the `widget-registry.ts` edits.
