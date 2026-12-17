/**
 * Engine alarm lamp icons on a 24 x 24 grid. Strokes use currentColor; `fill` parts are solid.
 */
export type EngineIconKind = 'oil' | 'temp' | 'volts' | 'fuel' | 'engine';

export interface EngineIconPart {
  d: string;
  /** Solid shape rather than an outline. */
  fill?: boolean;
}

export const ENGINE_ICONS: Record<EngineIconKind, EngineIconPart[]> = {
  // Oil can, as on an engine warning lamp: handle, body, filler cap, long spout and a drip.
  oil: [
    { d: 'M5 12h7l1.5-1.5h2l6-3v1.2L15 14v5H5z' },
    { d: 'M8 12v-2h3v2' },
    { d: 'M5 13.5H2.5v3H5' },
    { d: 'M21.5 11.2c.9 1.2.9 2.1 0 2.8-.9-.7-.9-1.6 0-2.8z', fill: true },
  ],
  // Thermometer over water.
  temp: [
    { d: 'M12 3v10' },
    { d: 'M12 19.5a3 3 0 1 0 0-6 3 3 0 0 0 0 6z', fill: true },
    { d: 'M3 22c1.5-1 3-1 4.5 0s3 1 4.5 0 3-1 4.5 0 3 1 4.5 0' },
  ],
  // Battery with + and - terminals (charging / alternator voltage).
  volts: [
    { d: 'M3 8h18v11H3z' },
    { d: 'M7 5v3M17 5v3' },
    { d: 'M6 13.5h4M14 13.5h4M16 11.5v4' },
  ],
  // Fuel pump.
  fuel: [
    { d: 'M4 21V4h10v17z' },
    { d: 'M6.5 6.5h5v4h-5z' },
    { d: 'M14 9l4 3v6a1.5 1.5 0 0 0 3 0V9l-3-3' },
  ],
  // Engine block (check engine).
  engine: [
    { d: 'M2 10h3V8h8v2h4l3 3v6h-3l-2 3H8l-3-3H2z' },
    { d: 'M7 6h6' },
  ],
};
