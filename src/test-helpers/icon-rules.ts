// The rules of KIP's icons (docs/widget-styling.md, "Icon", and docs/app-styling.md, "Icons"), for the specs that check them.

const DRAWING = 'currentColor';
const SHAPES = ['path', 'rect', 'circle', 'ellipse', 'line', 'polyline', 'polygon'];

export interface IconRules {
  /** The second tone: the CSS value of the accent. */
  accent: string;
  /** One more colour that this icon may use. */
  exception?: string;
  /** Whether both tones must be there. */
  twoTones: boolean;
  /** Whether a mask may cut a hole. Not in an icon that the page shows more than once: its copies share the first one's mask. */
  masks: boolean;
}

/** What is not standard in an icon, one sentence for each problem. */
export function iconProblems(svg: Element, { accent, exception, twoTones, masks }: IconRules): string[] {
  if (svg.tagName !== 'svg') return ['not a valid SVG'];

  const parts = [...svg.querySelectorAll('*')];
  const elements = [svg, ...parts];
  const colours = (list: Element[]) => list.flatMap(element => [element.getAttribute('fill'), element.getAttribute('stroke')]).filter(colour => colour !== null);
  const refuse = (list: string[], allowed: string[], what: string) => list.filter(item => !allowed.includes(item)).map(item => `${what} not allowed: ${item}`);
  // In a mask, white and black are not colours: they say what shows and what is cut out.
  const used = colours(elements.filter(element => !element.closest('mask')));
  const inMasks = colours(elements.filter(element => element.closest('mask')));

  return [
    ...(svg.hasAttribute('viewBox') ? [] : ['no viewBox']),
    ...refuse(elements.map(element => element.tagName), ['svg', 'g', ...(masks ? ['defs', 'mask'] : []), ...SHAPES], 'element'),
    ...refuse(used, [DRAWING, accent, 'none', ...(exception ? [exception] : [])], 'colour'),
    ...refuse(inMasks, ['white', 'black', 'none'], 'colour in a mask'),
    ...(svg.querySelector('[style], [class]') ? ['style or class: use attributes'] : []),
    ...(!masks && parts.some(element => element.id) ? ['an id inside the icon'] : []),
    ...(elements.some(element => element.tagName !== 'line' && SHAPES.includes(element.tagName) && !element.closest('[fill]')) ? ['a shape without fill, black in every theme'] : []),
    ...(!twoTones || used.includes(DRAWING) ? [] : [`first tone missing: ${DRAWING}`]),
    ...(!twoTones || used.includes(accent) ? [] : [`second tone missing: ${accent}`])
  ];
}

/** Reads the source of an SVG. A source that is not valid gives an element that `iconProblems` refuses. */
export function parseSvg(source: string): Element {
  return new DOMParser().parseFromString(source, 'image/svg+xml').documentElement;
}
