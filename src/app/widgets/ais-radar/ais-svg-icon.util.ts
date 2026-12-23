export type AisIconTargetKind = 'moving' | 'fixed';
export type AisIconTargetState = 'confirmed' | 'unconfirmed';
export type AisIconCollisionRisk = 'none' | 'low' | 'high';

export interface AisIconTheme {
  fill?: string;
  auraColor?: string;
  auraOpacity?: number;
  fillOpacity?: number;
  strokeOpacity?: number;
  sizePx: number;
}

export interface AisIconThemeInput {
  targetKind: AisIconTargetKind;
  targetState: AisIconTargetState;
  isStationary?: boolean;
  collisionRiskRating?: number;
}

const DEFAULT_SVG_ICON_COLORS = {
  fill: '#b1b1b1',
  stroke: '#50505f'
};

const DEFAULT_ICON_SIZE_PX = 24;
const DEFAULT_STROKE_WIDTH = 1.6;
const UNCONFIRMED_FILL = '#e6e6e6';
const UNCONFIRMED_OPACITY = 0.15;
const DEFAULT_FILL_OPACITY = 1;
const DEFAULT_STROKE_OPACITY = 1;
export const COLLISION_RISK_HIGH_THRESHOLD = 15000;
export const COLLISION_RISK_LOW_THRESHOLD = 25000;
const AURA_OPACITY = 0.9;
const AURA_SIZE_MULTIPLIER = 1.25;

export function buildAisIconTheme(input: AisIconThemeInput): AisIconTheme {
  const isConfirmed = input.targetState === 'confirmed';
  const collisionRisk = isConfirmed ? resolveCollisionRiskFactor(input.collisionRiskRating) : 'none';

  let fill: string | undefined;
  let fillOpacity: number | undefined;
  let strokeOpacity: number | undefined;

  if (!isConfirmed) {
    fill = UNCONFIRMED_FILL;
    fillOpacity = UNCONFIRMED_OPACITY;
    strokeOpacity = UNCONFIRMED_OPACITY;
  }

  if (isConfirmed && input.isStationary) {
    fillOpacity = 0;
  }

  if (input.targetKind === 'moving' && collisionRisk !== 'none') {
    return {
      fill,
      auraColor: collisionRisk === 'high' ? 'red' : 'yellow',
      auraOpacity: AURA_OPACITY,
      fillOpacity,
      strokeOpacity,
      sizePx: Math.round(DEFAULT_ICON_SIZE_PX * AURA_SIZE_MULTIPLIER)
    };
  }

  return { fill, fillOpacity, strokeOpacity, sizePx: DEFAULT_ICON_SIZE_PX };
}

export function applyAisIconTheme(svg: string, theme: AisIconTheme): string {
  const tokens = resolveIconTokens(svg, theme);
  const sized = applySvgRootSize(svg, theme.sizePx);
  const withAura = theme.auraColor ? injectAura(sized) : sized;
  return injectSvgStyle(withAura, buildSvgTokenStyle(tokens));
}

export function svgToDataUrl(svg: string): string {
  const encoded = encodeURIComponent(svg)
    .replace(/%0A/g, '')
    .replace(/%0D/g, '');
  return `data:image/svg+xml;charset=UTF-8,${encoded}`;
}

function resolveCollisionRiskFactor(rating?: number): AisIconCollisionRisk {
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
    auraColor: resolveToken(theme.auraColor, existing.auraColor, 'transparent'),
    auraOpacity: resolveToken(theme.auraOpacity, existing.auraOpacity, 0),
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
    auraColor: extractCssVar(svg, '--icon-aura-color'),
    auraOpacity: extractCssVarNumber(svg, '--icon-aura-opacity'),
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
  auraColor: string;
  auraOpacity: number;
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
    `--icon-aura-color: ${tokens.auraColor};`,
    `--icon-aura-opacity: ${clampOpacity(tokens.auraOpacity)};`,
    `--icon-stroke-width: ${tokens.strokeWidth};`,
    `--icon-stroke-opacity: ${clampOpacity(tokens.strokeOpacity)};`,
    '}'
  ].join('');
}

function injectAura(svg: string): string {
  if (svg.includes('id="icon-aura"') || svg.includes("id='icon-aura'")) return svg;
  const box = extractViewBox(svg) ?? { minX: 0, minY: 0, width: 24, height: 24 };
  const cx = box.minX + box.width / 2;
  const cy = box.minY + box.height / 2;
  const r = Math.min(box.width, box.height) / 2;

  const defs = [
    '<defs>',
    '<radialGradient id="icon-aura" cx="50%" cy="50%" r="50%">',
    '<stop offset="0%" stop-color="var(--icon-aura-color)" stop-opacity="var(--icon-aura-opacity)" />',
    '<stop offset="100%" stop-color="var(--icon-aura-color)" stop-opacity="0" />',
    '</radialGradient>',
    '</defs>'
  ].join('');

  const circle = `<circle class="icon-aura" cx="${cx}" cy="${cy}" r="${r}" fill="url(#icon-aura)" />`;
  return svg.replace(/<svg[^>]*>/i, match => `${match}${defs}${circle}`);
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
