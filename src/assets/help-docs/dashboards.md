## Managing Dashboards
Dashboards let you group widgets by task—navigation, engines, energy, weather, racing, night watch, and more. This guide covers creating, organizing, and editing dashboards, plus an overview of available widget types.


## Dashboard Pages Panel
Open the Actions menu and select Settings.

Here you can:
- Add a new dashboard (+ button)
- Reorder dashboards (drag with touch or mouse)
- Rename and pick an icon (double tap or double click)
- Duplicate a dashboard (long press or long click → Duplicate)
- Delete a dashboard (long press or long click → Delete)

Choose icons that reflect each dashboard’s purpose (e.g. compass for navigation, droplet for tanks, bolt for power). Icons appear wherever dashboards are listed.

### Gesture / Action Summary
| Action         | Touch / Mobile         | Mouse / Desktop         |
|---------------|-----------------------|------------------------|
| Add dashboard | Tap (+)               | Click (+)              |
| Reorder       | Drag tile              | Drag tile              |
| Rename/Icon   | Double tap             | Double click           |
| Duplicate     | Long press → Duplicate | Long click → Duplicate |
| Delete        | Long press → Delete    | Long click → Delete    |


## Editing Dashboard Layouts
1. Navigate to the dashboard you want to change (swipe or use dashboard selector).
2. Open the Actions menu.
3. Tap the Unlock/Lock button at the bottom to toggle edit mode.

In edit mode, widgets are tinted and outlined, and their controls (buttons, switches, sliders, embedded pages) do not respond. The Chartplotter panel stays usable.

### What You Can Do in Edit Mode
- Add a widget (long press empty space → Add Widget): find it with **Search**, or tap a category to show only its widgets (tap it again to show them all), then choose it, and its options show in the same window, on the **Data** tab, where its paths are chosen. **Add** adds it, configured; **Cancel** adds nothing, and the back arrow returns to the list. **Add** with an error opens the tab of the first one, on its field. A widget with nothing to set is added at once. A widget that needs a Signal K plugin shows it on its card, with its state; until the plugin is on, the card says why it cannot be added, and an administrator turns the plugin on with **Turn on** on the card, or opens the Signal K App Store with **Install** when it is not installed
- Group related widgets in a **Container**: drag widgets in and out of it. A container has the same cells as the dashboard, so widgets keep their size. Its title uses the first row; turn off **Show Title** in its options to use that row for widgets. A widget that does not fit goes back to its place: make the container larger first
- Move a widget: drag it. On a touch screen, hold it until its outline lights up, then drag. A dashed frame shows where it will go
- Show the controls of a widget or a container: point at it with the mouse. On a touch screen, tap it: only the one tapped last shows its controls
- Resize a widget: drag one of the round handles in its corners: all four with a mouse, top left and bottom right on a touch screen. On a touch screen, hold the handle until it lights up, then drag. A small widget has no room for the handles: tap or click it, and they show around it
- Move a container: drag its title, or its move control (a tab at its top, or a circle in its title row). Resize it by the thick lines in its corners: all four with a mouse, top right and bottom left on a touch screen. Its title and its move control also open its options (double tap/double click) and its menu (long press)
- Configure a widget (double tap/double click). **Display** starts with **Appearance** (title, colour, Ignore Zones) and ends with **Units**, the display format of each path chosen; the widget's own sections and tabs come between. **Data**, the last tab, holds its paths: choose a path from the list, narrow the list to one kind of data, such as Speed, with the filter before the field, and set its source and sample time. **Automatic** is the source that Signal K chooses; when it has no priority between several, the field says so, and you can set one in Signal K or choose a source here. Paths that the widget can do without and that have no data now are not asked for: a line names them, and **Show** lets you choose others. What they show appears when their data comes. A section with a checkbox in its title hides its options while it is off; they keep their values
- Duplicate a widget (long press → Duplicate)
- Copy a widget (long press → Copy), then long press an empty area of a dashboard or a container to paste it there
- Delete a widget (long press → Delete, then confirm)
- Duplicate, copy, cut or delete a container with all its widgets: long press its title or an empty area inside it. An empty area also offers **Add Widget**, and **Paste** when a widget is copied
- Save changes (Check button) or discard (X button) in the lower right

### Editing with the Keyboard
Everything above can also be done with the keyboard, from the first widget, which has the focus when edit mode starts: see [Editing a Dashboard with the Keyboard](#/help/welcome.md).

>**Tip:** If you can’t add a widget, free up space by resizing or moving existing ones first.

## Quick Trend Charts on Locked Dashboards
When a dashboard is locked (normal viewing mode), you can open a trend chart of a widget's recent data without entering edit mode:

- **Desktop / mouse:** right-click on the widget
- **Touch device:** two-finger tap on the widget

KIP reads the data from the History API. To turn these charts off, or choose where their data comes from, go to **Options › Display › Widgets**, **Quick trend charts**.


## Workflow: From Idea to Dashboard
1. Define the purpose (e.g. “Night Nav” = heading, COG, SOG, depth, wind, batteries, minimal brightness)
2. Create or duplicate a dashboard similar to what you want
3. Enter edit mode and add required widgets
4. Configure each widget’s data paths (keep sample times reasonable to reduce churn)
5. Arrange and size for readability at your viewing distance
6. Exit edit mode and test switching at real brightness/environment


## Widget Gallery (Overview)
KIP widgets turn Signal K data into readable visuals and controls. Available widget types:

- **Numeric** – Displays numeric data in a clear and concise format, with options to show min/max values and a background minichart for trends.
- **Text** – Displays text data with customizable color formatting.
- **Date & Time** – Shows date and time with custom formatting and timezone correction.
- **Position** – Displays latitude and longitude for location tracking and navigation.
- **Static Label** – Add customizable labels to organize and clarify your dashboard layout.
- **Container** – A titled frame that keeps related widgets together. Moving the container moves all its widgets.
- **Zones State Panel**: Monitor the health/state of path data. Each panel control displays path data severity and status messages (driven by Signal K metadata zones).
- **Switch Panel** – Group of toggle switches, indicator lights, and press buttons for digital switching and operations. See [Digital Switching and PUT Path Setup](#/help/putcontrols.md).
- **Slider** – Range slider for adjusting values (e.g. lighting intensity). See [Digital Switching and PUT Path Setup](#/help/putcontrols.md).
- **Multi State Switch** - Lists all available device/path operating modes/states (e.g., On, Off, Charge Only, Invert Only), highlights the current state, and lets you select a new state to send to the device and see the result. See [Digital Switching and PUT Path Setup](#/help/putcontrols.md).
- **Compact Linear** – Simple horizontal linear gauge with a large value label and modern look.
- **Linear** – Horizontal or vertical linear gauge with zone highlighting.
- **Radial** – Radial gauge with configurable dials and zone highlighting.
- **Compass** – Rotating compass gauge with multiple cardinal indicator options.
- **Clinometer** – Dual-scale heel angle indicator for trim tuning and sea-state monitoring.
- **Pitch & Heel** – Pitch and heel on arc scales around a small sailboat that moves with the boat, with live readings and the range of motion of the last minute.
- **Classic Steel** – Traditional steel-look linear & radial gauges with range sizes and zone highlights.
- **Windsteer** – Combines wind, wind sectors, heading, COG, and waypoint info for wind steering.
- **Wind Trends** – Real-time True Wind trends with dual axes for direction and speed, live values, and averages.
- **Battery Monitor** - Display batteries or whole banks state State of Charge, remaining capacity, remaining time, voltage, current, power flow, and temperature.
- **Solar Charger**- Track solar generation and charging performance at a glance with live panel output, battery-side metrics, and clear charger and relay status indicators.
- **AC/DC Charger**- Monitor charging performance at a glance with a compact AC/DC Charger Widget. View single or multiple chargers with charge mode, voltage, current, power and temperature. Chargers are discovered automatically.
- **Freeboard-SK** – Adds the Freeboard-SK chart plotter as a widget with automatic sign-in.
- **Autopilot Head** – Typical autopilot controls for compatible Signal K Autopilot devices.
- **Realtime Data Chart** – Visualizes data on a real-time chart with the value, its moving average or both, and min/max.
- **AIS Radar**: Display AIS targets with range rings, interactive target details, and quick zoom and filtering controls. See [AIS Radar Widget](#/help/ais-radar.md).
- **Embed Webpage Viewer** – Embeds external web apps (Grafana, Node-RED, etc.) into your dashboard.
- **Racesteer** – Race steering display fusing polar performance data with live conditions for optimal tactics.
- **Racer - Start Line Insight** – Set and adjust start line ends, see distance, favored end, and line bias; integrates with Freeboard SK.
- **Racer - Start Timer** – Advanced racing countdown timer with OCS status and auto dashboard switching.
- **Countdown Timer** – Simple race start countdown timer with start, pause, sync, and reset options.

### Need a Widget Not Listed Here?

- Check the community first: someone may already have a reusable setup or branch.
- If you are a developer, see [Contributing Widgets](#/help/contributing-widgets.md) for the contribution path.
- If you only need external visuals, consider [The Embed Page Viewer](#/help/embedwidget.md) for web dashboards.

## Performance & Layout Tips
- Favor clarity over cramming: leave space around high‑priority values
- Group related widgets (navigation, energy, engines, environment)
- Use consistent units per dashboard (e.g. all speeds in knots, all temps in °C or °F—don’t mix)
- Choose the size of the widget titles in Options › Display › Widgets. Small, Medium and Large give all the titles the same size; Proportional follows the size of each widget. Titles inside round gauges keep their own size. If a title ends with “…”, make the widget wider or shorten its title
- For night dashboards, choose the night mode look in Options › Display › Night mode: Red only, or Dimmed and its brightness
- Duplicate a working layout before making major changes (easy rollback)
- Keep sampling intervals modest (1000 ms+) unless fast reaction is essential
- Know your device’s hardware limits and adjust widget count per dashboard accordingly
- Avoid embedding too many external webpages—each adds load


## Troubleshooting
| Issue                  | Possible Cause                        | Fix                                                                 |
|------------------------|---------------------------------------|---------------------------------------------------------------------|
| Data shows “—” or blank| Path missing/not configured/null value | Open the widget's options, **Data** tab: check the path exists and updates. Use Data Inspector and Signal K Data Browser to view raw data from the server. |
| Wrong units            | Default display format used            | Open the widget's options, **Display** tab, **Units**: choose the display format. |
| A wrong value, with "No unit in Signal K" under its path in **Units** | Signal K gives the path no unit, and its value is not an SI one | Set the unit of the path in Signal K, or choose **No unit** to see the value as it comes. |
| Slow dashboard switching| Excessive data sampling/too many widgets| Increase sample times; remove unused widgets. Split widgets into separate dashboards. Optimize system resource usage. |
| Embedded page blank    | Cross‑origin blocked                   | See "Embed Page Viewer" help section.                               |
| Quick trend chart not opening on locked dashboard | Dashboard is still in edit mode, or interaction did not register as right-click / two-finger tap | Lock the dashboard first, then retry with a right-click (desktop) or two-finger tap (touch). |


## Next Steps
See also:
- Remote Control (switch dashboards on unattended displays)
- Night Mode (automatic theme + brightness)
- Contact / Issues (report widget feature ideas)

Refine incrementally—small improvements keep dashboards readable and reliable.
