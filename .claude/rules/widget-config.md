---
paths:
  - "src/app/widget-config/**"
---

# Widget config UI rules

- Widget setup UIs live in `src/app/widget-config/`. Add one only for new config properties or a custom setup UX.
- Use the existing validators and path config conventions (see `paths-options/`, `path-control-config/`).
- Respect `isPathConfigurable` and `pathRequired` from the widget's path config.
- Option changes must reach the widget through `runtime.options()`; the widget reacts, it does not read the form.
- Saved configs from earlier versions must still open: normalize old values instead of rejecting them.
- Electrical setup (`electrical-family-setup/`, `bms-bank-setup/`, `solar-charger-setup/`): also see `.claude/rules/electrical-widgets.md`.
