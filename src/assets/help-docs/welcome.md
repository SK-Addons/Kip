## Touch, Mouse, and Keyboard Navigation
KIP supports multiple input modes for seamless navigation across devices.

| Actions                    | Touch         | Mouse                        | Keyboard Shortcuts                                 |
|----------------------------|--------------|------------------------------|----------------------------------------------------|
| Open Actions sidenav          | Swipe left    | Click, drag left, and release| <kbd>Shift</kbd> + <kbd>Ctrl</kbd> + <kbd>←</kbd> (Left Arrow) |
| Open Notification sidenav     | Swipe right   | Click, drag right, and release| <kbd>Shift</kbd> + <kbd>Ctrl</kbd> + <kbd>→</kbd> (Right Arrow)  |
| Cycle through dashboards   | Swipe up/down | Click, drag up/down, and release| <kbd>Shift</kbd> + <kbd>Ctrl</kbd> + <kbd>↑</kbd>/<kbd>↓</kbd> (Up/Down Arrow) |
| Toggle Fullscreen          | N/A           | N/A                          | <kbd>Shift</kbd> + <kbd>Ctrl</kbd> + <kbd>F</kbd>  |
| Toggle Night mode          | N/A           | N/A                          | <kbd>Shift</kbd> + <kbd>Ctrl</kbd> + <kbd>N</kbd>  |
| Edit the dashboard         | N/A           | N/A                          | <kbd>Shift</kbd> + <kbd>Ctrl</kbd> + <kbd>E</kbd>  |

Swiping left or right opens the sidenavs on a dashboard, and closes an open sidenav anywhere. Other pages, such as Settings or the Data Inspector, keep your swipes for their own fields and lists: close the page first, or use the keyboard shortcut.

> Note that the words Touch and Tap are synonymous with mouse click.

> The shortcuts that edit or change the dashboard work while a dashboard is shown, with no dialog or menu open over it. The others work on every page. In a text field, the arrow keys move the cursor instead.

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
Toggle fullscreen mode on and off with the small Expand/Reduce button in the upper left corner of the Actions menu, or with the keyboard shortcut <kbd>Shift</kbd> + <kbd>Ctrl</kbd> + <kbd>F</kbd>. The button is shown only where the browser can go fullscreen: computers, Android and iPad, not iPhone. Installed as an app, KIP already starts without the browser's bars.

## Keeping the Screen On
KIP stops the screen from dimming and locking:
- while it is in fullscreen mode,
- on mobile devices, when it is opened from the Home Screen (see Mobile App above),
- on iPhone, in Safari, where fullscreen mode does not exist.

To let the device dim and lock the screen as usual, turn off **Keep the screen on** in **Settings > Display > Screen**. Fullscreen mode still keeps the screen on.

**For the best experience**, open KIP from the Home Screen, with Signal K served over HTTPS. The browser then gives KIP its full support: the screen stays on reliably, and KIP takes it back by itself when you return from another app. Over plain HTTP, or in a browser tab, KIP uses workarounds that work on most devices but stay limited.

Good to know:
- Browsers require a tap or click to play sounds and keep the screen on. On mobile devices, a message says so when KIP starts: close it, or tap anywhere in KIP.
- On iPhone and iPad, it needs iOS 16.4 or later in Safari, and iOS 18.4 or later from the Home Screen.
- The device may still let the screen sleep on a low battery or in Low Power Mode.
- If the screen still locks, set the device's own auto-lock to "Never" (iOS: Settings > Display & Brightness > Auto-Lock).

## Night Mode
Save your night vision by letting KIP follow the sun. Enable **Follow the sun** in **Settings > Display > Night mode** (requires the Signal K Derived Data plugin with its sun calculation enabled, and a GPS position on the server). KIP then switches in three steps:

| Sun phase | KIP shows |
|---|---|
| Day | Your chosen theme |
| Sunset, dusk, dawn | Dark, at full brightness |
| Nautical dusk, night, nautical dawn | Night mode, in its look: Red only, or Dark dimmed to its brightness |

Choose the look of night mode in the same section, **Night mode look**: **Red only** (the default) or **Dimmed**, with its **Brightness**. You can also switch manually with the small Moon/Sun button in the upper right corner of the Actions menu. Note that if automatic switching is enabled, brightness will reset to the Signal K mode value.

## Chartplotter Mode
Keep a live Freeboard‑SK chart visible while switching dashboards for an MFD‑style workflow. The chart persists (no reload or flicker), you can choose its side, collapse it per‑dashboard for full data pages, and drag resize the split. Layout auto‑stacks in portrait / narrow screens. See the dedicated Chartplotter Mode help page for setup, performance tips, and troubleshooting.

## Multiple User Profiles and Configuration Sharing
KIP supports multiple user profiles, allowing different roles on board—such as captain, skipper, tactician, navigator, or engineer—to tailor the interface to their needs. Profiles can also be used to tie specific configuration arrangements to use cases or device form factors. See the Configurations help section for details.

## Remote Control Other KIP Displays
Control which dashboard is shown on another KIP instance (for example: a mast display, a TV or pilot‑house screen that is hard to reach, or a device with no local input hardware).

### Typical Use Cases
- Mast display: change dashboards from the cockpit without going forward.
- Salon / TV screen: rotate between navigation and status dashboards easily.
- Headless / no input device: select dashboards when there is no keyboard/mouse or touch is disabled.

### Requirements
- Both devices must be connected to the same Signal K server.
- You must be signed in on both devices (Settings › Connectivity, Session block).
- Both devices need Read/Write access. Without it, Settings does not show Remote Control.
- The target device must allow remote control (Connectivity tab → This device → Enable Remote Control).

### Good Naming Practice
If multiple devices log in with the same Signal K user to share configuration, they inevitably share the same Name of this device. Whilst being confusing, it will still work. To fix this, you must use different Signal K users and set a descriptive name on each configuration (e.g. Mast Display, Helm Port, Nav Station) so you can identify them quickly.

### Setup
1. On the device you want to control (Target KIP)
  - Open: Options → Connectivity → This device.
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
| Remote Control is not in Settings | You need Read/Write access on the controlling device. See who is signed in, and with which access, in Settings › Connectivity. |
| Wrong device switched | Two devices share the same name—rename one. |
| Works, then stops | Network drop or Signal K reconnect in progress—wait a few seconds or reload. |

> **Tips**
>- Keep device names short but meaningful (e.g. Mast, Helm, NavTV).
>- For unattended displays, keep the screen on with fullscreen mode, or open KIP from the Home Screen (see Keeping the Screen On).
>- Combine with Night Mode + per‑profile layouts for role‑specific remote switching.
>- Use different Signal K users if you want fully isolated configurations.

### Privacy / Safety Note
Anyone with access to a logged‑in controlling KIP instance can switch dashboards on enabled targets. Only enable remote management on displays where that is acceptable.
