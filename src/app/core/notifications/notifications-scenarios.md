# Notifications scenarios

What KIP does with the notifications of Signal K: which ones it keeps, sounds and shows, and how the user handles
them in the notifications panel. Code in `core/notifications/` (the service, the alarm sound, the actions) and
`kip-ui/menus/` (`menu-alerts/`, the panel; `alerts-badge/`, the button that opens it) follows this file.
Who may act on a notification is `core/session/session-scenarios.md`. Each rule has an id (`NT-2`) that its test names.

> Status tags: **[ok]** implemented; what is not names its task.

To place a card or an idea: which family (NT-1), which vessel, which step (NT-2)? The rest follows.

## 1. Words

| Word | Meaning |
|------|---------|
| Level | The `state` of a notification: `emergency`, `alarm`, `warn`, `alert`; `normal` and `nominal` say that all is well, and never show |
| Emergency | A notification at the `emergency` level, whatever its path |
| Type | What an emergency is. Ten are defined by Signal K: Man overboard, Fire, Flooding, Sinking, Listing, Grounding, Adrift, Collision, Piracy, Abandon ship |
| Notification | In the rules below, any other level |
| Beacon | An AIS distress beacon, by its MMSI: a man overboard (`972…`), a SART (`970…`) or an EPIRB (`974…`). Its vessel is not known. Listed with our boat's emergencies |
| Our boat, other vessel | The notification's context: `self`, or another one (AIS, DSC) |
| Panel | The notifications side bar, narrow (400px) or wide (720px, or what the screen leaves). A phone held upright has one width: the whole screen |
| Time | How long a notification has been at its present level |

## 2. What arrives: the notifications service

- **One notification per vessel and path.** They arrive on the WebSocket, those of other vessels too when this device receives
  them: when it no longer does, KIP forgets theirs. One without a
  level or a method is ignored, but for an acknowledged one (below), and for the end of a present one: `normal` or `nominal`
  ends it, method or not. **[ok]**
- **A zone calls the user only when its level has a method in the path's metadata** (`alarmMethod` for an alarm zone, and so
  on, `emergencyMethod` too). Without it, the zone only colours the gauges: no card, no count, no sound. Signal K
  gives `visual` to such a zone, so KIP reads the metadata. What a device, the server or a plugin raises has no such
  metadata: its own `method` decides. **[ok]**
- **What the method says:** `visual`, it shows in the panel and counts; `sound`, it sounds. With `sound` alone, it sounds
  without a card. **[ok]**
- **The state of a value is not an alert.** `DataService` takes it from every notification of our boat, with or without a
  method, for the colours of the gauges, and never stops. **[ok]**
- **The settings** (Options › Alerts & Sounds) have one section per subject, and none acts on another one. Everything
  is on until the user turns it off. **[ok]**

  | Setting | What it turns off | What it leaves |
  |---|---|---|
  | Disable emergencies | The cards, the floating button and the sound of the emergencies, ours and the others' | The notifications, and all the widgets |
  | Mute emergency sounds | Their sound | Their cards, and the floating button |
  | Disable notifications | The cards, the floating button and the sound of every other level. A widget that reads the notifications too: the lamps of the Engine widget go out, and the Zones State Panel empties, whatever the level | The emergencies in the panel, on the floating button and by their sound |
  | Mute the sound of Alert, Warn, Alarm | The sound of that level | Its cards |
  | Mute sound effects | KIP's own sounds: messages, connection chimes, widget beeps | Every alarm |

  An emergency is a matter of safety: only its own settings turn it off. `NotificationsService` keeps what arrives whatever
  the settings: turned on again, what is still active shows and sounds at once. **[ok]**
- **The time of a notification** is `createdAt` when it has one, else when it came to its level. A later message of the
  same level keeps it. **[ok]** One that rises to a higher level starts again from there, `createdAt` or not. **[ok]**
- **An acknowledged notification** (`status.acknowledged`): somebody takes care of it, and it is not over. It stays, and
  counts, at every level, until the problem ends. **[ok]** Signal K empties its method, but for an emergency, which keeps
  `visual`: so KIP follows the status here, not the method. A zone without a method in the metadata stays out. Signal K
  takes the acknowledgement back when the level rises, or when the problem ends and returns. **[ok]**
- **Actions** go through `NotificationsApiClientService`, by the notification's id. The server says which ones it allows
  (`value.status`), and the change comes back on the WebSocket. Nothing silenced can sound again on request. **[ok]**
- **What a notification brings.** Its type and time are always there, its position nearly always. The place on board and
  the message are rare, or repeat the type. A DSC call gives the vessel, its position and the type, nothing else. The
  heel, the depth, the drift and the wind come from our sensors, not from the notification.

## 3. What KIP adds to an emergency [ok]

A notification says little: its type, its time, often a position. KIP works out the rest from the live data, in one place,
`EmergenciesService` (`core/notifications/`), for the panel.

It is apart from `NotificationsService`, which only keeps what arrived and sounds it: a bearing changes each second, a
notification does not, and the alarm must never wait for a calculation. The calculations are pure functions; the boat's
and the other vessels' data come from `DataService` and `AisProcessingService`, which already reads them for the radar.

| What | From | Not shown when |
|---|---|---|
| Target position | Man overboard: see "Man overboard" below. Other vessel or beacon: its position in the AIS data, where Signal K puts the one of a DSC call too | None is known |
| Bearing | Our position to the target's, true | A position is missing |
| Distance | The same | The same |
| Way to turn, its side | The bearing less our heading: `headingTrue`, else the course over ground while the boat moves | No heading and the boat is stopped: a wrong arrow is worse than none |
| ETA | The distance at our present speed over ground, in a straight line | The boat is stopped, or there is no speed |
| Heel, depth, wind | Our sensors: the depth below the surface, else below the transducer; the true wind | The boat does not have it |
| Course and speed, drift | Our course and speed over ground | There is no GPS |
| Our name, call sign, MMSI, type, length | Our vessel's data in Signal K | It is not filled in |
| Their name, call sign, MMSI, type, length | Their AIS data; a DSC call alone gives the MMSI | It was not received |

The bearing, the distance, the way to turn, the ETA and the position written in the box are always those of one target: a
beacon's own position for a beacon, the vessel's for a vessel.

**A vessel or a beacon that goes silent** (AIS status `lost`) keeps its position, its bearing and its distance. The
position is then written "Last known", with its age. KIP's plugin does not remove it while the emergency lasts, as it does
any other after 9 minutes; after about an hour without news, Signal K and the app forget it all the same. A man overboard keeps
the position of the call instead (below).

A value of our boat that Signal K timed out counts as missing. The boat is stopped under 0.5 knot over ground.

**Man overboard.** What it says depends on who speaks:

| Who speaks | It says | Position | The person's vessel |
|---|---|---|---|
| Our boat (a button, through Signal K) or another (a DSC call) | I lost someone | Where that vessel was then. It does not move after | That vessel |
| An AIS beacon (MMSI in `972…`), with a plugin that raises it | I am here | The beacon's, live by AIS | Not known |

KIP keeps the position of a call when it arrives: the vessel's next reports then replace it in Signal K. For our boat, it is
the one in the notification, else ours when it arrived. For another vessel, it is the one with the nearest time, a minute from the call at most. When none is, or when KIP cannot know the time of the
call (it was already there when KIP connected, without `createdAt`), there is no position, no bearing and no distance: a later position under "Last known" would send the search to the
wrong place.

**A SART or an EPIRB** can be raised in the same place, `notifications.mob`. It is a beacon, live by AIS, but not a man
overboard: it is an emergency of no known type, and its message is the title (NT-3).

A beacon is listed with our boat's emergencies, with its detail at once: it may be one of the crew, and its short range
makes us one of the nearest.

The first line of the card says who speaks, and the box describes it. A vessel's position is written "Last known", so that
nobody takes it for the person's present one, or for the boat's; a beacon's is "Position" while it is heard, with the beacon's MMSI.

## 4. Rules of the panel

### NT-1 Two families, never mixed [ok]

- **Emergency:** the user takes charge of it: they commit to it, talk on the radio, and follow steps (NT-2, NT-3). It is
  always first, never hidden under another, and stays once acknowledged.
- **Notification:** the engine is hot, and the user knows it: nothing to take charge of. It follows its state in Signal K,
  with the standard buttons (NT-4, NT-6).
- **Stopping the alarm is not taking charge,** and sends nothing to the other vessel.

### NT-2 An emergency has three steps [ok, but for Assist: #1432]

| | 1. Know | 2. Decide | 3. Assist |
|---|---|---|---|
| Aim | Take stock of the emergencies around us | See the detail, and talk about it on the radio | Carry out the rescue |
| Other vessel | Narrow panel | With Details: the wide panel, on that card; on a phone, the card opens in place and can close | With Assist |
| Beacon | Skipped | At once, narrow or wide | With Assist |
| Our boat | Skipped | At once: the first call when narrow; with Details, the updates | None: the alarm is stopped or cleared |

**The Assist step is not part of this panel yet:** #1432. Until then no card has its button, and the emergency stops at
Decide.

Assisting is always a deliberate action, for one emergency at a time. It is the word said on the radio (IMO phrases: "I am
proceeding to your assistance").

### NT-3 Each step shows what serves its aim [ok, but for Assist: #1432]

- **Know:** who, what, for how long, bearing, distance and ETA, with the age of the position they come from. The essentials, to take in several emergencies at a
  glance, and judge whether going there is reasonable.
- **Decide:** the detail, enough to talk on the radio before committing: the same, with what helps to act (the way to turn,
  the ETA), and what is said in a call, in the order of a Mayday: vessel, call sign, MMSI, position,
  time; for another vessel, its type and length.
- **Decide, on our boat:** what to tell the authorities, or those who come to help. KIP gives no advice on what to do: it
  does not know enough. A man overboard keeps its bearing and distance first.
  - Narrow, for the first call: everything to read, in order: vessel, call sign, MMSI, position, time, type and length,
    then the place and the message when the alarm gives them.
    Over them, large, the measurement of the table below when the type has one, without its zones.
  - Wide, for the updates when they call back: what changes is large (table below); what does not (vessel, call sign,
    MMSI, time, type and length) is in the box.

| Our emergency | Large, live | Smaller |
|---|---|---|
| Fire, Sinking, Collision, Piracy, Abandon ship | Position, course, speed | |
| Flooding | Position, course, speed | Heel |
| Listing | Position, heel | Course, speed |
| Grounding | Position, depth | |
| Adrift | Position, drift, its direction | Wind |
| Another type, whose path has a number | Position, that value over its zones | |
| Another type | Position, course, speed | |

- **Assist:** a fixed mode with this emergency only: the others are out of sight. Its content is still open.
- **Large:** a measurement KIP is sure of, else the type. Never what is rare, as the place or the message: smaller, when
  they are there.
- **An emergency of no known type** has its message in the place of the type, and is otherwise the same. It may be a VHF
  distress call that does not say why, an EPIRB, a weather warning, or a zone the user set to `emergency`.
- **Bearing and distance:** always for another vessel or a beacon; for our boat, only for a man overboard. The table above is
  not for a beacon, even one raised for our boat.

### NT-4 A notification says, then adds [ok]

One card in two sizes. NT-2 and NT-3 do not apply to it.

- **Where it comes from changes nothing:** a zone, NMEA 2000, the server or a plugin, the card is the same. KIP fills it
  with what it finds (table below), and keeps no list of paths, devices or plugins. KIP shows what
  Signal K gives, by its standard, and corrects no level and no text. Without a method, it does not show, unless it is
  acknowledged (section 2).
- **An NMEA 2000 alert** (PGN 126983) is raised by Signal K itself, with the text and the `location` the device wrote. Its
  other fields are codes: they are not shown. At the level `emergency`, it is an emergency of no known type (NT-3).
- **Normal and nominal** are not alerts: they say that all is well, and have no card.
- **Small, in the narrow panel:** only what the notification gives. Its message, how long, and its place under the time;
  then the vessel when it is not ours, else the position when there is no place.
- **Large, in the wide panel:** the same title and duration, then two sides. A phone has no wide panel: its card opens in
  place, one side under the other. One card is open at a time, emergencies included: opening one closes the other, and
  the one that was touched stays under the finger. Details stays at the end of the buttons, open or not.
  - Right, over the buttons, the alarm itself: a box, as on an emergency, the same for all. Triggered (the time),
    Method (once acknowledged: "Ack at" and its time), Location when it is given, Path without `notifications.`. The level is not written: the card's colour and
    icon say it, and the icon's label for the screen readers.
  - Left, its content:

| Shown | When |
|---|---|
| A number, in the middle of its side, with its zones at the bottom | The notification's path has a number now: always so for a zone, which compares numbers only |
| On or Off, in the same place | It has a boolean |
| A text, in the same place, in Headline Small | It has a text |
| The fields of an object, in a small table, eight at most | It has an object |
| The vessel, in a small table without a box | The notification is another vessel's |
| Its data, in the same table | It has a position, or `data` |
| Nothing | Else |

- **The message** is Signal K's, automatic or not, unchanged. The server writes the automatic ones in SI units (#1430).
- **The value** is in the unit chosen in KIP. The name Signal K gives its path (`displayName`) is over it only when the
  message does not say it already. The small card, without the value, then has this name under the message. The path
  itself is only in the box of the alarm, in the large card; without a message nor a name, it is also the title.
- **The zones are not a gauge:** a thin bar with small numbers, at both ends and at each change of zone, to place the
  value. Two numbers that would touch: the limit that was crossed stays. No zones: no bar. Its
  ends are the scale Signal K gives the path (`displayScale`), else a little beyond the limits.
- **Another vessel** has its name under the icon, in Title Large, larger than the message, with its AIS class after it
  ("Class B"), dim. Without a name, its MMSI takes the place. Under it, its AIS data, which `AisProcessingService` already
  keeps for the radar: always in this order, and a line only for what was received.

  | Line | From | Sent by |
  |---|---|---|
  | Bearing, and distance | Its position and ours | All |
  | Course, and speed; "Speed" alone without a course | `courseOverGroundTrue`, `speedOverGround` | All |
  | State | `navState`, but for `default` and `not available` | Class A |
  | Type: the length, then the kind | `design.length`, `design.aisShipType` | A and B, every 6 minutes |
  | Call sign | `callsign` | A and B, every 6 minutes |
  | MMSI | `mmsi`; not when it stands for the name | All |
  | Received | The age of its last position | All |

- **`data`** is a list of names and values that each plugin chooses, without units. It is shown as it comes, in its order,
  numbers and short texts only, eight at most.
- KIP looks at no neighbouring path, and at no plugin's name.

### NT-5 Order [ok]

- Our boat first, the other vessels after, in each family.
- **In the wide panel, the emergencies stay in place** while the notifications scroll under them; only when they all fit with
  some of the list, as none may be hidden. **[ok]**
- **Emergencies:** the oldest first, acknowledged or not: it has waited the longest. The sort does not touch them, so the
  one being handled does not move.
- **Notifications:** by the sort the user chose, inside each vessel's section. Acknowledged or not changes nothing here
  either: a card does not move when the user touches it. Only the floating button takes it into account (NT-9).

| Sort | Order |
|---|---|
| Severity | Level, then the oldest |
| Oldest | The oldest, then level |
| Group | By place, else by category of the path; by vessel for the others. The group with the most serious one first; inside, level then the oldest |

- **The sort buttons** and their icon are centred on the width of the panel, at every width. On a phone, the X is in the
  corner, right above the Details arrows of the cards, and never moves. The bar has no button for the width: the cards have
  it (NT-6).
- **Nothing to show:** the panel says "No active alerts". When the settings disable one family, it says so, as an empty list
  does not then mean that all is well: "No active emergencies", "Notifications are turned off.", or "No active
  notifications", "Emergencies are turned off." It keeps the keys of the sound. With both disabled, it does
  not open, and closes when it is open. **[ok]**
- **The sort** is for the notifications: always there, and greyed while nothing shows or the settings disable
  them. **[ok]**
- **To open it:** the floating button, a swipe to the right on a dashboard, or the keyboard shortcut. **[ok]** It opens at its
  last width, narrow the first time, and keeps its sort: KIP remembers both until it reloads or the user changes, without a
  setting. **[ok]**
- **To close it on a phone held upright:** the X at the top right, or a swipe to the left. That swipe only closes it; a second
  one opens the actions. The panel fills the screen: there is no backdrop to touch.

### NT-6 Buttons, on every card [ok]

Each button has one condition, the same for an emergency and a notification. Not met: no button. A
notification that Signal K does not manage (without `id` or `status`) has only Details.

| Button | When | On an emergency |
|---|---|---|
| Clear | Signal K allows it (`status.canClear`) | Asks for a confirmation |
| Silence | It sounds, on our boat: `method` has `sound`, or `status.silenced` is true. Disabled when Signal K refuses it | Never: Signal K refuses it |
| Acknowledge | Signal K allows it (`status.canAcknowledge`): always, but for a device that refuses it | Reads "Stop alarm" |
| Assist (later, #1432) | Another vessel or a beacon, at the Decide step | Only there |
| Details | Always: a larger card, or the small one back | The same; not on a phone for a man overboard of our boat or a beacon, all shown at once |

- **A session that cannot write** has its buttons disabled, as the server refuses them (`canWrite`). Details, the sort, Sound off
  and Snooze still work. A refused action says why in a toast. **[ok]**
- **Silence** is not on another vessel's notification: KIP does not sound it. An acknowledged one
  has none either.
- **Stop alarm** is Signal K's acknowledge: the sound, and the blinking of the card, stop on every screen of the boat, and cannot
  come back on request. The floating button keeps its wave, outlined (NT-9). It then reads "Alarm stopped". On the radio, to acknowledge is to answer a distress call: the word would
  let a sailor think that the other vessel got an answer.
- **Clear on an emergency:** Signal K allows it for an alarm raised through its API, never for one from a plugin, a sensor
  or a DSC call, and this does not change while the alarm lasts. So the button is there or not, never disabled.
- **Done already:** the button stays in its place, disabled as Material draws it, and says so ("Silenced", "Acknowledged",
  "Alarm stopped"). The keyboard focus goes to the last button of the card that works.
- **Keyboard:** the first card has the focus when the panel opens, not one of its buttons. When a card goes, the next one
  takes the focus, else the one before, else the list; a card that moves keeps it. A card never shows the focus, its buttons do.
- **Order:** as in the table, the rarest on the left, the main one on the right. They share the row equally; Details keeps
  its size, at the end.
- **Shape:** Angular Material's button, as on the Configurations page. Three have no icon. With three, or on a phone
  (KIP's breakpoint), "Acknowledge" reads "Ack"; screen readers still hear "Acknowledge". The buttons fit their section,
  whose width never changes.
- **One role, one style, on every card:** a button never changes style from one card to another.

  | Role | Material button | Buttons |
  |---|---|---|
  | Commit, or settle | Filled | Assist, Acknowledge, Confirm |
  | Quieten | Tonal | Stop alarm, Silence |
  | Rarer | Outlined | Clear |
  | Back out | Text | Cancel, Silence all |
  | See more, or less | Standard icon button | Details |

- **Details** is not an action: an icon button without a fill. It is the only way to change the width of the panel. On a small
  card it opens the wide panel; on a large one it is "Fewer details", and brings the narrow panel back. All the cards change
  size, and the one that was touched stays in sight. On a phone it opens and closes its card in place (NT-4). Its name is for
  the screen readers and the tooltip.
- **Sound off** and **Snooze**, at the bottom of the panel, are the keys of KIP's side bars (`_side-bar.scss`).
- **Silence all** acts on the notifications of our boat only: one request each, since the server's `silenceAll` acts on
  every vessel.

### NT-7 Sound

- What sounds: our boat's notifications whose `method` has `sound`, as the settings of each level say, and the
  emergencies of the other vessels. The emergencies have their own mute (section 2). **[ok]**
- **Sound off** and **Snooze** (5 minutes) are this device's. A new emergency ends a Snooze and sounds; only Sound off
  keeps it silent. Both end when KIP reloads or the user changes: a sound cut and forgotten is a danger. **[ok]**
- **One sound at a time:** that of the most severe level that sounds, an emergency first. **[ok]**
- **Both keys always work:** each one takes the place of the other. From Sound off, a Snooze brings the sound back after
  5 minutes. **[ok]**
- While the sound is cut, it shows: in the panel, and on the floating button when there is one. **[ok]**
- **An emergency muted in the settings** shows it too, as the user may have forgotten: the crossed bell on the floating
  button, and "Emergency sounds are muted in the options" over the keys of the panel. Only while there is an emergency. The mutes
  of the other levels show nothing: they are a choice of comfort. **[ok]**

### NT-8 Writing and style, on every card [ok]

- Data that is missing has no line. Nothing is written twice, and no title is made up.
- **The time:** "Since", in UTC, on an emergency, as on the radio; "Triggered", in the boat's time, on a notification.
- **A table:** the name, dim, then the value, one line each. The same layout everywhere.
- **The box** stands a tone apart from its card: `surface-container-highest` on a notification; on an emergency, the same
  step within its tint.
- **A position says what it is:**

| Label | On | It is |
|---|---|---|
| Position | An emergency of our boat | Where we are, live |
| Position, with its age | Another vessel, or a beacon | Where it is, as it last said |
| Last known | A man overboard | Where the vessel was at the call |
| Last known, with its age | A vessel or a beacon that went silent | Where it was when it was last heard |
| Raised at | A notification | Where our boat was when it was raised: the server adds it then |

- **The age is always there** for another vessel or a beacon, "< 1 min ago" too: only KIP's plugin says that one went silent,
  and the user may have disabled it. No emergency depends on the plugin. The app sets no limit after which a position is old:
  the sailor sees its age, and judges.
- **Emergencies** are written as they are said on the radio (IMO phrases): true bearing and longitude in three digits,
  nautical miles, knots, UTC, latitude and longitude on two lines. The arrow to the way to turn is the exception: it is for
  steering.
- **KIP's styles, without exception:** see section 5.
- **Two spaces of KIP's own,** the same on every card: Material has no token for spacing. They are measured from the
  letters, whatever the size of the text.

| Style | Value | Where |
|---|---|---|
| `--kip-card-padding` | 16px | All around the card, and over its buttons at least |
| `--kip-card-title-gap` | 24px | Under the title, before the content |

- The title of an emergency is Headline Small, a notification's Title Medium: always smaller.

### NT-9 The floating button [ok]

- **It shows the most severe alert,** and how many there are in all. The order: the level first; at the same level, one not
  acknowledged before an acknowledged one. An acknowledgement never lowers the level: an acknowledged emergency stays above an
  alarm that waits.

| Sign | Says |
|---|---|
| Colour | The level |
| Filled | Not acknowledged, one of that level at least |
| Outlined, with the tint of the cards | All those of that level are acknowledged |
| Count | How many. Always neutral: the button has the colour. A thin ring of the dashboard's background sets it apart from the button |
| Wave | Slow for an alarm (2s), fast and wide for an emergency (0.7s), acknowledged or not |
| Icon | A bell, crossed when the sound is off, paused in a Snooze; the emergency icon for an emergency, with that bell beside it when the sound is cut, or crossed when the settings mute the emergencies (NT-7) |

- **What counts:** our boat's, and the emergencies of the other vessels.
- **Nothing active:** no button.
- **Reduced motion:** a still ring in place of the wave.
- **Where:** on the dashboards only, out of edit mode. On the other pages the sound calls the user: it plays on all of them.
- **Place:** 20px from the left and the bottom, on every screen, clear of the edges where phones and tablets have their own
  gestures.

## 5. Controls and styles [ok]

Angular Material's controls and tokens, then KIP's shared pieces (`docs/app-styling.md`). A difference needs a practical reason
for the user.

| Part | Control | Style |
|---|---|---|
| Panel | `mat-sidenav` | `side-bar`, `side-bar-list` (`_side-bar.scss`) |
| Sort | `mat-button-toggle-group`, one choice | Material's; icons, and the label of the chosen one |
| X, Details | `matIconButton` | Material's |
| Buttons of a card | `matButton`: `filled`, `tonal`, `outlined`, `text` (NT-6) | Material's |
| Sound off, Snooze | `matButton="filled"` | `side-bar-keys`, `side-bar-key` |
| Card | An `article` | `side-bar-card`; the bar, the border and the tint of `styles/data-state/_zones.scss` |
| Floating button | `matFab` | The level's colour (`mat.fab-overrides`), the tint of `styles/data-state/_zones.scss` once acknowledged |
| Its count | `matBadge` | `mat.badge-overrides`: `on-surface` and `surface`, 22px, Label Large |
| Icons | `mat-icon`, Material Symbols | 24px, 18px in a button |

| Text | Token |
|---|---|
| Title of a notification, its time | Title Medium |
| Title of an emergency, its time | Headline Small; Headline Large for the type under a vessel's name |
| Value | Display Medium; Headline Small for a text |
| Name of another vessel; values to read out on the radio; message and smaller measurements of an emergency | Title Large |
| Table, place, position | Body Medium; Body Large on an emergency in the wide panel, and for the names of what is read out |
| Labels of the large measurements | Body Large |
| Numbers of the zones bar | Label Small |

Corners: `corner-medium` on a notification and the boxes, `corner-large` on an emergency and the floating button. Shadows:
`level3`. Colours: the levels are `--kip-zone-<level>-color`, all the rest `--mat-sys-*`; no hex value.

**The cards' own,** in the stylesheet of the card, as nothing else in KIP needs them:

| Style | Why |
|---|---|
| The large measurements of an emergency, 46 to 64px, less when the wide panel is narrower, and their units | Larger than any token, to be read from afar |
| `--kip-card-padding`, `--kip-card-title-gap` (NT-8) | Material has no token for spacing |
| The zones bar: 6px, with its marker | Not a gauge |
| The box on an emergency: `on-surface` at 12% (7% in the light theme) over the tint | The step of `surface-container-highest`, in the card's colour |
| The arrow of the way to turn, 40px | Port and starboard: KIP's own colours |

The wave and the ring of the count belong to the floating button. What the panel shares with the actions side bar goes in
`_side-bar.scss`; a level's border without its tint, for a notification, is `kip-state-border` in `styles/data-state/_zones.scss`.

## 6. Open

- A DSC distress call decoded by the server has no level, so KIP ignores it (section 2). Known on their side:
  SignalK/n2k-signalk#442, SignalK/specification#673. The `signalk-dsc` plugin gives the level.
- Signal K's Alerts API (SignalK/signalk-server#3439, not merged) would replace what section 2 receives, not section 3:
  it has no bearing, no distance and no rescue. Two of its rules go against ours: acknowledging a man overboard ends
  it, and the latest alert comes first. KIP follows its own rules until it is released.
