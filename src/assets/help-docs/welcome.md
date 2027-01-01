## Touch, Mouse, and Keyboard Navigation
KIP supports multiple input modes for seamless navigation across devices.

| Actions                    | Touch         | Mouse                        | Keyboard Shortcuts                                 |
|----------------------------|--------------|------------------------------|----------------------------------------------------|
| Open Actions sidenav          | Swipe left    | Click, drag left, and release| <kbd>←</kbd> |
| Open Notification sidenav     | Swipe right   | Click, drag right, and release| <kbd>→</kbd>  |
| Cycle through dashboards   | Swipe up/down | Click, drag up/down, and release| <kbd>↑</kbd> / <kbd>↓</kbd> |
| Toggle Fullscreen          | N/A           | N/A                          | <kbd>F</kbd>  |
| Toggle Night mode          | N/A           | N/A                          | <kbd>N</kbd>  |
| Edit the dashboard         | N/A           | N/A                          | <kbd>E</kbd>  |
| Close what is open: a dialog, a menu, a sidenav, then the page | Close button | Close button | <kbd>Esc</kbd> |
| Go back to Settings from a page, such as Options | Back arrow in the header | Back arrow in the header | <kbd>←</kbd> |

Swiping left or right opens the sidenavs on a dashboard, and closes an open sidenav anywhere. Other pages, such as Settings or the Data Inspector, keep your swipes for their own fields and lists: close the page first.

> Note that the words Touch and Tap are synonymous with mouse click.

### Editing a Dashboard with the Keyboard
These keys work once the dashboard is in edit mode (<kbd>E</kbd>). The first widget has the focus: a thick outline shows it once you use the keyboard.

| Key | Action |
|-----|--------|
| <kbd>Tab</kbd> / <kbd>Shift</kbd> + <kbd>Tab</kbd> | Next / previous widget. After the last one, the X (discard) and Check (save) buttons |
| <kbd>Enter</kbd> | Open the options of the widget |
| <kbd>Space</kbd> | Open its menu: duplicate, copy, cut or delete. The menu of a container also adds or pastes a widget in it |
| <kbd>←</kbd> <kbd>→</kbd> <kbd>↑</kbd> <kbd>↓</kbd> | Move the widget by one cell. It goes past the widgets in its way |
| <kbd>Shift</kbd> + arrows | Resize the widget by one cell, from its right or bottom side |
| <kbd>A</kbd> | Add a widget near the one that has the focus. When a widget is copied, a menu offers to paste it |
| <kbd>E</kbd> | Save the changes and leave edit mode |
| <kbd>Esc</kbd> | Discard the changes and leave edit mode |

To move a widget in or out of a container, cut it, then paste it there. For everything edit mode can do, see [Dashboards](#/help/dashboards.md).

### Where the Shortcuts Work
- Before version 5, the shortcuts needed <kbd>Ctrl</kbd> + <kbd>Shift</kbd>. One key is now enough.
- The arrows and <kbd>E</kbd> work on a dashboard, with no dialog or menu open over it. In edit mode, they do what the table above says. On the other pages, only <kbd>←</kbd> does something: it goes back. <kbd>F</kbd> and <kbd>N</kbd> work on every page.
- In a text field or a list of choices, the keys write or choose as usual. A control that uses the arrows, such as a slider, keeps them.
- Over a page inside a dashboard, such as the chart, the keys go to that page. Add <kbd>Ctrl</kbd> + <kbd>Shift</kbd> to the arrows, <kbd>E</kbd>, <kbd>F</kbd> or <kbd>N</kbd> to reach KIP from there, or from a text field for <kbd>F</kbd> and <kbd>N</kbd>. The browser keeps some of these combinations for itself, such as <kbd>Ctrl</kbd> + <kbd>Shift</kbd> + <kbd>N</kbd> in Chrome on Windows and Linux.
- To use the letters only with <kbd>Ctrl</kbd> + <kbd>Shift</kbd>, turn off **Single-letter shortcuts** in **Options › Display › Keyboard**: useful when you dictate to your device.

### Moving Around with the Keyboard
- <kbd>Tab</kbd> goes to the next button, field or item, and <kbd>Shift</kbd> + <kbd>Tab</kbd> to the one before.
- <kbd>Enter</kbd> or <kbd>Space</kbd> uses the button or item that has the focus.
- With a keyboard or a mouse, the Data Inspector and Add Widget open on their search: start typing. After a touch, the keyboard of the screen stays closed until you tap a field.

## General Layout
<img src="assets/help-docs/img/general-layout.png" alt="Sidebar Menus" title="Sidebar Menus" width="100%">

1. Actions menu
2. *Fullscreen toggle button
3. **Night Mode toggle button
4. Settings button
5. Select dashboard buttons
6. Unlock dashboard edit mode
7. Notifications menu
8. Notification message
9. Silence notification
10. Acknowledge and Clear notification
11. Mute audio toggle button

*Only visible if mode is supported

**Only if visible if automatic day and night is not enabled. See <Home / Settings / Display>.

## Loading KIP on Phones, Tablets, Raspberry Pi, and Computers
Simply navigate to `http://<Signal K Server URL>:<port>/@mxtommy/kip/` to load KIP and enjoy its features remotely on any device.

## Mobile App
Run KIP in full screen, without browser controls, just like a regular mobile app. This feature is supported on most mobile operating systems. Each browser has its own way of handling Progressive Web App (PWA) installations.

**iOS and iPadOS (Safari)**
1. Press the "Share" button.
2. Select "Add to Home Screen" from the action popup list.
3. Tap "Add" in the top right corner to finish installation.
KIP is now installed and available on your home screen.

**Android (Chrome)**
1. Press the "three dot" icon in the upper right to open the menu.
2. Select "Add to Home screen", then "Install" (or "Install app").
3. Confirm with "Install".
KIP is now installed and available on your home screen.

> When Signal K is served over plain HTTP, Android may only add a shortcut that opens KIP in a browser tab. Serving Signal K over HTTPS gives the full app.

## Fullscreen
Toggle fullscreen mode on and off with the small Expand/Reduce button in the upper left corner of the Actions menu, or with the <kbd>F</kbd> key. The button is shown only where the browser can go fullscreen: computers, Android and iPad, not iPhone. It is hidden when KIP already fills the screen: installed as an app on Android, on a kiosk, or after <kbd>F11</kbd> on Windows and Linux.

## Keeping the Screen On
KIP stops the screen from dimming and locking:
- while it is in fullscreen mode,
- when it is opened as an app (see Mobile App above),
- on a kiosk, or after <kbd>F11</kbd> on Windows and Linux,
- on iPhone, in Safari, where fullscreen mode does not exist.

To let the device dim and lock the screen as usual, turn off **Keep the screen on** in **Options › Display › Screen**. Fullscreen mode still keeps the screen on.

**For the best experience**, open KIP from the Home Screen, with Signal K served over HTTPS. The browser then gives KIP its full support: the screen stays on reliably, and KIP takes it back by itself when you return from another app. Over plain HTTP, or in a browser tab, KIP uses workarounds that work on most devices but stay limited.

Good to know:
- Alarms may not sound while the screen is off or KIP is in the background. Keep KIP on screen when you rely on its alarms.
- Most browsers require a tap or click to play sounds and keep the screen on. When something is blocked, a message says so: tap or click anywhere in KIP.
- On iPhone and iPad, it needs iOS 16.4 or later in Safari, and iOS 18.4 or later from the Home Screen.
- The device may still let the screen sleep on a low battery or in Low Power Mode.
- If the screen still locks, set the device's own auto-lock to "Never" (iOS: Settings > Display & Brightness > Auto-Lock).

## Night Mode
Save your night vision by letting KIP follow the sun. Enable **Follow the sun** in **Options › Display › Night mode** (requires the Signal K Derived Data plugin with its sun calculation enabled, and a GPS position on the server). KIP then switches in three steps:

| Sun phase | KIP shows |
|---|---|
| Day | Your chosen theme |
| Sunset, dusk, dawn | Dark, at full brightness |
| Nautical dusk, night, nautical dawn | Night mode, in its look: Red only, or Dark dimmed to its brightness |

Choose the look of night mode in the same section, **Night mode look**: **Red only** (the default) or **Dimmed**, with its **Brightness**. You can also switch manually with the small Moon/Sun button in the upper right corner of the Actions menu. Note that if automatic switching is enabled, brightness will reset to the Signal K mode value.

## Chartplotter Mode
Keep a live Freeboard‑SK chart visible while switching dashboards for an MFD‑style workflow. The chart persists (no reload or flicker), you can choose its side, collapse it per‑dashboard for full data pages, and drag resize the split. Layout auto‑stacks in portrait / narrow screens. See the dedicated Chartplotter Mode help page for setup, performance tips, and troubleshooting.

## Profiles, Templates and Configuration Sharing
Keep several profiles of dashboards and settings, and switch between them: for a role on board (captain, skipper, tactician, navigator, engineer), a use case or a device. Signed in, your profiles follow you on every device. An admin can prepare templates that anyone starts a new profile from, and the default template newcomers get. See the Login & Configurations help section for details.

## Remote Control Other KIP Devices
Control which dashboard is shown on another KIP instance (for example: a mast display, a TV or pilot‑house screen that is hard to reach, or a device with no local input hardware).

### Typical Use Cases
- Mast display: change dashboards from the cockpit without going forward.
- Salon / TV screen: rotate between navigation and status dashboards easily.
- Headless / no input device: select dashboards when there is no keyboard/mouse or touch is disabled.

### Requirements
- Both devices must be connected to the same Signal K server.
- You must be signed in on both devices (Options › Connection, Sign-in section).
- Both devices need Read/Write access. Without it, Settings does not show Remote Control.
- The target device must allow remote control (Connection tab → This device → Enable Remote Control).

### Good Naming Practice
Each device has its own name, kept on the device itself, even when several devices sign in with the same Signal K user. Give each one a name you recognize at a glance (e.g. Mast, Helm Port, Nav Station).

### Setup
1. On the device you want to control (Target KIP)
  - Open: Options › Connection › This device.
  - Set: Name of this device (this is what will appear in the controller list).
  - Enable: Enable Remote Control.
2. On the controlling device
  - Open: Actions menu → Settings → Remote Control.
  - Select the target device by its name.
  - Click / tap a dashboard tile to activate it on the target device.

### Using Remote Control
- The currently active dashboard on the target device is highlighted.
- Switching is usually instantaneous; brief delays can indicate network latency.
- You can leave the Remote Control panel open to “page” through dashboards live.

### Troubleshooting
| Problem | What to Check |
|---------|----------------|
| Target device not listed | Is remote control enabled there? Is its Name of this device set? Both on same Signal K server? |
| No highlight / not switching | Confirm target device stays online (no sleep / browser closed). Refresh controller panel. |
| Remote Control is not in Settings | You need Read/Write access on the controlling device. See who is signed in, and with which access, in Options › Connection. |
| Wrong device switched | Two devices share the same name—rename one. |
| Works, then stops | Network drop or Signal K reconnect in progress—wait a few seconds or reload. |

> **Tips**
>- Keep device names short but meaningful (e.g. Mast, Helm, NavTV).
>- For unattended displays, keep the screen on with fullscreen mode, or open KIP from the Home Screen (see Keeping the Screen On).
>- Combine with Night Mode + per‑profile layouts for role‑specific remote switching.
>- Use different Signal K users if you want fully isolated configurations.

### Privacy / Safety Note
Anyone with access to a logged‑in controlling KIP instance can switch dashboards on enabled targets. Only enable remote management on displays where that is acceptable.
