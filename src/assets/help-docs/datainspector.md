## Data Inspector

The Data Inspector is a powerful tool in KIP that allows you to view all Signal K paths and the data received from the server in real time. It provides detailed insights into the data being transmitted, including metadata, sources, and supported operations. This guide explains how to use the Data Inspector effectively.

The Data Inspector is a good way to validate raw data and available paths without the constraints that each widget can impose. It provides a clear and unrestricted view of the data, making it an essential tool for understanding the underlying Signal K data structure.

## How to use the Data Inspector

1. **Search**: type any part of a path, a source, a value or a display name. For example `self.` for your vessel's paths, `environment` for wind and temperature, `speed` for every speed. At the bottom of the list, KIP shows how many paths it receives and how many match your choices.
2. **Filter**: the chips under the search narrow the list, and they add up: choose **PUT support** and **Stale** to see the stale paths that accept PUT. Each chip shows how many paths it would keep.
   - **Type**: Number, Boolean, String, Date or Object, as KIP detects them. A Switch Panel toggle needs a Boolean path with PUT support, for example.
   - **Missing units**: number paths without units in Signal K. Widgets cannot convert them; add the units in the Signal K Data Browser.
   - **Null value**: paths that are live but whose value is null, such as a sensor out of range. Widgets show them as `--`.
   - **PUT support**, **Several sources**, **Has zones**.
   - **Stale**: paths with at least one source Signal K has declared stale.
   - **Own boat**, **AIS** or **All**: your vessel's paths, the other vessels', or both.
3. **Browse**: paths are grouped under their parent path (`electrical.batteries.start`, `navigation`…). Groups start folded: tap one to unfold it, or use the button at the top left to unfold or fold them all. The sort button beside it sorts A to Z or Z to A. Pages hold whole groups: 25 per page on a phone, 50 elsewhere. When the list has little room, it leaves out the sources, type, copy and PUT columns, so the names stay readable: the details have them.
4. **Details**: tap a path to see its details, beside the list on a large screen, from the bottom on a phone. Tap it again, or use the X button, to close them. With the keyboard, Tab goes from path to path and Enter opens the details. The copy button copies the path.

## The Details of a Path

- **Name and path**: the Signal K display name, else the path's own name, and the full path. A red line says when the path, or some of its sources, are stale.
- **Value**: the value now and, when the path has zones, where it is among them, then one line per zone. For a number with units, **Show as** shows the values and the zones in another unit; this does not change KIP's default units or any widget.
- **Sources**: each source and its value, with KIP's type for the path on the right.
- **Metadata**: only what Signal K defines for the path, in related groups: units; notification methods; PUT support, type, possible values and properties; update contract and timeout; names, description and display scale. Missing units on a number are pointed out. Fields outside the Signal K specification are listed last, under **Out of spec**.
- **Copy path** copies it for a widget's options; **Open in Signal K** opens the Signal K Data Browser.

## Stale Data

When Signal K declares a source's data stale, the source keeps its last value, faded, with a red line and how long ago. When all the sources of a path are stale, the whole row fades, with one red line. Use it to check the timeouts you set in Signal K. See [Stale Data](#/help/stale-data.md).

## Practical Use Cases

- **Validate Raw Data**:
  - Use the Data Inspector to validate raw data and available paths without the constraints that widgets can impose. This is especially useful when setting up new devices or debugging data issues.

- **Verify PUT Support**:
   - Check if a path supports PUT operations. It is required to configure widgets like Switch Panel, Slider, or Multi State Switch.
   - For more details on PUT support and how to use it, refer to the [Updating Signal K Data](#/help/putcontrols.md) help documentation.
   - If you are learning Node-RED flows and want your flow to work with KIP digital switching widgets, continue with [Node-RED Control Flows for KIP Widgets (Beginner Guide)](#/help/nodered-control-flows.md).

- **Troubleshoot Data Issues**:
   - The Data Inspector is a good troubleshooting tool, but it should be used with the Signal K Data Browser when trying to understand raw data and behavior. The combination of these tools provides a more complete picture of the data, its processing, and its behavior.

## Summary

The Data Inspector is an essential tool for managing and understanding the data KIP receives from your Signal K server. With its real-time updates, filters, path details and unit conversion, it provides a comprehensive view of your vessel's data whether you're monitoring performance, configuring widgets, or troubleshooting issues. For deeper analysis and understanding of raw data, pair it with the Signal K Data Browser.
