## Set Up Zones and Alarms in Signal K

This page is for the person who configures Signal K. To learn what KIP shows once it is done, see [Zones and Highlights](#/help/zones.md), [Notifications Sidebar](#/help/notifications-sidebar.md), [Notifications](#/help/notifications.md) and [Emergencies](#/help/emergencies.md).

## One Setup, Two Results

Signal K keeps the zones and the methods of a path together, in its metadata. KIP uses them for two different things:

- **Zones color the widgets.** A zone is a range of values with a state, such as Warn from 95 to 100 °C.
- **Methods call the crew.** A method says what happens when the value enters a zone of that state: show a notification, sound, or both.

| What you set | On the widgets | In the notifications sidebar |
|---|---|---|
| A zone: its range and its **state** | Colors the range and the value | Nothing by itself. With a method, the state becomes the level of the notification |
| The **message** of a zone | Shows in the Zones State Panel | The title of the notification |
| The **method** of a state: **visual** | No effect | A notification shows, and counts on the floating button |
| The **method** of a state: **sound** | No effect | The alarm sounds. Use it with **visual**: alone, it sounds without a card |
| No method for a state | No effect: the colors stay | No notification, no sound |

So a zone without a method only colors, and a method without a zone does nothing.

## The States

A method is set once per state and per path, not per zone: two Warn zones on the same path share **warnMethod**.

| State | Its method | Use it for |
|---|---|---|
| **Nominal** | nominalMethod | A special-purpose state. Avoid it |
| **Normal** | normalMethod | Nothing to set: it applies when no other zone matches |
| **Alert** | alertMethod | Good to know |
| **Warn** | warnMethod | Needs attention soon |
| **Alarm** | alarmMethod | Act now |
| **Emergency** | emergencyMethod | Life or the boat is in danger. Avoid it for a sensor: KIP then shows an [emergency](#/help/emergencies.md), above everything else, not an ordinary notification |

Normal and Nominal have no color in KIP, and never show a notification or sound, whatever their method.

## Example: Coolant Temperature

| Set in Signal K | Value |
|---|---|
| Zone 1 | From 368.15 to 373.15 K (95 to 100 °C), state **Warn** |
| Zone 2 | From 373.15 K (100 °C), state **Alarm**, message "Engine too hot" |
| warnMethod | None |
| alarmMethod | **visual** and **sound** |

| Coolant | Widgets | Notifications sidebar |
|---|---|---|
| 85 °C | Normal color | Nothing |
| 97 °C | Warn color | Nothing: Warn has no method |
| 102 °C | Alarm color | "Engine too hot", with a sound |

## How To

1. Open the [Data Browser](/../../admin/#/databrowser) of Signal K and turn on **Meta Data**.
2. Find the path, and add its **zones**: the limits, the state and a message.
3. Add the **method** of each state that must call the crew.
4. Check the result in KIP: the colors on a widget, then the notification and its sound.

> **Zones use base units,** whatever you chose in KIP: kelvin, meters per second, pascals, and a ratio from 0 to 1 for a percentage. KIP converts them for display. The units of each path are in the Signal K reference: [vessel](https://signalk.org/specification/1.7.0/doc/vesselsBranch.html) and [other](https://signalk.org/specification/1.7.0/doc/otherBranches.html) paths. More on zones and methods: [Signal K metadata](https://signalk.org/specification/1.7.0/doc/data_model_metadata.html).

**Tips**
- Set only the zones you need. To be called when the battery is at 20 %, one Alarm zone and its method are enough.
- Leave out the method of what is only good to see: too many notifications, and nobody reads them.
- Write a message that says what is wrong. Without one, Signal K writes its own, with the limit in base units.

## Alarms That Do Not Come From a Zone

A device, a plugin or an app can raise a notification itself. It chooses its level, its message and its method: change them there, not in the metadata of the path.

**For the emergencies**
- **Your vessel:** fill in its name, call sign, MMSI, type and length in Signal K. KIP shows them, ready to read out on the radio.
- **Distress calls of other vessels (DSC)** and **AIS distress beacons:** a Signal K plugin must raise them as emergencies, such as *signalk-dsc* for DSC calls. Without one, KIP shows nothing.

## What Each Device Can Change

In **Options › Alerts & Sounds**, each KIP can show or sound **less** than Signal K asks, never more: see [Notifications Sidebar](#/help/notifications-sidebar.md). Each widget can also ignore the zones, in its options.

## Troubleshooting

| Problem | What to check |
|---|---|
| The widgets are colored, but there is no notification | The state of that zone has no method. |
| A notification shows, but nobody hears it | The method has no **sound**. If it has, look at the sound options of the device. |
| There is a notification, but no color | The widget ignores zones, or the notification is about another path than the one it shows. |
| The colors change at the wrong value | The limits are not in base units. |
| The buttons of the cards are greyed out | The user has no write access in Signal K. |
