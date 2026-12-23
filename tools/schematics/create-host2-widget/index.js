const { apply, url, template, move, mergeWith, chain, noop } = require('@angular-devkit/schematics');
const { strings } = require('@angular-devkit/core');
const { updateComponentMap, insertDefinitionObject } = require('./utils/formatting');

const WIDGETS_DIR = 'src/app/widgets';
const WIDGET_SERVICE = 'src/app/core/dashboard/widget.service.ts';

function createHost2Widget(options) {
  return (tree, ctx) => {
    const debug = !!options.debugLogging;
    if (debug) ctx.logger.info('[widget-schematic] Raw options input: ' + JSON.stringify(options));
    if (debug) ctx.logger.info('[widget-schematic] Using schema x-prompt only (no inquirer).');
    // Normalize registerWidget (case-insensitive). 'no' => skip service update.
    const rawReg = (options.registerWidget || '').trim();
    const lower = rawReg.toLowerCase();
    const skip = lower === 'no';
    const normalizedCategory = skip ? 'no' : capitalizeCategory(lower);
    if (debug) ctx.logger.info(`[widget-schematic] registerWidget raw='${rawReg}' lower='${lower}' => normalized='${normalizedCategory}' skip=${skip}`);

    const nameDashed = strings.dasherize(options.name);
    const selector = `widget-${nameDashed}`;
    const className = `Widget${strings.classify(options.name)}Component`;
    const widgetFolder = `${WIDGETS_DIR}/${nameDashed}`;
    if (tree.exists(`${widgetFolder}/${selector}.component.ts`)) {
      throw new Error(`Widget already exists: ${selector}`);
    }
    const isNumber = options.pathType === 'number';
    const templateCtx = {
      ...strings,
      ...options,
      nameDashed,
      selector,
      className,
      sq: singleQuoted,
      zonesSupport: !!options.zonesSupport,
      todoBlock: options.todoBlock !== false,
      pathDefault: options.pathDefault || null,
      convertUnitTo: options.convertUnitTo || 'unitless',
      sampleTime: options.sampleTime ?? 1000,
      isNumber,
      ...sampleFor(options.pathType),
    };
    const tplSource = apply(url('./files/widget'), [template(templateCtx), move(widgetFolder)]);
    const specSource = options.addSpec !== false ? apply(url('./files/spec'), [template(templateCtx), move(widgetFolder)]) : null;

    return chain([
      mergeWith(tplSource),
      specSource ? mergeWith(specSource) : noop(),
      stripTemplateSuffixRule(widgetFolder),
      !skip ? updateWidgetService(selector, className, { ...options, category: normalizedCategory, debugLogging: debug }) : noop(),
      logSummary(selector, className, normalizedCategory)
    ])(tree, ctx);
  };
}

function logSummary(selector, className, registerMode) {
  return (_t, ctx) => {
    ctx.logger.info(`✔ Created ${selector} (${className})`);
    if (registerMode !== 'no') ctx.logger.info('✔ WidgetService updated');
    else ctx.logger.info('ℹ Skipped WidgetService update (registerWidget=no)');
  };
}

function capitalizeCategory(lower) {
  switch (lower) {
    case 'core': return 'Core';
    case 'gauge': return 'Gauge';
    case 'component': return 'Component';
    case 'racing': return 'Racing';
    default: return lower; // includes 'no' or any unexpected value
  }
}

function updateWidgetService(selector, className, opts) {
  return (tree, ctx) => {
    if (!tree.exists(WIDGET_SERVICE)) {
      ctx.logger.warn('WidgetService not found; skipping auto-registration');
      return tree;
    }
    if (opts.debugLogging) ctx.logger.info('[widget-schematic] Updating WidgetService for ' + className);
    let updated = tree.read(WIDGET_SERVICE).toString('utf-8');
    updated = updateComponentMap(updated, selector, className);
    if (opts.debugLogging) ctx.logger.info('[widget-schematic] After component map update.');
    updated = insertDefinitionObject(updated, selector, className, {
      title: opts.title || opts.name || className,
      description: opts.description || 'TODO: Describe the widget for the Add Widget dialog.',
      icon: opts.icon || 'placeholder-icon',
      category: opts.category || 'Core',
      minWidth: 1,
      minHeight: 1,
      defaultWidth: 4,
      defaultHeight: 6,
    });
    if (opts.debugLogging) ctx.logger.info('[widget-schematic] After definition insertion.');
    tree.overwrite(WIDGET_SERVICE, updated);
    return tree;
  };
}

/** A JavaScript single-quoted string literal for generated code. */
function singleQuoted(value) {
  return `'${String(value).replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`;
}

/** A sample value for the path type and the text the generated widget shows for it, for the generated spec. */
function sampleFor(pathType) {
  switch (pathType) {
    case 'string': return { valueType: 'string', sampleValue: "'Sample text'", sampleText: 'Sample text' };
    case 'boolean': return { valueType: 'boolean', sampleValue: 'true', sampleText: 'true' };
    case 'Date': return { valueType: 'string', sampleValue: "'2026-01-02T03:04:05.000Z'", sampleText: '2026-01-02T03:04:05.000Z' };
    default: return { valueType: 'number', sampleValue: '12.34', sampleText: '12.3' };
  }
}

function stripTemplateSuffixRule(widgetFolder) {
  return (tree) => {
    const visit = (dirPath) => {
      const dir = tree.getDir(dirPath);
      dir.subfiles.forEach(fileName => {
        if (fileName.endsWith('.template')) {
          const fullPath = `${dirPath}/${fileName}`;
          const newPath = fullPath.replace(/\.template$/, '');
          const content = tree.read(fullPath);
          if (content) {
            if (!tree.exists(newPath)) tree.create(newPath, content);
            tree.delete(fullPath);
          }
        }
      });
      dir.subdirs.forEach(sub => visit(`${dirPath}/${sub}`));
    };
    if (tree.getDir(widgetFolder)) visit(widgetFolder);
    return tree;
  };
}

exports.createHost2Widget = createHost2Widget;

