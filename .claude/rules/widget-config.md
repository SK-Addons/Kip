---
paths:
  - "src/app/widget-config/**"
  - "src/app/widget-kit/options/**"
  - "src/app/kip-ui/widget-options/**"
  - "src/app/core/widget/widget-options.ts"
---

# Widget options rules

How the options work: `docs/architecture.md`, "Folders".

## Options declared by the widget

- An option is an entry of `OPTIONS` in the widget's `.config.ts`, with a value for its key in `DEFAULT_CONFIG`. The dialog names no widget: nothing to add there.
- A new kind of option: its type in `core/widget/widget-options.ts`, its control (and its rules, if any) in a folder of `widget-kit/options/`, its line in `option-kinds.ts`. A number input takes `kipNumberField`.
- Items the user adds (`kind: 'list'`) hold everything of their own, path included, in one object. Do not add a second array or map matched by id.
- An option that another one makes useless is disabled (`enabledWhen`). One that has no meaning for the type the user chose is not shown (`shownWhen`). Both keep its value.

## Dialog of the other widgets (`widget-config/`)

- The options dialog shows a control only when its key exists in the widget's config. A new option needs its key in the widget's `DEFAULT_CONFIG` and its control in the dialog.
- Use the existing validators and path config conventions (see `paths-options/`, `path-control-config/`).

## Both

- Respect `isPathConfigurable` and `pathRequired` from the widget's path config.
- Option changes must reach the widget through `runtime.options()`; the widget reacts, it does not read the form.
- Saved configs from earlier versions must still open: normalize old values instead of rejecting them.
- Device setup (electrical, engine, tanks): also see `.claude/rules/device-widgets.md`.
