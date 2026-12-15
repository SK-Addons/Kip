---
paths:
  - "src/app/widget-config/**"
---

# Widget config UI rules

- Widget setup UIs live in `src/app/widget-config/`. Add one only for new config properties or a custom setup UX.
- The options dialog shows a control only when its key exists in the widget's config. A new option needs its key in the widget's `DEFAULT_CONFIG` and its control in the dialog.
- Use the existing validators and path config conventions (see `paths-options/`, `path-control-config/`).
- Respect `isPathConfigurable` and `pathRequired` from the widget's path config.
- Option changes must reach the widget through `runtime.options()`; the widget reacts, it does not read the form.
- Saved configs from earlier versions must still open: normalize old values instead of rejecting them.
- Device setup (electrical, engine, tanks): also see `.claude/rules/device-widgets.md`.
