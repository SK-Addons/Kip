---
paths:
  - "src/app/kip-ui/**"
  - "src/app/core/ui/**"
  - "src/themes/**"
  - "src/styles-common/**"
  - "src/styles.scss"
---

# KIP interface rules

- Read `docs/app-styling.md` before you style a page, a bar or a dialog. Material tokens first; check the light, dark and night themes.
- Dialogs open through `DialogService`, messages through `ToastService`. `ToastService.show()` says what each severity means.
- When a page opens, no field takes the focus: a tablet would show its keyboard. A dialog may give it to a field (`cdkFocusInitial`). Focus of pages and panels: `docs/architecture.md`, Keyboard focus.
