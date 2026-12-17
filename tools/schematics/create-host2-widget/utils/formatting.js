// JavaScript utility helpers for widget.service.ts mutation formatting & insertion logic

function escapeSingle(str) {
  return str.replace(/'/g, "\\'");
}

function buildWidgetDefinitionObject(selector, className, opts) {
  return `{
    name: '${escapeSingle(opts.title)}',
    description: '${escapeSingle(opts.description)}',
    icon: '${escapeSingle(opts.icon)}',
    minWidth: ${opts.minWidth},
    minHeight: ${opts.minHeight},
    defaultWidth: ${opts.defaultWidth},
    defaultHeight: ${opts.defaultHeight},
    category: '${opts.category}',
    requiredPlugins: [],
    selector: '${selector}',
    componentClassName: '${className}'
  },`;
}

/**
 * Lazy loader entry for `_componentTypeMap`: the component is imported on first use, in its own chunk.
 * The folder is the selector without `widget-`.
 */
function buildLazyLoaderEntry(selector, className) {
  const folder = selector.replace(/^widget-/, '');
  return `${className}: () => import('../../widgets/${folder}/${selector}.component').then(m => m.${className})`;
}

/**
 * Adds the widget's lazy loader to `_componentTypeMap` in widget.service.ts.
 * Throws when the map is not found, so a changed service shape fails loudly instead of skipping registration.
 */
function updateComponentMap(src, selector, className) {
  const mapPattern = /(_componentTypeMap:[^{]*= {)([\s\S]*?)(\n[ \t]*};)/;
  if (!mapPattern.test(src)) {
    throw new Error('_componentTypeMap not found in widget.service.ts; update tools/schematics/create-host2-widget/utils/formatting.js');
  }
  return src.replace(mapPattern, (m, open, inner, close) => {
    if (inner.includes(className + ':')) return m;
    const lines = inner.split('\n');
    while (lines.length && lines[lines.length - 1].trim() === '') lines.pop();
    const last = lines.length - 1;
    if (last >= 0 && lines[last].includes(':') && !lines[last].trimEnd().endsWith(',')) lines[last] = lines[last].trimEnd() + ',';
    lines.push(`    ${buildLazyLoaderEntry(selector, className)}`);
    return open + lines.join('\n') + close;
  });
}

/** Marks the lines inside block or line comments, so commented-out entries are left alone. */
function commentedLines(lines) {
  let inBlock = false;
  return lines.map(line => {
    const trimmed = line.trim();
    const commented = inBlock || trimmed.startsWith('/*') || trimmed.startsWith('//');
    if (!inBlock && line.includes('/*') && !line.slice(line.indexOf('/*')).includes('*/')) inBlock = true;
    else if (inBlock && line.includes('*/')) inBlock = false;
    return commented;
  });
}

/**
 * Inserts the widget's entry into `_widgetDefinition` in widget.service.ts: after the last entry
 * of its category, or at the end. Only the inserted lines (and a missing comma on the entry
 * before) change; the rest of the array, comments included, stays as written.
 * Throws when the array is not found.
 */
function insertDefinitionObject(src, selector, className, opts) {
  const head = /private readonly _widgetDefinition: readonly WidgetDescription\[] = \[\n/.exec(src);
  const tail = head ? /\n\s*\];/.exec(src.slice(head.index + head[0].length)) : null;
  if (!head || !tail) {
    throw new Error('_widgetDefinition not found in widget.service.ts; update tools/schematics/create-host2-widget/utils/formatting.js');
  }
  const bodyStart = head.index + head[0].length;
  const bodyEnd = bodyStart + tail.index;
  const body = src.slice(bodyStart, bodyEnd);
  if (body.includes(`selector: '${selector}'`)) return src;

  const lines = body.split('\n');
  const commented = commentedLines(lines);
  const live = i => !commented[i];
  const closesEntry = i => live(i) && /^\s*},?\s*$/.test(lines[i]);
  const opener = lines.find((l, i) => live(i) && /^\s*{\s*$/.test(l));
  const indent = opener ? opener.match(/^\s*/)[0] : '    ';

  let after = -1;
  const categoryLine = lines.map((l, i) => live(i) && l.includes(`category: '${opts.category}'`) ? i : -1).filter(i => i >= 0).pop();
  if (categoryLine !== undefined) {
    for (let i = categoryLine + 1; i < lines.length && after < 0; i++) if (closesEntry(i)) after = i;
  }
  if (after < 0) {
    for (let i = lines.length - 1; i >= 0 && after < 0; i--) if (closesEntry(i)) after = i;
  }
  if (after >= 0 && !lines[after].trimEnd().endsWith(',')) lines[after] = lines[after].trimEnd() + ',';

  const entry = buildWidgetDefinitionObject(selector, className, opts)
    .split('\n')
    .map((l, i, all) => (i === 0 || i === all.length - 1 ? indent : indent + '  ') + l.trim());
  lines.splice(after + 1, 0, ...entry);
  return src.slice(0, bodyStart) + lines.join('\n') + src.slice(bodyEnd);
}

module.exports = {
  escapeSingle,
  buildWidgetDefinitionObject,
  buildLazyLoaderEntry,
  updateComponentMap,
  insertDefinitionObject,
  commentedLines
};
