## Emergencies

An emergency is a notification of the highest level: a person overboard, a fire, a vessel in distress. It is always at the top of the sidebar, above the ordinary [notifications](#/help/notifications.md), and its card is made to help you decide and talk on the radio.

> **KIP is an aid, not safety equipment.** It shows only what it receives, and it sends nothing to other vessels or to the authorities. Call for help and answer a distress call with your VHF radio.

## Where They Come From

- **Your boat:** an alarm raised on board, such as a person overboard button.
- **Another vessel:** a distress call received by your VHF radio (DSC).
- **A distress beacon:** the AIS beacon of a person overboard, a life raft (SART) or a vessel (EPIRB). A beacon is listed with the emergencies of your boat: it may be one of your crew.

Distress calls and beacons show only when Signal K is set up for them. Ask the person who configures it, **before you need them**: see [Set Up Zones and Alarms](#/help/zones-setup.md).

KIP names these emergencies: Man overboard, Fire, Flooding, Sinking, Listing, Grounding, Adrift, Collision, Piracy and Abandon ship. For any other, the message takes the place of the name.

## What a Card Shows

**Another vessel:** who, what, for how long, the bearing, the distance and the time to get there. Open the details for the way to turn and what you need on the radio: call sign, MMSI, position, time, type and length.

**Your boat:** what to read out in your first call, in the order of a Mayday: vessel, call sign, MMSI, position, time, type and length. Open the details for the updates: what changes is then large, such as your position, course and speed, or the depth when you are aground.

**A person overboard from your boat, or a beacon:** the bearing, the distance, the way to turn and the time to get there, at once.

Emergencies are written as they are said on the radio: true bearings, nautical miles, knots, and UTC time.

- **The arrow** shows which way to turn from your heading. It is not there when the boat is stopped and has no true heading.
- **ETA** is in a straight line, at your present speed. It does not know about land, shallow water or traffic.
- What KIP does not know is not shown. Check now that your vessel's name, call sign and MMSI are set up.

### Position or Last Known

| Label | What it is |
|---|---|
| **Position** | Where your boat is now |
| **Position**, with an age | Where another vessel or a beacon was when it last sent its position |
| **Last known**, for a person overboard | Where the vessel was when it raised the alarm. **It is not where the person is now:** they drift. |
| **Last known**, with an age | Where a vessel or a beacon was when it was last heard. KIP keeps it for about an hour. **It may have drifted since.** |

A person overboard with an AIS beacon shows the position of the beacon, which follows the person as long as it is heard.

## Buttons

| Button | What it does |
|---|---|
| **Stop alarm** | Stops the sound on every device on board. The emergency is not over: its card stays at the top until it ends. **It sends nothing to the other vessel.** |
| **Clear** | Ends the emergency for the whole boat, after you confirm. Only on some cards: the others end when the emergency does. |

An emergency has no **Silence** button. A stopped alarm can sound again if the emergency ends and comes back.

## Will It Sound?

An emergency sounds on every page of KIP, for your boat and for the others, unless it was set up without a sound. It stays silent on a device where:
- **Sound off** is on, at the bottom of the sidebar,
- **Mute emergency sounds** is on in **Options › Alerts & Sounds**,
- **Disable emergencies** is on, in the same place: the emergency does not show either,
- nobody has touched KIP since it started: browsers then block the sounds.

The settings of the ordinary notifications do not act on emergencies: with the notifications disabled, an emergency still shows and sounds.

Test it on each device you rely on.

**If Signal K restarts during an emergency,** it can forget one that was raised by hand or by an app, such as a person overboard. A device that connects after that does not show it: raise it again.
