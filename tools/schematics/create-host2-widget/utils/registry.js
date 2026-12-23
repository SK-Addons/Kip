// Edits src/app/widgets/widget-registry.ts.

/**
 * Adds a widget to the registry: its import after the last one of a widget, its entry at the end of the list.
 * Throws when either place is not found, so a changed registry fails loudly instead of leaving the widget out.
 */
function registerInRegistry(src, definitionName, folder) {
  const imports = [...src.matchAll(/^import .* from '\.\/.*';\n/gm)];
  const list = /(WIDGET_REGISTRY: readonly WidgetDefinition\[] = \[\n[\s\S]*?)(^\];)/m;
  if (!imports.length || !list.test(src)) {
    throw new Error('WIDGET_REGISTRY not found in widget-registry.ts; update tools/schematics/create-host2-widget/utils/registry.js');
  }
  if (new RegExp(`\\b${definitionName}\\b`).test(src)) throw new Error(`${definitionName} is already in widget-registry.ts: choose another name`);
  const last = imports[imports.length - 1];
  const end = last.index + last[0].length;
  const withImport = `${src.slice(0, end)}import { ${definitionName} } from './${folder}/widget-${folder}.definition';\n${src.slice(end)}`;
  return withImport.replace(list, (_match, entries, close) => `${entries}  ${definitionName},\n${close}`);
}

module.exports = { registerInRegistry };
