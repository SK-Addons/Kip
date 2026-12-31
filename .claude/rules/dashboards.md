---
paths:
  - "src/app/core/dashboard/**"
  - "src/app/kip-ui/dashboard/**"
  - "src/app/kip-ui/widget-dialogs/**"
  - "src/app/widget-kit/host/**"
  - "src/app/widgets/group/**"
---

# Dashboard rules

- The widget menu and options open through `WidgetEditService`: it checks edit mode and keeps a second one from opening.
- A widget's selector and UUID are in the saved dashboards: they never change.
- What moves a widget or a dashboard tile sets `DragStateService.isDragging`. `GestureDirective` recognizes nothing meanwhile, so gesture handlers need no check of their own.
