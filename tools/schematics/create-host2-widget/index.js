const { apply, url, template, move, mergeWith, chain, noop } = require('@angular-devkit/schematics');
const { strings } = require('@angular-devkit/core');
const { registerInRegistry } = require('./utils/registry');

const WIDGETS_DIR = 'src/app/widgets';
const WIDGET_REGISTRY = `${WIDGETS_DIR}/widget-registry.ts`;

function createHost2Widget(options) {
  return (tree, ctx) => {
    const debug = !!options.debugLogging;
    if (debug) ctx.logger.info('[widget-schematic] Raw options input: ' + JSON.stringify(options));
    if (debug) ctx.logger.info('[widget-schematic] Using schema x-prompt only (no inquirer).');
    // 'No' leaves the widget out of the registry. Its definition still needs a category.
    const skip = options.registerWidget === 'No';
    const category = skip ? 'Core' : options.registerWidget;

    if (!/^[a-z]/i.test(options.name)) throw new Error('The name must start with a letter: it names the widget in the code');
    const nameDashed = strings.dasherize(options.name);
    const selector = `widget-${nameDashed}`;
    const className = `Widget${strings.classify(options.name)}Component`;
    const configType = `${strings.classify(options.name)}Config`;
    const definitionName = `${strings.camelize(options.name)}Widget`;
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
      configType,
      definitionName,
      category,
      description: options.description || 'TODO: Describe the widget for the Add Widget dialog.',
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
      skip ? noop() : addToRegistry(definitionName, nameDashed),
      logSummary(selector, className, skip)
    ])(tree, ctx);
  };
}

function logSummary(selector, className, skipped) {
  return (_t, ctx) => {
    ctx.logger.info(`✔ Created ${selector} (${className})`);
    ctx.logger.info(skipped ? 'ℹ Not added to widget-registry.ts (registerWidget=no): add its folder to NOT_REGISTERED in widget-registry.spec.ts' : '✔ Added to widget-registry.ts');
  };
}

function addToRegistry(definitionName, folder) {
  return (tree) => {
    if (!tree.exists(WIDGET_REGISTRY)) throw new Error(`${WIDGET_REGISTRY} not found`);
    tree.overwrite(WIDGET_REGISTRY, registerInRegistry(tree.read(WIDGET_REGISTRY).toString('utf-8'), definitionName, folder));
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

