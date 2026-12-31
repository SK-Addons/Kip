---
paths:
  - "src/app/kip-ui/**"
  - "src/app/core/ui/**"
  - "src/app/widget-kit/options/**"
  - "src/app/widgets/*/*-option/**"
  - "src/styles/**"
  - "src/styles.scss"
---

# KIP interface rules

- Read `docs/app-styling.md` before you style a page, a bar or a dialog. Material tokens first; check the light, dark and night themes.
- Choose each part of a page in its table "Which Material 3 pattern". Before you hand a page over, check its styles against that table: the pattern of each part, a token for each colour, text and corner, `states.item` for what is clicked (never `:active` alone), `text.type()` for each text.
- Dialogs open through `DialogService`.
- Mark the main field of a page, a dialog or a panel with `cdkFocusInitial`: it takes the focus when it opens, but not after a touch, as a tablet would show its keyboard. Do not set `autoFocus`, nor focus a field yourself. Focus of pages and panels: `docs/architecture.md`, Keyboard focus.
