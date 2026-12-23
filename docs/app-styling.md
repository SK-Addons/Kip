# Styling the app

What to reuse for the app's own pages, bars and dialogs. Widgets have their own page: [widget-styling.md](widget-styling.md).

## Where a style belongs

| Level | Place | What it holds |
| ----- | ----- | ------------- |
| Values | Material system tokens (`--mat-sys-*`), then `src/themes/` and `src/styles.scss` for what Material does not have | Colours, corners, elevation, state layer opacities |
| Shared pieces | `src/styles-common/` | One SCSS partial per subject, as mixins |
| Component | Its own `.scss` file | Its size, spacing and content, and the pieces it uses |

- A style used in one place stays in its component. When a second place needs it, it moves to `src/styles-common/`.
- Use the Material token, or the component's `mat.*-overrides` mixin, before any KIP token; never a hex value. A new KIP token needs a value in each theme.
- Check a change in the three themes: light, dark and night.

## Page margins

The margin around a page's content, under its header, depends on what the user does there:

| Page | Token | Size | Pages |
| ---- | ----- | ---- | ----- |
| To read or fill in: text, forms, settings | `--kip-page-margin` | 24px | Options |
| To work in: a table, tiles, lists that need the room | `--kip-work-page-margin` | 16px | Data Inspector, Remote Control |

## Which shared piece

| I need | I use |
| ------ | ----- |
| Something to click, hold or drag: a dashboard, a large icon button | `_tile.scss` |
| A side bar, its scrolling list, its cards and its full-width keys | `_side-bar.scss` |
| A card in the colour of its alarm state, blinking if needed | `_state-bar.scss` |
| Widgets and containers in edit mode, over gridstack | `_grid-edit.scss` |

Each file's comments say where its mixins go.

## Tiles

A tile's accent colour says what it is, and its line says what happens to it.

| Accent | Token | For |
| ------ | ----- | --- |
| Yellow | `--mat-sys-tertiary` | Dashboards, wherever they are listed |
| Blue | `--mat-sys-primary` | Actions |

| Line | Meaning |
| ---- | ------- |
| Thin | It can be used; in the accent colour under the mouse |
| Thick | It is pressed, held or has the keyboard focus |
| Dashed | Where it will land |

The edit mode of widgets follows the same three lines.

```scss
.dashboard-item {
  @include tile(var(--mat-sys-tertiary));
}
```
