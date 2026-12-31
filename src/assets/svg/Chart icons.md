# Icon colors

The icons take KIP's colours, as `var(--kip-green-color, #049931)`: the fallback is for an icon shown outside the radar. `applyKipColors()` (`ais-svg-icon.util.ts`) writes the values of the theme, so an icon follows the light theme and the red night mode. Only black is written as is.

## States
- Lost/unconfirmed (stale data): stroke and fill reduced opacity 
- High collision Risk (`ais-risk-high`): two red waves around the vessel, in its own shape, and a red vector
- Low collision Risk (`ais-risk-low`): one yellow wave around the vessel, and a yellow vector. In red night mode, both risks have the same bright red (`styles/theme/_tokens.scss`): the number of waves tells them apart
- stationary vessel: transparent fill color
- Focussed Vessel: Fluorescent Blue selected square or circle 
- Vessel marked as "Buddy": fluorescent green

## Vessels
### Own Ship
- Vessel associated Signal K "self": Orange

### Target vessels (confirmed): grey fill color (`grey`). Border color based on type:
- Wing in Ground (AIS type 20-29) - Yellow (`yellow`)
- Fishing (AIS type 30) - Orange (`orange`)
- Military - Green fill (`green-dim`)
- Pleasure (AIS type 36-37) - Pink (`pink`)
- High Speed Vessel (AIS type 40-49) - Yellow (`yellow`)
- Tug, Towing, Port Tender, Medical Transport, Diving Ops, Noncombatant ship, Anti-pollution equipment - Blue (`blue`)
- Passenger Vessel (AIS type 60-69) - Blue (`blue`)
- Cargo Vessel (AIS type 70-79) - Green (`green`)
- Tanker Vessel (AIS type 80-89)- Red (`zone-alarm`)
- Reserved, Unspecified, Spare, Other  (AIS type 0-9 38-39, 10-19, 56-57, 90-99)- Grey (`grey-dim`)
- *Unknown type: red question mark (`zone-emergency`)

## buoys and marks
