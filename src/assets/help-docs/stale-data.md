## Stale Data

When a sensor stops sending, the last value it sent can stay on screen as if it were current: the engine is off but the tachometer still shows 1,800 rpm, or the GPS is unplugged but the position keeps its last fix. KIP shows you when data is no longer current, so you never read an old value as a live one.

KIP relies on Signal K for this. Signal K server watches every path of your boat and knows how often each one updates; when one goes silent for too long, it marks its data stale, and KIP reacts.

## What You See

- **A stale value is cleared**: most widgets show `--` in its place, as a chartplotter or an instrument display does.
- **A whole widget out of date** gets a soft red veil and a short message: **No data**, with the time of its last update and how long ago that was (for example *Last update 10:02 · 14 min ago*). The widget comes back by itself as soon as data arrives again.
- **When KIP loses its connection** to Signal K, a pale grey veil covers the whole dashboard and a message says KIP is reconnecting. When it reconnects, Signal K sends the latest data at once and the veil goes away.

<img src="assets/help-docs/img/stale-data-veil.svg" alt="A widget with live data next to a widget whose data is stale: a soft red veil with No data, Last update 10:02, 14 min ago" title="Live and stale widgets" width="100%">

A widget that shows several readings (an engine, a battery bank) only gets the veil when all its readings are stale. When only some are, those readings show `--` and the others stay live.

The veil does not get in your way: you can still edit the dashboard, move the widget or open its options.

## Turn It On in Signal K

Stale data detection is part of Signal K server 2.31 or newer; 2.38 or newer is recommended. It is off until you turn it on:

1. Open the Signal K admin page, then **Server → Settings**.
2. Turn on **Enforce Data Timeouts** and save.

Without it, KIP still shows when it loses its connection, but a silent sensor keeps its last value.

## Set the Delay for a Path

By default, Signal K marks a path stale after **75 seconds** without an update. To change it for one path:

1. Open the Signal K [Data Browser](/../../admin/#/databrowser) and turn on **Meta Data**.
2. On the path, set **timeout** in seconds: a short delay for a fast sensor (for example 5 for the wind), a longer one for a slow one (for example 900 for a tank level read every 10 minutes), `0` to never mark it stale, or `auto` to let Signal K learn it from how often the path updates.

Some data is never marked stale because it only changes now and then: notifications, the anchor and route, the autopilot settings, the navigation state (moored, anchored, sailing), and KIP's own remote control data.

> **Other vessels (AIS):** Signal K checks your own boat's data only. For the boats around you, the KIP plugin keeps watch: a vessel that stops transmitting is shown as **lost** after 6 minutes, then removed after 9 minutes, so old targets don't linger on the radar or in your data. Aids to navigation get more time (lost after 15 minutes, removed after an hour); search and rescue, aircraft and base stations less (30 seconds, then 3 minutes). See the AIS Radar help for how lost targets look.

> **Upgrading from KIP 4:** the widget option *Enable Widget Data TTL* is gone. If you used it, turn on Enforce Data Timeouts in Signal K and set a timeout on the paths that need a short delay. Your widgets keep all their other settings.
