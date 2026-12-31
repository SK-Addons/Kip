import { THEME_COLORS, type ITheme } from '../../core/theme/theme.service';

export type AisIconTargetKind = 'moving' | 'fixed';
export type AisIconTargetState = 'confirmed' | 'unconfirmed';
export type AisIconCollisionRisk = 'none' | 'low' | 'high';

export interface AisIconTheme {
  fill?: string;
  fillOpacity?: number;
  strokeOpacity?: number;
  /** Its risk of collision, shown by waves around it. */
  risk: AisIconCollisionRisk;
}

export interface AisIconThemeInput {
  targetKind: AisIconTargetKind;
  targetState: AisIconTargetState;
  isStationary?: boolean;
  collisionRiskRating?: number;
}

/** The name in `ITheme` of each colour variable. */
const THEME_COLOR_NAMES = new Map(Object.entries(THEME_COLORS).map(([name, variable]) => [variable as string, name as keyof ITheme]));

const DEFAULT_SVG_ICON_COLORS = {
  fill: 'var(--kip-grey-color, #b1b1b1)',
  stroke: 'var(--kip-grey-dim-color, #50505f)'
};

const DEFAULT_ICON_SIZE_PX = 24;
const DEFAULT_STROKE_WIDTH = 1.6;
const UNCONFIRMED_OPACITY = 0.4;
const DEFAULT_FILL_OPACITY = 1;
const DEFAULT_STROKE_OPACITY = 1;
const COLLISION_RISK_HIGH_THRESHOLD = 15000;
const COLLISION_RISK_LOW_THRESHOLD = 25000;
/** The colours of a collision risk: the waves around the icon and the target's vector. */
export const RISK_COLORS = {
  low: 'var(--kip-ais-risk-low-color, yellow)',
  high: 'var(--kip-ais-risk-high-color, red)'
} as const satisfies Record<Exclude<AisIconCollisionRisk, 'none'>, string>;
/** Size of an icon with waves, for a vessel of the same size as without: they need room around it. */
const WAVES_ROOM = 1.5;
/** Widths of the strokes that draw the waves, from the outer one in: a wave, then the gap inside it. */
const LOW_RISK_WAVES = [6.8, 3.6];
const HIGH_RISK_WAVES = [12.6, 9.4, ...LOW_RISK_WAVES];

export function buildAisIconTheme(input: AisIconThemeInput): AisIconTheme {
  const isConfirmed = input.targetState === 'confirmed';
  const collisionRisk = isConfirmed ? collisionRiskOf(input.collisionRiskRating) : 'none';

  let fill: string | undefined;
  let fillOpacity: number | undefined;
  let strokeOpacity: number | undefined;

  if (!isConfirmed) {
    fill = DEFAULT_SVG_ICON_COLORS.fill;
    fillOpacity = UNCONFIRMED_OPACITY;
    strokeOpacity = UNCONFIRMED_OPACITY;
  }

  if (isConfirmed && input.isStationary) {
    fillOpacity = 0;
  }

  return { fill, fillOpacity, strokeOpacity, risk: input.targetKind === 'moving' ? collisionRisk : 'none' };
}

/**
 * How much larger an icon is than its vessel: more than 1 when waves surround it.
 *
 * @example width = size * aisIconRoom(theme);
 */
export function aisIconRoom(theme: AisIconTheme): number {
  return theme.risk === 'none' ? 1 : WAVES_ROOM;
}

export function applyAisIconTheme(svg: string, theme: AisIconTheme): string {
  const tokens = resolveIconTokens(svg, theme);
  const sized = applySvgRootSize(svg, DEFAULT_ICON_SIZE_PX * aisIconRoom(theme));
  const withWaves = theme.risk === 'none' ? sized : injectWaves(sized, theme.risk);
  return injectSvgStyle(withWaves, buildSvgTokenStyle(tokens));
}

/**
 * Gives an icon the colours of KIP's theme. The icons take them as anything else in KIP (`var(--kip-green-color, #049931)`),
 * but an image does not see the CSS variables of the page: their values are written in its place.
 *
 * @param svg The icon.
 * @param theme The colours of the theme.
 * @returns The icon, with a colour in place of each variable: its own fallback for one that the theme does not have.
 * @example applyKipColors('<path fill="var(--kip-port-color, #d40000)"/>', theme) // '<path fill="#8F0000"/>'
 */
export function applyKipColors(svg: string, theme: ITheme): string {
  return svg.replace(/var\((--kip-[a-z-]+),\s*([^)]+)\)/g, (_, variable: string, fallback: string) => {
    const name = THEME_COLOR_NAMES.get(variable);
    return (name && theme[name]) || fallback;
  });
}

export function svgToDataUrl(svg: string): string {
  const encoded = encodeURIComponent(svg)
    .replace(/%0A/g, '')
    .replace(/%0D/g, '');
  return `data:image/svg+xml;charset=UTF-8,${encoded}`;
}

/** The level of a collision risk, from its rating in Signal K: the lower, the more risky. None without a rating. */
export function collisionRiskOf(rating?: number): AisIconCollisionRisk {
  if (typeof rating !== 'number' || !Number.isFinite(rating)) return 'none';
  if (rating < COLLISION_RISK_HIGH_THRESHOLD) return 'high';
  if (rating < COLLISION_RISK_LOW_THRESHOLD) return 'low';
  return 'none';
}

function applySvgRootSize(svg: string, sizePx: number): string {
  const size = `${sizePx}px`;
  if (/<svg[^>]*\bwidth=/.test(svg)) {
    svg = svg.replace(/\bwidth="[^"]*"/i, `width="${size}"`);
  } else {
    svg = svg.replace(/<svg\b/i, `<svg width="${size}"`);
  }
  if (/<svg[^>]*\bheight=/.test(svg)) {
    svg = svg.replace(/\bheight="[^"]*"/i, `height="${size}"`);
  } else {
    svg = svg.replace(/<svg\b/i, `<svg height="${size}"`);
  }
  return svg;
}

function resolveIconTokens(svg: string, theme: AisIconTheme) {
  // Token precedence: theme override -> SVG token -> util default. A theme never changes the stroke, its style or its width.
  const existing = extractIconTokens(svg);
  return {
    fill: resolveToken(theme.fill, existing.fill, DEFAULT_SVG_ICON_COLORS.fill),
    stroke: existing.stroke ?? DEFAULT_SVG_ICON_COLORS.stroke,
    strokeDasharray: existing.strokeStyle ?? 'solid',
    strokeWidth: existing.strokeWidth ?? DEFAULT_STROKE_WIDTH,
    fillOpacity: resolveToken(theme.fillOpacity, existing.fillOpacity, DEFAULT_FILL_OPACITY),
    strokeOpacity: resolveToken(theme.strokeOpacity, existing.strokeOpacity, DEFAULT_STROKE_OPACITY)
  };
}

function extractIconTokens(svg: string) {
  return {
    fill: extractCssVar(svg, '--icon-fill'),
    stroke: extractCssVar(svg, '--icon-stroke'),
    strokeStyle: extractCssVar(svg, '--icon-stroke-dasharray'),
    strokeWidth: extractCssVarNumber(svg, '--icon-stroke-width'),
    fillOpacity: extractCssVarNumber(svg, '--icon-fill-opacity'),
    strokeOpacity: extractCssVarNumber(svg, '--icon-stroke-opacity')
  };
}

function extractCssVar(svg: string, name: string): string | undefined {
  const match = svg.match(new RegExp(`${escapeRegExp(name)}:\\s*([^;]+);`, 'i'));
  return match ? match[1].trim() : undefined;
}

function extractCssVarNumber(svg: string, name: string): number | undefined {
  const value = extractCssVar(svg, name);
  if (!value) return undefined;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : undefined;
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function resolveToken<T>(override: T | undefined, existing: T | undefined, fallback: T): T {
  return override ?? existing ?? fallback;
}

function buildSvgTokenStyle(tokens: {
  fill: string;
  stroke: string;
  strokeDasharray: string;
  strokeWidth: number;
  fillOpacity: number;
  strokeOpacity: number;
}): string {
  return [
    ':root {',
    `--icon-fill: ${tokens.fill};`,
    `--icon-fill-opacity: ${clampOpacity(tokens.fillOpacity)};`,
    `--icon-stroke: ${tokens.stroke};`,
    `--icon-stroke-dasharray: ${tokens.strokeDasharray};`,
    `--icon-stroke-width: ${tokens.strokeWidth};`,
    `--icon-stroke-opacity: ${clampOpacity(tokens.strokeOpacity)};`,
    '}'
  ].join('');
}

/**
 * Draws the waves of a collision risk behind the vessel, one for a low risk and two for a high one: its own shape, with
 * wide strokes one over the other. No filter nor blur, which cost a lot on a small device.
 */
function injectWaves(svg: string, risk: 'low' | 'high'): string {
  const box = extractViewBox(svg) ?? { minX: 0, minY: 0, width: 24, height: 24 };
  const shape = extractHull(svg) ?? `<circle cx="${box.minX + box.width / 2}" cy="${box.minY + box.height / 2}" r="${box.width * 0.43}" />`; // a distress beacon is round
  // A mask, so that what is under the radar's icon shows between the waves: white is a wave, black the gap inside it.
  const waves = (risk === 'high' ? HIGH_RISK_WAVES : LOW_RISK_WAVES)
    .map((width, i) => `<g fill="black" stroke-linejoin="round" stroke="${i % 2 ? 'black' : 'white'}" stroke-width="${width}">${shape}</g>`)
    .join('');

  const margin = (WAVES_ROOM - 1) / 2;
  const [x, y, width, height] = [box.minX - box.width * margin, box.minY - box.height * margin, box.width * WAVES_ROOM, box.height * WAVES_ROOM];
  const area = `x="${x}" y="${y}" width="${width}" height="${height}"`;
  const drawn = `<mask id="icon-waves" maskUnits="userSpaceOnUse" ${area}>${waves}</mask><rect class="icon-waves" ${area} fill="${RISK_COLORS[risk]}" mask="url(#icon-waves)" />`;
  return svg
    .replace(/viewBox="[^"]*"/i, `viewBox="${x} ${y} ${width} ${height}"`)
    .replace(/<svg[^>]*>/i, match => `${match}${drawn}`);
}

/** The outline of the vessel, without its colours: what the icon fills with `--icon-fill`, a path or a group of shapes. */
function extractHull(svg: string): string | null {
  const [, tag, attributes, content] = svg.match(/<(path|g)\b([^>]*fill="var\(--icon-fill\)"[^>]*?)\/?>(?:([\s\S]*?)<\/g>)?/i) ?? [];
  if (tag === 'g') return content ?? null;
  const d = attributes?.match(/\sd="([^"]+)"/)?.[1];
  return d ? `<path d="${d}" />` : null;
}

function extractViewBox(svg: string): { minX: number; minY: number; width: number; height: number } | null {
  const match = svg.match(/viewBox="([^"]+)"/i);
  if (!match) return null;
  const parts = match[1].trim().split(/\s+/).map(value => Number(value));
  if (parts.length !== 4 || parts.some(value => !Number.isFinite(value))) return null;
  return { minX: parts[0], minY: parts[1], width: parts[2], height: parts[3] };
}

function injectSvgStyle(svg: string, css: string): string {
  const styleMatch = svg.match(/(<style[^>]*>)([\s\S]*?)(<\/style>)/i);
  if (styleMatch) {
    const [, open, , close] = styleMatch;
    return svg.replace(styleMatch[0], `${open}${css}${close}`);
  }
  return svg.replace(/<svg[^>]*>/i, match => `${match}<style>${css}</style>`);
}

function clampOpacity(value: number): number {
  if (!Number.isFinite(value)) return 1;
  return Math.min(1, Math.max(0, value));
}
