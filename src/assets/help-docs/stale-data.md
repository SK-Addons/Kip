## Stale Data

When a sensor stops sending, the last value it sent can stay on screen as if it were current: the engine is off but the tachometer still shows 1,800 rpm, or the GPS is unplugged but the position keeps its last fix. KIP shows you when data is no longer current, so you never read an old value as a live one.

KIP relies on Signal K for this. Signal K server watches every path of your boat and knows how often each one updates; when one goes silent for too long, it marks its data stale, and KIP reacts.

## What You See

- **A stale value is cleared**: most widgets show `--` in its place, as a chartplotter or an instrument display does.
- **A whole widget out of date** fades, with a red line along its left edge and, at its bottom, a short message: **No data**, with how long ago it last had data (for example *No data · 14 min ago*). The widget comes back by itself as soon as data arrives again.
- **When KIP loses its connection** to Signal K, a pale grey veil covers the whole dashboard and a message says KIP is reconnecting. When it reconnects, Signal K sends the latest data at once and the veil goes away.

<img src="assets/help-docs/img/stale-data-widget.svg" alt="A widget with live data next to a widget whose data is stale: faded, with a red line along its left edge and No data, 14 min ago at its bottom" title="Live and stale widgets" width="100%">

A widget that shows several readings (an engine, a battery bank) only fades as a whole when all its readings are stale. When only some are, the others stay live and the stale ones show `--`. In the Engine, Tanks, Battery Monitor, Charger, Solar Charger, Inverter, AC Power and Alternator widgets, a stale reading keeps its last value instead, faded, with a red line beside it; when all the readings of one engine, tank, battery or other device are stale, it fades as a whole. The Numeric, Simple Linear, Text, Date & Time, Position, Compass, Linear, Radial, Classic Steel and Heel gauge widgets keep their last value too; Position fades as soon as its latitude or its longitude is stale. On Wind Trends, the wind speed and its direction fade each on its own. On Pitch & Heel, each number fades on its own, and the drawing as soon as one of the two is stale. A faded value is hard to read on purpose: do not rely on it.

On the Windsteer, Racesteer and Autopilot widgets, a stale marker or number leaves the dial, so you never steer by an old direction among live ones. The readouts around the dial of Windsteer and Racesteer keep their last value, faded.

The AIS Radar widget fades when your own position is stale: the other boats are placed around it, so their distances and bearings are no longer right. In course-up, it also fades when both your course and your heading are stale, and keeps the way it was turned. Its buttons stay readable.

The Racer Start Line widget keeps its last distance, times and line bias, faded, and hides OCS: an old distance does not say that you are still over the line. The Racer Start Timer widget fades only when a running countdown stops coming.

A switch, slider or mode switch keeps its last known state, and still works: a tap on a stale switch asks for the opposite of that state.

A widget with controls (autopilot, switches, slider, racing start line and timer) fades only a little, so you can still read its buttons. In the Engine widget, a lit alarm lamp always stays visible.

A stale widget still works as usual: you can still edit the dashboard, move the widget or open its options.

## Turn It On in Signal K

Stale data detection is part of Signal K server 2.31 or newer; 2.38 or newer is recommended. It is off until you turn it on:

1. Open the Signal K admin page, then **Server → Settings**.
2. Turn on **Enforce Data Timeouts** and save.

Without it, KIP still shows when it loses its connection, but a silent sensor keeps its last value.

## Set the Delay for a Path

By default, Signal K marks a path stale after **75 seconds** without an update. To change it for one path:

1. Open the Signal K [Data Browser](/../../admin/#/databrowser) and turn on **Meta Data**.
2. On the path, set **timeout** in seconds: a short delay for a fast sensor (for example 5 for the wind), a longer one for a slow one (for example 900 for a tank level read every 10 minutes), `0` to never mark it stale, or `auto` to let Signal K learn it from how often the path updates.

To check your delays, open KIP's [Data Inspector](#/help/datainspector.md): a stale source keeps its last value there, faded, with a red line beside it.

Some data is never marked stale because it only changes now and then: notifications, the anchor and route, the autopilot settings, the navigation state (moored, anchored, sailing), and KIP's own remote control data.

> **Other vessels (AIS):** Signal K checks your own boat's data only. For the boats around you, the KIP plugin keeps watch: a vessel that stops transmitting is shown as **lost** after 6 minutes, then removed after 9 minutes, so old targets don't linger on the radar or in your data. Aids to navigation get more time (lost after 15 minutes, removed after an hour); search and rescue, aircraft and base stations less (30 seconds, then 3 minutes). A vessel or a beacon with an active emergency stays, shown as lost, for about an hour. See the AIS Radar help for how lost targets look.

> **Upgrading from KIP 4:** the widget option *Enable Widget Data TTL* is gone. If you used it, turn on Enforce Data Timeouts in Signal K and set a timeout on the paths that need a short delay. Your widgets keep all their other settings.
