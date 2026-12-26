---
paths:
  - "src/app/core/platform/**"
  - "src/app/core/input/**"
  - "src/app/core/ui/sidebars*"
  - "src/app/widget-kit/embedded-page/**"
---

# Platform and input rules

- Each browser feature has one owner; go through it instead of calling the browser:
  - page shown or hidden: `AppLifecycleService`
  - fullscreen and keeping the screen on: `ScreenService` (its helper: `ScreenWakeLock`)
  - every sound: `SoundService`
  - what waits for the user's first touch: `UserActivationService`
  - vibration: `vibrate()` (`platform/vibration.util.ts`); the feedback of a hold before a drag: `signalDragHold()`, through `DragHoldDirective` beside `cdkDrag`
- A rule that holds whatever asks for an action goes in the service that owns the state. One that depends on the gesture, key or button goes in the binding. The parts and their tests: `docs/architecture.md`, Input and actions.
- A new shortcut is a line in the table of `ShortcutsService`, with its scope.
