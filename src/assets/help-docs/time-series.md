## Historical Widget Data

KIP is primarily designed for live sailing data. To make charts useful immediately and provide easy access to recent widget history, KIP includes a purpose-built history feature called **Time-Series**.

The **Time-Series** feature manages data capture and pruning. It uses that data to:
1. Pre-seed Data Chart and Wind Trends so they show recent trends immediately.
2. Automatically provide a historical view for widgets in your dashboards that use numeric value paths.

It is meant for users who need simple, short-term history with:
* No extra configuration
* No plugin to install
* No data capture, storage rules, or retention policies to manage

It is designed for quick, hassle-free trend history, not data engineering.

## Time-Series
- Works automatically with your dashboards and widgets.
- Stores only the data KIP needs for widget history and chart startup.
- Keeps a small rolling history and removes older data.
- If you change widget configuration, KIP automatically adds, updates, or removes capture and retention rules.

### What Time-Series Does Not Do
- KIP’s built-in Time-Series is not a full data-logging solution. You cannot manually define capture paths, sampling policies, long-term retention, or advanced rules. For that, use another plugin with an external History API provider (see [History-API Provider](#/help/history-api.md).
- A quick trend chart offers **a fixed set** of time windows: the last 15 minutes, 1 hour, 8 hours, or 24 hours. If you need more flexible analytics, use purpose-built platforms such as Grafana.

## Accessing Time-Series
Access the Time-Series chart directly from a locked dashboard:

- **Touch devices:** Two-finger tap a numeric value widget.
- **Desktop / mouse:** Right-click a numeric value widget or two-finger click on trackpads.

The Time-Series chart displays recorded data only (no live stream overlay).

## Supported Widgets
Most widgets that use numeric paths support Time-Series, including Horizon, Battery Monitor, Solar, and similar numeric-based widgets.

### Chart Type Widgets Support
Time-Series automatically captures data according to each chart widget configuration and uses it to seed charts.

#### Data Chart Widget
- **Supported:** Yes, fully seeded with history data.
- **Requirements:** Time scale must be minutes or longer.

#### Wind Trends Widget
- **Supported:** Yes, fully seeded with history data.
- **Requirements:** Time span of `5 minutes` or `30 minutes`.

#### Numeric Widget's Mini Chart
- **Supported:** No. Mini charts use very short time windows (12 seconds) and skip history seeding.
- Once its dashboard has been shown, a mini chart keeps recording live data, also while another dashboard is shown and from KIP's next start on, so the chart is full when you come back to it.

## Time-Series Technical Requirements
- Node.js v20.5.0+: The built-in automatic Time-Series feature (integrated data management) uses `node:sqlite`, released in Node.js v20.5.0.
- Signal K v2.22.1+: The history query service uses History API v2, introduced in Signal K v2.22.1.

## Configuration Options
>The Time-Series feature is designed to work automatically without configuration. However, you can customize its behavior or disable it if you prefer not to use this feature or to use a different History API provider.

There are two places to configure it:
1. **On the server** (an administrator): the KIP plugin, in the Signal K Admin UI under Server → Plugin Config → KIP. Turn off the series recording there if you record history with another provider and do not want KIP to record it too.
2. **On each display**: **Options › Display**, Widgets section:
   - **Quick trend charts**: the chart of a widget's recent data (two-finger tap, mouse right-click, or two-finger click on trackpads). Turned off, no widget opens it.
   - **Trend data source**, under it: **KIP recordings** is the history KIP records; **Server's default history provider** is the History API provider chosen in Signal K (see [History-API Provider](#/help/history-api.md)). KIP recordings is greyed when the KIP plugin is not a provider on the server.

Changing these settings on a display does not change the server.

### Using Other History Provider For Greater Flexibility(advanced)

Choose **Server's default history provider** on a display to read history from another History API provider, such as signalk-to-influxdb2. You then manage data capture and retention in that provider, and it must record the paths your widgets show.

See [History-API Provider](#/help/history-api.md) for details.

## Questions or Issues?

- Refer to [History-API Provider](#/help/history-api.md) to learn how to use other History API providers.
- For general questions or issues, see the Contact-Us help page. The KIP community is active on Discord and GitHub.
