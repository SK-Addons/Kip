## Zones and Highlights

Zones are the ranges that say whether a value is good or bad: a depth under 3 meters, a coolant above 95 °C. KIP colors your widgets with them, so you see a problem at a glance.

- **On a gauge**, the ranges are drawn on the scale, and the value takes the color of the range it is in.
- **On a number**, the value takes the color of its range.

The color says how serious it is, from Alert to Warn, Alarm and Emergency.

> **A color is not an alarm.** A value can change color without a notification or a sound: that is chosen separately, for each value, by the person who configures Signal K. Silencing or acknowledging a [notification](#/help/notifications.md) does not change the colors either: they follow the value.

The zones are set in Signal K, not in KIP: see [Set Up Zones and Alarms](#/help/zones-setup.md).

## Widgets That Show Zones

**Numeric**, **Simple Linear**, **Linear**, **Radial** and **Classic Steel** highlight the ranges or the value. **Compass** colors its value when it is shown. **Data Chart** shows them once you turn off **Ignore Zones configuration** in its options: it colors its value, its main line where it crosses a zone, and the zones behind it, as far as its scale shows them; turn off **Show Zone Bands** or **Color Main Series by Zone** for a plainer chart. The widgets of the engines, tanks and electrical devices color their readings. **Windsteer** colors the values in its corners; the **Corner Readouts** tab of its options has **Ignore Zones configuration** for each corner.

To keep a widget in its own colors, turn on **Ignore Zones configuration** in its options.

## Zones State Panel

The Zones State Panel widget is a status board: one line per value you choose, with its color and its message. It is the fastest way to keep an eye on many values at once.

### When it’s most useful
- **Engine room / systems dashboard:** coolant temp, oil pressure, alternator temp, battery state-of-charge, inverter load.
- **Grounding / shallow-water watch:** depth warnings that stand out immediately when they cross your configured thresholds.
- **Reefer / liveaboard monitoring:** fridge/freezer temperatures, cabin humidity, tank levels—quickly catch drift before it becomes a problem.
- **“Pre-start checklist” panel:** confirm critical sensors are nominal before departing (GPS fix, wind sensor alive, charging online).

### Why it helps
- **At-a-glance awareness:** zone colors make severity obvious, even from across the cockpit.
- **Less notification fatigue:** values that call nobody still show their state here.

### Quick setup
1. Add a **Zones State Panel** widget to a dashboard.
2. In its options, open the **Controls** tab and add a control for each value to watch. Only values with zones in Signal K change state.
3. Optionally hide the widget label, for a compact status strip.

The panel is empty while **Disable notifications** is on in **Options › Alerts & Sounds**. The colors of the other widgets stay.
