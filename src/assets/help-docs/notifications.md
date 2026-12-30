## Notifications

A notification tells you that something on board needs attention: a hot engine, a low battery, shallow water. KIP shows it, sounds it when it has a sound, and removes it when the problem ends.

The most severe level, Emergency, works differently: see [Emergencies](#/help/emergencies.md). For the list, the sort and the sound of this device, see [The Notifications Sidebar](#/help/notifications-sidebar.md).

## Levels

From the most to the least severe:

| Level | Meaning |
|---|---|
| **Emergency** | Life or the boat is in danger |
| **Alarm** | Act now |
| **Warn** | Needs attention soon |
| **Alert** | Good to know |
| **Normal**, **Nominal** | All is well. Hidden, unless you show them in the options. They never sound |

The level, the message and the sound are chosen in Signal K. If one is wrong, or comes back too often, tell the person who configures it: see [Set Up Zones and Alarms](#/help/zones-setup.md).

## What a Card Shows

- **Small card:** the message, how long it has lasted, and where it is on board or which vessel it is about, when Signal K gives it.
- **Large card**, with the arrows: also the present value over its zones, in the unit you chose in KIP, and when it was triggered or acknowledged. For another vessel, what its AIS sends: bearing, distance, course, speed, call sign and more.

KIP leaves out what it does not know.

## Buttons

These act on the whole boat: every device on board follows.

| Button | What it does |
|---|---|
| **Silence** | Stops the sound. The notification still waits for somebody to acknowledge it. |
| **Acknowledge** (or **Ack**) | Says that somebody takes care of it, and stops the sound. The card stays until the problem ends. |
| **Clear** | Ends the notification. Only on some cards: most notifications end by themselves, when the problem does. |
| **Silence all** | Silences all the notifications of your boat, but not the emergencies. |

A notification you silenced or acknowledged can sound again if it gets worse, or if the problem ends and comes back.

**Other vessels:** their notifications are in the list, without sound. Only their emergencies sound.

## Troubleshooting

| Problem | What to check |
|---|---|
| The buttons are greyed out | You need write access to use them. See who is signed in, and with which access, in **Options › Connection**. **Sound off** and **Snooze** always work. |
| A card has no button but the arrows | It cannot be silenced or acknowledged from KIP. It ends when the problem does. |
| A widget changes color, but there is no notification | Colors and notifications are set separately. See [Zones and Highlights](#/help/zones.md). |
| A notification shows but does not sound | The sound is off or snoozed on this device, **Play sounds** or its level is turned off in **Options › Notifications & Sounds**, or it was set up without a sound. |
| Nothing shows after Signal K restarts | Notifications do not survive a restart. Those of the sensors come back with their data. One raised by hand or by an app, such as a person overboard, may not: raise it again. |
