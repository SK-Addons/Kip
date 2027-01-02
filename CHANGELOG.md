# v5.0.0
## Breaking changes
* KIP now connects only to the Signal K server it is served from. The server address, the "server behind a proxy" option and the stored sign-in are gone. Remote access through an HTTPS tunnel or a reverse proxy, such as the Victron VRM portal, works by itself.
* KIP no longer stores your password. After the update, sign in once more on each display that used an account.
## Improvements
* Sign-in uses the Signal K server's own session, shared with the Signal K Admin UI of the same browser. You stay signed in until you sign out, and each phone, tablet or computer keeps its own session. Settings, Connectivity shows who is signed in, with which rights, and lets you sign out or switch user.
* Single sign-on: when your Signal K server uses an SSO provider, Sign in opens the provider's page, and KIP goes there by itself when the server asks for it.
* Device access for displays that stay on board, such as a screen at the helm: request it from Settings, Connectivity, or at start on a server that requires an account, and an administrator approves it in the Signal K Admin UI with the rights the display should have. See Help, Device Access.
* KIP follows your rights. With Read only access, or without an account, dashboard changes last until you reload instead of being saved, and KIP greys or hides what needs more rights, such as Remote Control or enabling a plugin.
* An administrator can save a configuration named defaultConfigTemplate to the Global scope: new users, read-only accounts, displays and visitors without an account start from it.
* The charts that a two-finger tap or a right-click opens on a widget are now called Quick trend charts. Each display turns them on or off in Options, Display, and chooses their Trend data source: KIP, or the History API provider chosen in Signal K. This setting no longer changes the KIP plugin on the server; its own settings stay in the Signal K Admin UI.
* Widgets that need a plugin show whether it is enabled. Without the rights to enable it, the widget is greyed and says an administrator must enable or install it.
* The KIP plugin now publishes the AIS target status used by the AIS Radar widget. The sk-ais-status-plugin is no longer needed: if you installed it yourself, you can uninstall it from the App Store.
* Dashboards now use the GridStack 14 format. The first time you open this version, KIP asks whether to upgrade your configuration or start fresh. Configurations from KIP 2 are no longer supported. Shared configurations move to a new file on the server: KIP 4 keeps its own, so you can go back to it. Changes made in one version do not appear in the other. After the update, reload KIP on every display.
* Widget titles now have the same size on the whole dashboard. Choose Small, Medium or Large in Options, Display, or Proportional to size each title from its widget, as before. Until you choose, titles are Medium. A title that is too long ends with an ellipsis (…). Titles inside round gauges keep their own size.
* New Container widget: a titled frame that keeps related widgets together and moves them as one. It has the same cells as the dashboard, so widgets keep their size when you drag them in and out.
* Dashboard editing on touch screens: hold a widget, or one of its resize controls, for a moment before you drag it. Quick touches no longer move widgets by accident.
* Dashboard editing has a new look, the same for widgets and containers: tinted widgets, a clear outline on what you hold and on where it will go, and resize controls in two corners only. Small widgets show them around when you tap or click them.
* Dashboard editing with the keyboard: Tab goes from widget to widget, Enter opens the options, Space the menu, the arrows move a widget and Shift with an arrow resizes it, A adds one, E saves and Esc discards the changes.
* Keyboard shortcuts are now one key: the arrows open the menus and change dashboard, E edits it, N toggles the night mode and F the full screen. They leave text fields and controls alone. The combinations with Ctrl and Shift still work, and the letters alone can be turned off in Options, Display. The arrows, with Ctrl too, now work on a locked dashboard only.
* All dialogs, the sign-in and device access ones included, have the same background, lighter than what is behind them in the dark themes.
* Sign-in with SSO: from the user and password form, the X button or Esc returns to the other ways to sign in.
* Esc closes Settings, Options, the Data Inspector, Remote Control and Help, and goes back to the dashboard. The left arrow goes back to Settings, as the arrow in their header.
* Data Inspector: a new look, in line with the Options page. An arrow on each path says that it opens its details, which start with the value and its zones. On a phone, how long ago a path went stale is under its name, no longer cut.
* With a keyboard or a mouse, pages and dialogs open on their main field, such as the search of Add Widget and of the Data Inspector. After a touch, no field opens the keyboard of the screen by itself, and nothing stays highlighted under your finger.
* Pasted widgets keep their size and go to the nearest free place. KIP tells you when there is no room.
* Over embedded pages (Embed, Freeboard-SK, the Chartplotter panel and the Anchor Alarm widgets), swipe from an edge of the page to change dashboard or open a menu. Drags that start in the middle, even quick ones, now always move the page or the chart. KIP's keyboard shortcuts work while you use the page. This works for pages from the same address as KIP, such as Signal K webapps.
* "Disable swipe gestures over chart panel" now turns off the swipes only: keyboard shortcuts keep working over the chart.
* Swipes need the same distance and speed everywhere in KIP, with their own values for touch, pen and mouse.
* Safari on iPhone and iPad, also with KIP installed as an app: a swipe from the very side of the screen no longer goes back or forward in the browser history.
* Android: the back gesture or button closes the open dialog, menu or side bar first. With nothing open, it goes back to the previous dashboard as before.
* Phones and tablets: KIP keeps the screen on when you open it from the Home Screen, Android included, and in Safari on iPhone. Fullscreen mode still keeps it on everywhere. To turn it off, use Options, Display, Wake Lock. It works best from the Home Screen with Signal K served over HTTPS.
* Browsers play sounds and keep the screen on only after a tap or click. One message in the middle of the screen now says so, for both, and one tap anywhere turns them on. The message of a lost connection shows there too. Alarm sounds start at that tap, and the racing timers ask for it when their beeps are blocked.
* Notifications say since when: the time they were raised, or reached their present state. Those of other vessels show in the list without a sound, and the notification button does not count them, except an Emergency, such as a person overboard. With read-only access, Silence, Acknowledge and Clear are greyed.
* Emergencies have their own settings in Options, Alerts & Sounds, apart from the notifications: disabling the notifications, or muting their sounds, no longer silences an emergency such as a person overboard. For safety, the update turns the emergencies on for everyone, with their sound, even if you had muted Emergency, turned all sounds off or disabled the notifications; your other choices stay. To turn them off again, use Disable emergencies or Mute emergency sounds.
* A vessel or a distress beacon that goes silent during an emergency keeps its last known position, with the bearing, the distance and the time to get there, for about an hour instead of 9 minutes.
* The card of an emergency of another vessel or a distress beacon always says how old its position is. Without an AIS Radar on the dashboards, it has the name, the position, the bearing and the distance at once.
* The options that showed the Normal and Nominal notifications are gone: they only said that all is well.
* KIP notices within about 10 seconds that the server no longer answers, even when the device's own network looks fine, such as a cable unplugged behind the Wi-Fi router. It says so, instead of leaving the last values on the screen as if they were live, and reconnects by itself when the server is back.
* Stale data now comes from Signal K: when a sensor stops sending, Signal K server can mark its data stale, and KIP clears the value. A widget whose data is all stale fades, with a red marker along its edge and, at its bottom, "No data" and how long ago it last had data; a widget with controls, such as the autopilot, fades less, so its buttons stay readable. While KIP is disconnected from Signal K, a pale grey veil covers the dashboard and a Connection lost message says it is reconnecting. See Help, Stale Data. Turn it on in the Signal K admin, Server, Settings, Enforce Data Timeouts (Signal K 2.31 or newer, 2.38 recommended). Signal K then waits 75 seconds by default; set a shorter or longer delay for a path with its timeout metadata in the Signal K Data Browser. Signal K checks your own vessel's data only, not other vessels'.
* The widget TTL option (Enable Widget Data TTL) is gone. Its job moved to Signal K: if you used it, turn on Enforce Data Timeouts in Signal K, and set the timeout on the paths that need a short delay (the widget TTL was 5 seconds by default). Nothing else changes in your widgets: all their other settings stay as you set them.
* A reading with no value now shows "--": gauges hide their needle or bar instead of dropping to the minimum, charts leave a gap, a switch panel light shows "--", and a toggle or slider with no reading looks disabled but still works. Device widgets keep a reading in place when it has no value instead of removing it, and bank or line totals show "--" while one of their members has no reading.
* Engine, Tanks, Battery Monitor, Charger, Solar Charger, Inverter, AC Power and Alternator widgets: a stale reading keeps its last value, faded and hard to read on purpose, with a red marker beside it; when all the readings of an engine, a tank, a battery or another device are stale, it fades as a whole, and when all the widget's data is stale, the widget's own marker replaces them. A lit alarm lamp of the Engine widget always stays visible.
* Battery Monitor, Charger, Solar Charger, Simple Linear, Numeric, Linear, Radial, Clinometer, Slider, Windsteer, Racesteer, Racer Start Line, Autopilot, Pitch & Heel, Data Chart and Wind Trends widgets, the speed, distances, angles and size of an AIS target, the range rings of AIS Radar, and the axes of the widget history, write numbers as your browser's language does, as Engine and Tanks do. Coordinates keep a point in every language. Battery Monitor, Charger and Solar Charger show a power in kW from 1000 W up.
* Numeric, Text, Date & Time, Position, Compass, Linear, Radial, Classic Steel and Clinometer widgets: a stale value stays, faded and hard to read on purpose. Position fades as soon as its latitude or its longitude is stale.
* Pitch & Heel widget: a stale pitch or heel keeps its last value, faded, and the drawing fades as soon as one of the two is stale.
* Wind Trends widget: when only the wind speed or only its direction is stale, that number fades and the other stays live.
* Linear, Radial, Classic Steel and Simple Linear widgets: changing the unit in the options converts the start and the end of the scale. A widget with several paths, such as Racer Start Line, keeps its title when you choose one of them.
* The Heel Gauge widget is now named Clinometer. The ones on your dashboards stay as they are.
* Clinometer widget: the side reads Level when the number shown is 0.
* Classic Steel widget: it shows the short unit, as the other gauges do (`kn`, not `knots`).
* AIS Radar widget: the radar fades when your own position is stale, as the targets are placed around it. In course-up, it also fades when both your course and your heading are stale, and keeps the way it was turned. Its buttons stay readable.
* AIS Radar widget: its icons follow the theme, and turn dark red in red night mode. Unconfirmed and lost targets are easier to see. A vessel that may collide with yours is surrounded by lines of its own shape, one yellow for a low risk and two red for a high one, in place of a round glow. The safe-water beacon and the preferred-channel beacons and marks show their own icons.
* AIS Radar widget: aids to navigation and base stations stay upright in course-up, instead of leaning with the view.
* AIS Radar widget: the details of a target show its speed in knots. Before, they showed metres per second under the name of knots.
* Engine widget: a number past the end of the scale set in Signal K, or of the maximum RPM, stops at that end, like the needle or bar. On a dial with KIP's own scale, the number stays the true one.
* Windsteer and Racesteer widgets: when data is stale, its marker or number leaves the dial, so an old direction is never shown among live ones. The readouts around the dial keep their last value, faded and hard to read on purpose.
* Adding or changing a widget is simpler. KIP no longer asks about the optional data your boat does not have: it appears by itself if it comes later. With the instruments off, you can still change the rest of a widget.
* Widget options: the source of a path is Automatic, even with several sources, and KIP says when Signal K has no priority between them. Each source shows its value, to tell them apart.
* Units have short, clear names, such as Knots, kph or hPa, over what they mean, in every list. Gallons are said to be US gallons, which they always were. Some symbols are corrected: kHz, m³/s, kg/m³, nm/gal, nm/L, km/L.
* KIP converts more units of Signal K: mass, mass flow, area, apparent and reactive power, force, torque, acceleration, pressure rate, magnetic field, illuminance and viscosity.
* A latitude or a longitude is no longer offered as an angle, which gave a wrong number (45.5° became 2607). The gauges and the Data Chart, which need a number, show it in decimal degrees, and no longer offer the units that write a text. A value that Signal K sends in a unit that is not an SI one, such as kWh, is no longer converted twice. The upgrade from KIP 4 corrects the widgets that had such a position: they show decimal degrees.
* The filter of the paths lists only the kinds of data that your boat has, such as Speed or Pressure.
* Windsteer widget: choose what each corner shows, and in which unit, in the new Corner Readouts tab of its options: apparent or true wind speed, boat speed, speed over ground, VMG, depth, or nothing. The values take the color of their zone, unless Ignore Zones configuration is on for that corner. Size (Small, Medium or Large) sets all four, and their labels no longer change size with the values. The compass no longer fades behind the heading.
* A value in a Nominal zone keeps the color of its widget, as in a Normal one, on every widget.
* Windsteer and Racesteer widgets: data that an option hides no longer keeps the widget from showing "No data" when all it shows is stale.
* Racer Start Line widget: a stale distance, time or line bias keeps its last value, faded; OCS shows only with a live distance. The line's length and name stay: the plugin sends them only when they change.
* Racer Start Timer widget: with Enforce Data Timeouts on in Signal K, the countdown keeps its beeps, its start time and its keys after the first minute, and the time to start stays shown while the timer is stopped. A countdown that stops coming while it runs fades, without beeps.
* Racer Start Line widget: Display Units now works, for the distance, the line's length and its bias. The Line key stays on the line you are looking at while the lines do not change.
* Racesteer widget: the target laylines, the wind sectors, the color of the true wind marker and Tack / Gybe are now right, on both tacks, upwind and downwind. At the target angle, the line of your tack is straight ahead, under the speed line; the other one is where the bow goes after the tack or the gybe. The line is green on starboard tack, which has the right of way, and red on port tack. The sectors follow the true wind, and no longer need the apparent one.
* Racesteer widget: Tack / Gybe shows the heading to steer after the tack or the gybe, with the turn to it under it.
* Racesteer widget: the colors go from blue to green over the last 20 % before the target, so a loss shows at once, and a mark shows where the speed line comes at the polar speed. Wind VMG is the one of your boat, with its gap to the target under it, and is right downwind.
* Racesteer widget: choose what each corner shows, and in which unit, in the new Corner Readouts tab of its options: true or apparent wind speed, boat speed, Tack / Gybe, waypoint VMG, depth, or nothing. Size (Small, Medium or Large) sets all four. The dial, the heading and the labels no longer change size with the values.
* Racesteer widget: when you add it, it takes the best boat speed and true wind angle that your boat has: the smoothed ones of the Polar Performance plugin when they are on, else the direct ones. You can choose others in Data, which also says what to turn on in the plugin when one of its outputs is missing.
* Racesteer widget: without a target angle, the target laylines and the wind sectors are hidden: they are placed from it.
* Switch Panel, Slider and Multi-State Switch widgets: a stale control keeps its last known state, faded with a red line beside it in a Switch Panel, and its label stays readable. A tap on a stale switch asks for the opposite of that state.
* Data Chart widget: it can show the zones of its path, as pale bands and along its scale: turn off Ignore Zones configuration, on by default. Its line takes the color of each zone it crosses, and its reading that of the value's zone. Show Zone Bands and Color Main Series by Zone turn off the bands and the colors of the line.
* Data Chart widget: it can show the moving average alone. Display chooses what it draws, the value, its moving average or both, and Main Series the one in bold, which the reading follows. Show Value as Data Points is only for the value.
* Classic Steel gauge: it shows zones that have only a lower or an upper limit, and its needle is right as soon as it shows, even when the value does not change.
* Inverter widget: shows the output voltage and power of inverters that use the names of the Signal K specification: on VE.Direct, and on NMEA 2000 once Signal K server includes n2k-signalk 5.
* Inverter widget: the AC PV bar takes the colour of its zone, as the Output and Shore bars do.
* Inverter widget: an inverter with two or three output lines (split-phase or three-phase) shows the power of all its lines, their average voltage, and in its output bar the current of the busiest line. Before, only the first line counted. With an inverter rating, set it for all the lines together. On a Victron unit with several shore lines, the shore bar also shows the busiest line.
* AC Power widget: the lines of a source without a limit in Signal K share one scale, so their bars compare and the busiest line is the right one.
* Alternator widget: a new look, like the other electrical widgets. It shows the current as a bar against the alternator's rating and the temperature in large, then the output voltage (under the name of its bus, when the alternator sends one), the power, the field drive and the speed; what an alternator does not send does not show. Options: a dial layout, and the rating in amps. It reads Off when the regulator says so or when the alternator does not turn. The regulator temperature is no longer shown.
* Autopilot widget: its dial has the look of the Windsteer and Racesteer dials, and the apparent wind marker is at its right size and angle.
* Autopilot widget: with no data, the heading, wind angle, cross-track error and target show `--` instead of 0. Its compass card loses its letters and degrees without a live heading, instead of staying on the old one.
* Battery Monitor, Solar Charger, Charger and Alternator widgets pick devices by name only. A device sent by two sources is one device: choose which source wins with Signal K's source priority. Your saved device selections are kept; a device you had picked once per source now shows once.
* Battery capacities follow Signal K server 2.38, which sends them as a charge (C) instead of an energy (J). The Battery Monitor widget now shows the remaining capacity in Ah instead of kWh. If one of your other widgets shows a battery capacity (nominal, actual, remaining or discharge limit), open its options and choose Ah (or C): a value it still converts to kWh or J is wrong.
# v4.8.5
## Improvements
* New Widgets help documentation section and AIS Radar Widget help documentation.
## Fixes
* Package missing KIP plugin build.
# v4.8.4
## Fixes
* Radar widget would not confirm targets. Add missing sk-ais-status-plugin dependency.
# v4.8.3
## UNRELEASED PACKAGE
# v4.8.2
## New Contributors
* Special thanks to @tomaioo for their first contributions.
## Improvements
* AIS UI freezes with very high number of targets
* Improve browser resize (fullscreen, landscape, portrait) handling for better responsiveness and layout stability.
## Fixes
* Fix Classic Steel widget not resizing in parent container.
* Security fix: Potential DOM-based XSS via Dialog Data
# v4.8.1
## New Contributors
* Special thanks to @dillan for their first of many contributions.
* Special thanks to @macjl for their first of many contributions.
## Improvements
* Enhanced switch panel control states and sizing for clearer status visibility and easier interaction.
* Simplified and clarified Time-Series documentation for faster onboarding and fewer setup mistakes.
* Made the V2 autopilot mode menu provider-agnostic for broader compatibility.
* Hid the Action Sidebar Fullscreen button when hosted in AppDock for a cleaner, context-aware UI and to prevent browsers from being stuck in fullscreen. Fixes #1062.
* Multiple performance improvements increasing responsiveness and providing a smoother experience on low powered devices.
* Reduced startup bundle size to deliver faster app startup.
## Fixes
* Restored TTL reset to "--" after data timeouts to keep stale-state feedback accurate. Fixes #1069.
* Corrected layering so the autopilot SVG menu now appears above widget overlays. Fixes #1071.
* Fixed the autopilot static standby button label for clearer control feedback. Fixes #1072.
* Corrected the autopilot key map. Fixes #1073.
* Fixed Help image 404 errors when KIP is served under a base href. Fixes #1056.
* Resolved test suite issues. Fixes #1074.
* Fixed remote storage request handling. Fixes #1075.
* Corrected Windsteer simple mode's True Wind Angle offset and simplified the interface to better match familiar, classic wind gauge features. Fixes #1066, #1063.
* Added circular directional angle support in the Data Charts widget when using the Advancedwind wind shift path. Fixes #1070.
# v4.8.0
## New Features
* Solar Charger Widget: Get instant clarity on your solar system with a compact, purpose-built Solar Charger Widget. Track individual panels or full arrays in real time, including State of Charge, remaining capacity, remaining time, voltage, current, power flow, and temperature. Device discovery is automatic, and Zones support keeps warnings and alarms state highly visible.
* AC/DC Charger Widget: Monitor charging performance at a glance with a compact AC/DC Charger Widget. View single or multiple chargers with charge mode, voltage, current, power and temperature. Chargers are discovered automatically.
## Improvements
* Battery Monitor Widget visual cleanup for better readability and tighter consistency with the electrical widget family.
* Framework upgrades and core refactoring to improve long-term maintainability and runtime performance.
* New Display Testing option allowing widgets with invalid paths to be saved.
## Fixes
* Improved Battery Monitor text contrast when color state is Alert (yellow), making critical values easier to read. Fixes #1027
* Restored Countdown Timer visibility in Add Widgets.
# v4.7.0
## New Features
* Battery Monitor Widget: Stay on top of your vessel’s power system with a dedicated compact Battery Monitor Widget. Instantly view individual batteries or whole banks, including State of Charge, remaining capacity, remaining time, voltage, current, power flow, and temperature. Batteries are detected automatically, with Signal K Zones support for clear warning and alarm visibility at a glance.
## Improvements
* Faster first-load widget data display so dashboards feel more immediate and alive
* Smoother dashboard transitions with reduced startup animation on Radial, Linear, Compass, Compact Linear, Windsteer, Racesteer, and Autopilot widgets
* More robust History API integration using the server-provided HistoryAPI type and improved registration cleanup. Thanks to @tkurki
* Newly added widgets now open their options automatically, speeding up setup and reducing extra taps
## Fixes
* Fixed the plugin-config-data directory location. Fixes #1006
* Fixed documentation link references
# v4.6.0
## Improvements
* Built-in Time-Series storage and History-API provider now use the native node:sqlite feature, eliminating binary and external dependencies.
  * Requires Node.js 22.5.0 or newer. If you use an older Node.js version, you must select an alternative History-API provider.
  * **IMPORTANT:** Before upgrading Node.js, always confirm your Signal K server and OS supports the required Node.js version. See the [Signal K installation documentation](https://demo.signalk.org/documentation/Installation.html).
## Fixes
* Extending v4.5.x features to VenusOS (32bit OS) - Error: Failed to start: Error loading duckdb native binding: unsupported arch 'arm' for platform 'linux'. Fixes #979
* Uninstallation does not remove all files. Fixes #981
* Reduce unwarranted installation size.
# v4.5.2 - Deprecated version due to lack of VenusOS (32bit) DuckDB binary support  
## Fixes
* DuckDB initialized when features are not enabled.
* Parquet data compression and pruning not executing.
# v4.5.1 - Deprecated version due to lack of VenusOS (32bit) DuckDB binary support 
## Fixes
* DuckDB dependency causing build and installation errors. Fixes #979
* Reduced installation size. Fixes #980
# v4.5.0 - Deprecated version due to lack of VenusOS (32bit) DuckDB binary support 
## New Features
* Effortlessly review your vessel’s history with the new Widget Historical Charts—automatically track, store, and visualize key data. Instantly access up to the last full day of performance: just two-finger tap or right-click any widget to open a seamless history dialog—no setup, no clutter, just the trends you need. (Requires Signal K v2.22.1)
* Dashboards now start with fully populated Data Charts, powered by KIP’s managed Time-Series History-API provider or other compatible history providers. (Requires Signal K v2.22.1)
* Added internet availability detection for remote queries.
## Improvements
* Added "Days" as a selectable time scale in the Data Chart widget.
* Improved integration by validating server plugin presence, plugin state, and configuration.
* Added a Node-RED introduction guide to the Help section.
* Migrated KIP plugin historical storage internals from `duckdb` to `@duckdb/node-api` and Parquet export writing to `@dsnp/parquetjs`.
## Fixes
* Improved KIP plugin OpenAPI compatibility.
* Resolved slow Data Inspector performance caused by high resource usage in deep loop logic.
* Remote Control feature should not require Admin permission. Fixes #940
# v4.4.0
## New Features
* New AIS Radar widget: Turn AIS traffic into an instant tactical view with live targets, dynamic range rings, fast zoom controls, and smart filters—so you can spot nearby vessels quicker and make confident navigation decisions at a glance.
# v4.3.0
## New Features
* New signalk-anchoralarm-plugin (by Scott Bender) embedded widget to surface its features and make anchor setting and monitoring fast and easy.
## Improvements
* Added a Simple Wind mode in Windsteer (a popular request) to mimic classic instruments. Toggle “Enable Advanced Compass Mode” off to lock the dial to +/- 180° and keep indicators stable. Fixes #828
* New high‑impact snackbar templates with inform/warn/alert layouts, bold colors, and icons that make different app message types instantly recognizable.
## Fixes
* Racesteer (beta): corrected tack/gybe angle, indicator reference, and layline calculations for better precision. Fixes #858
* Fixed occasional double‑fire on long‑press gestures (reduced extra processing).
* Prevented duplicate app events from async PUT responses (reduced extra processing).
# v4.2.0
## New Features
* Multi State Switch widget: Take control of multi‑mode devices (chargers, inverters, and more) with a clear state list that highlights the active mode and lets you switch states with a tap. Fixes #404
* Copy and Cut & Paste Widget Between Dashboards: Build dashboards faster by copying existing widgets—including their configuration—across dashboards in seconds. Fixes #554
## Improvements
* Minor all Red Night mode theming corrections to save night vision. 
## Fixes
* Gauge instrument highlights exceeds gauge scale when zones definition lack upper or lower scale definition. Fixes #871
# v4.1.0
## New Features
* Zones State Panel widget: monitor the health/state of multiple sensors and devices at a glance. Configure multiple paths per panel; each Zone States control uses KIP’s color-coded Zone severity and prominent status message to spot warnings/alarms early without digging through notification menus. Powered by Signal K metadata zone configuration. Fixes #873
## Improvements
* Better chartplotter mode with automatic night/day mode and manual night mode button applying to both Freeboard SK and KIP. Requires Freedoard SK version above v2.19.6.
* Ability to hide widget label for Switch Panel Group and the new Zone States Panel.
* Framework and dependency updates to stay current.
## Fixes
* Fix chartplotter mode notification badge not displaying.
* Fix some controls are too bright in red night mode.
# v4.0.9
## Improvements
* Racer Line and Timer widgets now include:
  * Support for named lines (configured in the Racer plugin).
  * Time To Line and Time To Boat in the Race Line widget.
  * Clearer button guidance via tooltips and improved label visibility.
* Enhanced Data Chart widget:
  * Optional “points only” rendering for the tracked series, improving readability for wrap‑around data (e.g. values that jump from the top to the bottom of the scale).
  * Data point precision that adapts to the selected time window for a more consistent experience from seconds to hours.
  * Faster initial value display to reduce the “dead spot” feeling.
## Fixes
* Data Chart widget Options: Path form losing previously saved path source.
# v4.0.8
## Improvements
* Enhanced the Remote Control experience:
  * Automatically selects the first available remote instance.
  * Supports dashboard tile selection using the Enter and Spacebar keys.
* Better keyboard support with Enter/Spacebar actions on the:
  * Dashboard selection in the sidebar navigation.
  * Dashboard tiles configuration in the Settings page.
* Improved chart smoothness by reintroducing chart streaming in:
  * Data Chart widget
  * Numeric widget’s background chart.
* Added one-click path copy to clipboard in the Data Inspector, facilitating path pasting in widget configuration.
* Simplified widget development.
## Fixes
* Occasional dashboard jumping when using the Remote Control feature. Fixes #899
* Issue where switching remote-controlled dashboards while the target was in edit mode could overwrite the dashboard. Fixes #899
* Updated Windsteer widget “Next Waypoint” indicator path to use the course provider. Fixes #886
* Fixed Radial, Linear, and Compass widget rendering issues when smaller than 8px.
* Configurations page layout not fully expanding on large displays. Fixes #874
* Widgets overlapping others on creation when space was available but smaller than the widget’s minimum size. Fixes #843
* Fixed form submission required field validation on the Options page Display tab.
* Added “No configuration is required for this plugin.” to the KIP plugin configuration section to better set expectations.
# v 4.0.7
## Improvements
* Return to last active dashboard when leaving Options, Settings and Help
* Reduce minichart dataset storage churn
## Fixes
* Gauge zones not drawn in initial app load
* More Switch Panel toggle control not responding to touch on Android Chrome and RPi Chromium
* Widget Racesteer icon rendering is missing colors
# v 4.0.6
## Fixes
* Rare case where changing widget source does not resubscribe to data and reloading the dashboard is needed.
* Switch Panel not responding to touch with Chrome on some OS/versions when fill color opacity is 0.
# v 4.0.5
## Fixes
* More Embedded widget overflow causing scrollbar
# v 4.0.4
Broken package
# v 4.0.3
## Improvements
* Automatic configuration backup before upgrade execution.
## Fixes
* Unresponsive Switch Panel widget
* Embedded Widget overflow causing scrollbar
* Migration launched more them once
# v 4.0.2
## Improvements
* Align page header styles with Freeboard‑SK for better visual integration.
* Remote Control page: minor UX and UI refinements.
## Fixes
* Correct widget sizing after configuration upgrades when width/height were missing in legacy layouts.
# v 4.0.1
## Fixes
* Prevent an upgrade edge case that created a stray Freeboard panel and pushed widgets off‑screen.
# v 4.0.0
## New features
- **Next‑gen widget framework**: A simplified component architecture that makes widgets faster to develop, leaner to run, and more consistent to configure — now with an automated widget generator and **AI‑assisted guidance** to get you from idea to working widget in minutes. Want to contribute your first widget? Run `npm run generate:widget` and follow the prompts.
- Data Chart, streamlined: Dataset configuration now lives directly inside the widget. The separate “Dataset Options” page has been retired for a cleaner flow.
- Racesteer (beta): Performance‑plugin powered windsteer with real‑time optimal steering cues and on‑the‑fly performance ratios against your polar based on live conditions. Requires a valid polar chart.
## Improvements
- Radial Gauge, your way: Hide the needle, progress bar, and ticks independently for ultra‑custom layouts.
- Snappier gestures on macOS Chrome with responsiveness refinements.
- Precision layouts with 2× grid resolution for tighter, more accurate arrangements.
- Chartplotter Mode control: Optional setting to disable KIP gestures over the Freeboard‑SK chart to prevent accidental swipes while moving the chart. Fixes #845.
- Dashboard editor ergonomics: Cancel/Ok button order now follows platform conventions (Sorry folks. You'll need to rewire your brains. Doctors say it's healthy!).
- Smarter upgrades: Configuration upgrade service now supports v2.12 → v4 config migrations with a new upgrade activity window.
- Documentation refresh: Syntax‑highlighted help, a comprehensive Chartplotter Mode guide, and clearer text across Remote Control and Notifications.
## Fixes
- Eliminated an occasional “empty dashboard flicker” when dashboards load. Mostly visible on low computing power hardware.
- Data Trends widget: fixed UI overlap on small screens. Fixes #848.
- Authentication reliability: Token renewal logic reworked to avoid 24‑day timer limits.
# v 3.12.0
# New Features
* Chartplotter Mode: A dual‑panel, performance‑tuned split experience that lets you run KIP dashboards and Freeboard‑SK together in one adaptive shell. Keep the chart live while moving between dashboards. Seamless side‑by‑side in landscape, smart vertical stacking in portrait and as always, designed for mobile and touch. Use the per‑dashboard forced collapse option for data‑focused layouts while Freeboard remains active in the background. Drag resize split distribution with commit‑on‑save editing. This feature brings you:
  * Freeboard-SK chart continuity while you cycle dashboards (full-on dedicated MFD feel, Signal K native!)
  * Remote dashboard switching compatible (no chart context loss)
  * Split collapse and change dashboard transitive animations
  * Per‑dashboard collapse flag to lock map closed for data‑dense layouts
  * Optional Freeboard‑SK widget still available if persistent background map not required
# Improvements
* Updated help documentation:
  * New Community section: curated video library, creator channel directory, contribution guidelines (PR / Discord #showcase) and ecosystem resource table.
  * Added optional Chromium "No Sleep" and resource usage optimization launch parameters to the "Kiosk Mode" documentation.
  * Enhanced "Digital Switching and PUT" section with links to supported devices.
  * "Managing Dashboards" tips and recommendations update.
# v 3.11.0
# New Features
* Level gauge: Dual-scale heel angle indicator combining a high‑precision ±5° fine level with a wide ±40° coarse arc for fast trim tuning and broader heel / sea‑state monitoring. **Special thanks to @fymmot for permission to integrate his plugin code. See https://github.com/fymmot/signalk-heel-angle**
# Improvements
* Minor Switch Panel state visibility improvement using bold fonts and a glow effect. Fixes #813
* Enhance Countdown Timer Widget with Configurable Time and Sound Alerts. Fixes #814
## Fixes
* Dashboard edit button in disabled state on initial app load. Fixes #809
# v 3.10.4
## Fixes
* Dashboard edit button disabled by default on load. Fixes #805
* Clicking the right sidenav Settings button closes the sidenav but does not navigate to the page on some browsers.
# v 3.10.3
## Fixes
* Failed to start: pluginConstructor is not a function. Fixes #808
# v 3.10.1 & v 3.10.2
* Unpublished packages: manipulation errors
# v 3.10.0
# New Feature
* Remote Control Plugin: Instantly switch dashboards on any KIP from any KIP (or your phone). Perfect for mast displays, hard‑to‑reach screens, and non‑touch devices. Open Actions → Settings → Remote Control, pick a device, tap a dashboard—done. Enable remote control in Options → Display → Remote Control.
# Improvements
* Added Kiosk Mode setup guide to Help
# v 3.9.0
# New Feature
* A new dashboard navigation experience. Introducing our all-new Dashboard sidenav designed for speed. Effortlessly jump between dashboards with a single tap, always knowing exactly where you are thanks to clear highlighting of your current dashboard.
* Discover the brand new Settings button at the top of the sidenav. Instantly access tools to manage your dashboards, plus quick links to Options, Data Inspector, and Help—all in one place.
* Personalize your dashboards with style: double-click any dashboard to open the new icon gallery and give each page a unique visual identity.
* All configuration controls are now streamlined as tabs within the Options page, making customization faster and more enjoyable than ever.
# Improvements
* Reduced GPU memory usage to improve performance and stability, especially on low-end hardware such as the RPi Zero 2.
* Added canvas bitmap blitting for better rendering speed and visual performance.
* Replaced HammerJS with native gesture support for improved responsiveness.
* Updated CSS to help prevent accidental page reloads and unwanted text selection on mobile devices.
* Enabled Notification audio on mobile.
# v 3.8.2
# Improvements
* Faster app loading with local font and font swap support
* Linux/RPi UI cleanup with removal of unnecessary scroll bars in multiple pages
* Increased mobile Wake Lock support
* Help component active page marker
## Fixes
* Dashboard card Drag & Drop and Long Press event collision preventing dashboard reordering in Chromium.
# v 3.8.1
## Improvements
* Expose option to invert pitch and roll axes in Horizon gauge widget
* Enhance memory management and lifecycle handling
* Application dependencies updated
# V 3.8.0
## New features
* Pitch & Roll widget: Horizon-style attitude display for live pitch and roll, helping monitor vessel motion in sea state.
## Improvements
* Radial gauge: Progress bar start position (left, middle, right) — enables split-from-center and regressive styles.
* Linear gauge: Needle option refined — tick values and bars are centered within the needle for better readability.
* Add Widget dialog: Optional plugin dependency awareness and display.
## Fixes
* Widget resize: Touch events could stop responding. Fixes #759
* Racer Start Line widget: Correct rotation button direction. Thanks @gregw — Fixes #757
# V 3.7.0
## New features
* Real‑time True Wind Trends widget with dual top axes for direction (°) and speed (kts). Shows live values plus SMA over the period average for faster tactical wind shift / pressure awareness.
## Improvements
* Data Chart layout: Cleaner vertical option, optional min/max line, flexible top/right axes, larger fonts for readability.
* Dataset Service circular angle stats: Correct mean/SMA/min/max for wrap‑around angles (no 0→360 jump spikes) for smoother, accurate trends.
* Widget categories: New Core & Racing groupings (retired "Basic") reduce hunting time and clarify purpose.
* Configuration upgrade guidance: More prominent tips ease migration and new input control adaptation after upgrades.
* Help access: "Get help" button on empty dashboards boosts documentation visibility and user support.
* Tutorial widget: Clearer instructions improve first‑time user experience.
* Help documentation updates.
## Fixes
* Enforce WSS under HTTPS to avoid mixed‑content issues. _Contribution by @tkurki_
* Server reconnect counter should not resets when switching tabs; removed redundant snackbar action button.
## New Contributor
* @tkurki made their first contribution
# V 3.6.1
## Fixes
* Dashboard swipe gesture over Freeboard-SK and Embed widgets not changing dashboard. Fixes #744
* Path Options form with hardcoded paths falsy reported as invalid 
* Display of Windsteer widget's True Wind Angle indicator is not optional
# V 3.6.0
## Improvements
* Numeric widget now features mini background charts for instant visual trend insights
* Data Chart widget now supports vertical orientation and inverted value scales for greater flexibility
* Data Chart loading speed and resource usage significantly improved, enabling smoother performance with large datasets
## Fixes
* Fixed login loop bug in V3.4+ when KIP is run on Signal K server and authentication is denied
# V 3.5.1
## Fixes
* Dashboard ID URL not redirecting to dashboard instance (/mxtommy/kip/#/dashboard/1)
* Widget resize handles too small to operate with fingers on smaller screens
* Display network connection and socket error messages only
* WebSocket retry should not stop after five attempts
# V 3.5.0
## New features
* Gain tactical racing advantages with new signalk-racer plugin integrated widgets for start line analysis and  race countdowns. _Contribution by @gregw_
## Improvements
* Optimized dashboard loading and switching speed for a more responsive user experience.
* Optimized Data Chart widget for significantly faster loading and smoother performance.
* Added Simple Linear widget zones support.
* Automatic detection of Signal K Autopilot API version for seamless integration.
* Enforced widget minimum dimension for better layout consistency.
* General framework updates and codebase refactoring for maintainability and performance.
## Fixes
* Dataset service does initialize on early app startup.
* Data Chart widget resets data when automatic night mode is enabled.
* Gauge widgets does not correctly distribute highlights over dynamic scales.
* Sidebar swipe gesture functionality stops responding in one direction.
## New Contributors
* @gregw made their first contribution
# V 3.4.2
## Fixes
* Stripped Vessel Base Delta path first character
# V 3.4.1
## Fixes
* Improve dashboard loading speed and keydown handling
* Fix null path configuration option when path is not required
# V 3.4.0
## New features
* Enhanced empty dashboard experience with intuitive visual guidance and one-click customization prompts for seamless onboarding
## Improvements
* Advanced recursive data flattening engine converting complex nested objects into accessible data paths for improved widget compatibility
* Completely redesigned networking architecture with state machine management for enhanced connection reliability, performance, and user experience
## Fixes
* Autopilot widget now properly handles 'off-line' connection states with appropriate visual indicators
* Removed unit conversion option from slider widget UI to preserve original path format integrity
# V 3.3.0
## New features
* New autopilot widget with responsive UI.
* New Wind Steering widget UI:
  * Added Current/Drift and Set.
  * Improved wind speeds visibility.
  * Apparent wind used for tack angle and sector calculation.
* Widget server plugin dependency validation and UI enhancements.
## Improvements
* Add support for optional and hardcoded paths in widgets increasing flexibility.
* Add days:hours:minutes:Seconds to Time unit format options. Fixes #682.
* Reduce package size.
* Support for Date values provided in metadata. Fixes #665. Special thanks to @emonty
* Add code linter. Special thanks to @emonty
* Add project documentation.
## Fixes
* Fix bouncy slider when selecting non-default value display. Fixes #671
* Position type paths should not be converted to radian. Fixes #670
* Numeric Widget has scrollbar on resize for some browsers. Fixes #640
# V 3.2.0
## New features
* Add automatic reconnection on mobile OS app resume
## Fixes
* Data Chart form error with invalid dataset uuid
# V 3.1.7
## Fixes
* Linear gauge not respecting scales with no ticks. Fixes #621
* Text overlap on low resolution screens. Fixes #624
* Minor performance improvement to Data Chart widget
# V 3.1.6
## Fixes
* Fix embed overflow scrollbar
* Fix canvas cleanup process
* Harden known webkit canvas bug with custom webfont 
# V 3.1.5
## Fixes
* Swipe sensitivity reported by trackpad device users
* Sidebars occasionally stops responding to swipes
* Documentation: Embed widget, Dataset & Data Charts and Data Inspector guides update
# V 3.1.4
## Fixes
* Help section on Updating Signal K Data (using PUT commands)
# V 3.1.3
## Fixes
* Switch Panel Indicator control only listing PUT enabled paths. Fixes #609
# V 3.1.2
## Fixes
* Embed widget not accepting relative URL and causing issues when loading KIP embeds on devices other then the server  
# V 3.1.1
## Fixes
* Missing image assets
* Only enable metadata supportsPUT path filter for SK v2.12 or more
# V 3.1.0
## Improvements
* Add option the allow input device events on Embed widget content. Fixes 602
* Add signal K plugin presence and enabled status service.
## Fixes
* Data Chart widget not applying red night mode.
* Update Tutorial text.
# V 3.0.1
## Fixes
* Fixes Embedded Web Page not working after 3.0 upgrade. Fixes #598
# V 3.0
## New features
- Touch first user experience with hotkey support
- Fullscreen dashboards experience with the removal of the bottom navbar
- New grid Dashboard layout for easy widgets rearrangement
- New deep black and true white themes for improved sunlight contrast.
- Seven new high contrast colors available.
- Widget duplication feature
- Increased Gauge color reaction to Zones highlights enhancing data state awareness
- Ability to disregard Zones configuration in applicable widgets
- Ability to have no unit label for unitless paths
- New Position widget. Special thanks to @mantas_sidlauskas 
- New Slider widget
- New Label widget
- Dashboard pages can be labeled, reordered and duplicated
- New additional low Brightness+Sepia Night mode for those whom want to keep colors at night.
- Simplified configuration management. Configuration file download & upload support
- Redesigned Notification user experience 
- Enhanced Data Inspector user experience including identification of PUT supported paths
- New Inch, Millimeter and Fuel economy units. Special thanks to @emonty
- Redesigned Help section
- Enhanced Responsive design on tablets and mobile
### Fixes
- Boolean Panel label cut off #582
- Conversion of seconds to HH:MM:SS loses sign #581
- Token renewal loop #580
- Fix Toggle Switches Boolean Control Panel - Push mode not not changing color on touchscreen #579
