## Harness the Power of Data State Notifications

Stay informed about your vessel’s data with Signal K’s state notifications. For example, Signal K can flag certain sensor readings—such as depth or temperature—when they reach critical levels. KIP can then visually or audibly alert you. For instance, if the depth drops to 3 meters or less, KIP can highlight this with a warning sound or visual cue. This powerful feature combines **Zones Configuration** and **Notification Methods** in Signal K.


## Zones & Notification Configuration

**Zones** are value ranges defined as metadata for each data path. Learn more at the [Signal K Metadata documentation](https://signalk.org/specification/1.7.0/doc/data_model_metadata.html).  
To configure metadata in Signal K, visit the [Data Browser server page](/../../admin/#/databrowser) and enable the **Meta Data** switch. Here, you can add or edit **methods** and **zones** for any path you want to monitor.

> **Note:** Zone values use base units (e.g., wind speed in meters per second). Define your zone ranges using the base unit for each path. KIP will automatically convert and display these values according to your widget’s unit settings.

For more details on path units, see the [Keys Reference (Vessel)](https://signalk.org/specification/1.7.0/doc/vesselsBranch.html) and [Keys Reference (Other)](https://signalk.org/specification/1.7.0/doc/otherBranches.html).

As path values move between zone ranges, Signal K generates a notification sent to KIP. Each notification includes a state (severity), optional presentation methods (visual and/or sound), and an optional message.


### Zone State and Method Guidance

- The **Nominal** and **Emergency** zones are special-purpose zones and should not be used.
- You do **not** need to configure a **Normal** zone; it is the default when no other zone matches.
- A zone calls you only when the **method** of its state is set in the metadata (for example **alarmMethod** for an Alarm zone). Without it, the zone only colors the widgets: no notification and no sound.
- KIP displays a notification in the Notifications menu for all zone states that include the **visual** method, except for the **Normal** and **Nominal** zones. Excluding the **visual** method for a zone does not prevent supporting widgets from displaying zones. This can be achieved by configuring individual widgets to ignore zones settings.
- KIP emits audio prompts for all zone states that include the **sound** method, except for the **Normal** and **Nominal** zones.
- KIP uses predefined, state specific sound files.
- You can turn off the sound of each notification state in **Options › Notifications & Sounds**, under **Notification sounds**; this applies to all notifications and paths.

>**Tips:**
>1. You don’t need zones for every path.
>2. You don’t need to configure every zone for a given path. Only configure what is really needed. For example, if all you want is to be alerted at 20% State Of Charge, just add one zone with the Alarm state and method. No need for Warn and Alert zones in this case.
>3. Don't set the method of a state, or leave **visual** off, if you don't want a zone state in the Notifications menu.
>4. Keep your zone setup simple—too many Notifications can become overwhelming.


### Taking Action on Notifications

Each notification card has three buttons. Signal K server decides which ones you can use, so a button is greyed out when the action is not available:
- **Silence** stops the sound. The notification stays in the list. An **Emergency** cannot be silenced.
- **Acknowledge** tells Signal K you have seen it: the sound stops and the notification leaves the list. An **Emergency** stays in the list, marked with the time you acknowledged it.
- **Clear** returns the notification to **Normal**. It is available only for notifications raised through Signal K's Notifications API (by an app or plugin), not for those coming from a sensor or a zone: those clear themselves when the data returns to a normal range.

Silence and Acknowledge last until the notification gets worse (for example from Warn to Alarm); then it sounds again. For a notification raised by an app, any change of level resets them.

When a notification shows where it comes from on the boat (for example *Engine Room*), the place appears after its message. **Since** says when it was raised, or when it reached its present state.

**Other vessels:** their notifications show in the list too, but without a sound, and the notification button does not count them. Only an **Emergency**, such as a person overboard, sounds and counts like yours.

**Important:**
- The buttons need Signal K server 2.21.1 or later with its notification management on (the default). Otherwise they stay greyed out; the **Mute** button still works.
- If your Signal K server has security enabled, your user needs write permission on notifications to use the buttons. With read-only access they are greyed out; **Mute** still works, as it acts on this device only.
- Signal K and KIP do **not** persist data through power cycles. If a device is off when Signal K starts, no value or notification will be present until the device is powered on and sends data.


## Displaying Zones and Notifications

- **Notifications Menu:**  
  The Notifications Menu lists all active notifications, including details such as path, severity, and message. You can silence, acknowledge or clear notifications directly from this menu. At the bottom of the Notifications menu, you will find a Mute button. This button mutes the notification volume. It does not Silence the notifications. It is meant as a quick noise cancelling button to spare your ears until you resolve the issue(s) but has no effect on the notifications.
  
  By default, the Notifications menu is hidden; when a notification arrives, a prominent button appears in the lower-right corner to alert you of changes in notifications. Tap or click this button to open the menu, or swipe right to access it at any time. When notifications are disabled in Options, the Notifications menu does not open.

- **Zones State Panel:**

  The Zones State Panel widget is the fastest way to keep tabs on many “is something wrong?” values at once. Instead of hunting through the Notifications menu, you get an always-visible, color-coded status board where each row/control reflects the current Signal K **zone severity** and message for a path.

  #### When it’s most useful
  - **Engine room / systems dashboard:** coolant temp, oil pressure, alternator temp, battery state-of-charge, inverter load.
  - **Grounding / shallow-water watch:** depth warnings that stand out immediately when they cross your configured thresholds.
  - **Reefer / liveaboard monitoring:** fridge/freezer temperatures, cabin humidity, tank levels—quickly catch drift before it becomes a problem.
  - **“Pre-start checklist” panel:** confirm critical sensors are nominal before departing (GPS fix, wind sensor alive, charging online).

  #### Why it helps
  - **At-a-glance awareness:** zone colors make severity obvious, even from across the cockpit.
  - **Less notification fatigue:** you can choose to avoid spamming the Notifications menu while still getting clear, persistent visual state in the dashboard.
  - **Leverages your existing zone work:** once zones are defined in Signal K metadata, you can reuse them across widgets.

  #### Quick setup
  1. In Signal K **Data Browser**, enable **Meta Data** and add **zones** (and optional **methods/messages**) for the paths you care about.
  2. In KIP, add a **Zones State Panel** widget to a systems dashboard.
  3. In its options, open the **Controls** tab and add a control for each path you want to monitor.
  4. Optionally hide the widget label (useful for compact “status strip” dashboards).

  > **Tip:** If you want the Zones State Panel to be your primary “status board”, consider leaving the **visual** method off for non-critical zones to keep the Notifications menu focused on the items you truly need to acknowledge.

- **Individual Widgets:**  
  Widgets such as **Numeric**, **Simple Linear**, **Linear**, **Radial**, and **Steel Style** visually highlight relevant data ranges according to their configured zones and integrate notification states into their display. **Compass** has no zone ranges on its dial, but colors its value by zone state when the value is shown. You can configure each widget to ignore zones if desired.


## KIP Notification Configuration Override

In **Options › Notifications & Sounds**, you can choose which notification states show and which play a sound.

> **Note:** turned off, **Play sounds** silences every KIP sound: notification alarms, messages, connection chimes and widget beeps. Turned off, **System sounds** silences only the messages, the connection chimes (a falling pair of notes when KIP loses its connection to Signal K, a rising pair when it is back) and the widget beeps (such as the race timer countdown): notification alarms still sound.
