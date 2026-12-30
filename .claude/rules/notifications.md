---
paths:
  - "src/app/core/notifications/**"
  - "src/app/kip-ui/menus/menu-notifications/**"
  - "src/app/kip-ui/menus/notification-badge/**"
  - "src/app/kip-ui/pages/options/notifications/**"
---

# Notifications and emergencies rules

`src/app/core/notifications/notifications-scenarios.md` is the reference: what KIP keeps, sounds and shows, the cards, their order and buttons (`NT-1`…`NT-9`), and their styles.

- Read it before you change what a notification or an emergency does, says or looks like.
- Code follows the file. When a change would contradict a rule, stop and ask: does the rule change, or the code?
- New behaviour starts as a rule, agreed with the maintainer, before code.
- A rule and its tests change together, the end-to-end ones in `e2e/tests/notifications/` too. Tests name the rule they cover (`NT-6`).
- What the user sees changes: update its help page, in `src/assets/help-docs/`: `notifications-sidebar.md`, `notifications.md` or `emergencies.md` for the user on board, `zones-setup.md` for the one who configures Signal K. Keep the two readers apart.

## Where a change goes

| To change | Edit |
| --- | --- |
| What is kept, counted or sounded | `NotificationsService` |
| What each setting disables or mutes | `notification-settings.ts` (pure functions) |
| What KIP works out for an emergency: position, bearing, distance, way to turn, ETA | `emergency.ts` (pure functions), `EmergenciesService` (the live data) |
| The order of the cards | `notification-order.ts` |
| What a card shows | `emergency-view.ts`, `notification-facts.ts`, `vessel-facts.ts` |
| Which buttons a card has | `notification-buttons.ts` |
| What the floating button shows | `badge-view.ts` |

- These view files are pure functions: the rule goes there, with its test, and the component only draws the result.
- `NotificationsService` never waits for a calculation: the alarm sounds first. What changes with the live data goes in `EmergenciesService`.
- The zone colours of the widgets come from `DataService`, not from `NotificationsService`, whose `notifications` are empty when the user disables them.
- The emergencies are a matter of safety: only their own settings turn them off. No setting of the notifications or of the sounds acts on them.

## Actions

- Notifications arrive on the WebSocket. Act on them through `NotificationActionsService`, which sends the request by `value.id` and shows a refusal, and never change the local copy: the server sends the change back. No `id`: no action.
- Enable an action from `value.status` (`notificationActions()`), and only when the session can write (`canWrite`).
- No V1 PUT on `notifications.*`.
