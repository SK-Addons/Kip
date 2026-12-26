import { SchematicTestRunner, UnitTestTree } from '@angular-devkit/schematics/testing';
import { Tree } from '@angular-devkit/schematics';
import { readFileSync } from 'node:fs';
import * as path from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';

const collectionPath = path.join(__dirname, '..', '..', 'collection.json');
const REGISTRY = 'src/app/widgets/widget-registry.ts';
// The real registry, so the test fails when its shape drifts from what the schematic edits.
const registrySource = readFileSync(path.join(__dirname, '..', '..', '..', '..', REGISTRY), 'utf-8');
const WIDGET = 'src/app/widgets/alpha/widget-alpha.component';
const CONFIG = 'src/app/widgets/alpha/widget-alpha.config.ts';
const DEFINITION = 'src/app/widgets/alpha/widget-alpha.definition.ts';

describe('create-host2-widget schematic', () => {
  const runner = new SchematicTestRunner('kip-schematics', collectionPath);
  let appTree: UnitTestTree;

  beforeEach(() => {
    appTree = new UnitTestTree(Tree.empty());
    appTree.create(REGISTRY, registrySource);
  });

  function run(options: Record<string, unknown> = {}): Promise<UnitTestTree> {
    return runner.runSchematic('create-host2-widget', {
      name: 'alpha', title: 'Alpha', registerWidget: 'Core',
      ...options
    }, appTree);
  }

  function read(tree: UnitTestTree, file: string): string {
    return tree.readContent(file);
  }

  it('generates the component, template, styles and spec, without a README', async () => {
    const tree = await run();
    for (const ext of ['ts', 'html', 'scss', 'spec.ts']) {
      expect(tree.exists(`${WIDGET}.${ext}`)).toBe(true);
    }
    expect(tree.exists(CONFIG)).toBe(true);
    expect(tree.exists(DEFINITION)).toBe(true);
    expect(tree.exists('src/app/widgets/alpha/widget-alpha.icon.svg')).toBe(true);
    expect(tree.files.some(f => f.includes('widget-alpha') && (f.endsWith('.template') || f.endsWith('README.md')))).toBe(false);
  });

  it('describes the widget in its definition, which loads the component on first use', async () => {
    const definition = read(await run({ description: "Shows the boat's alpha", registerWidget: 'Gauge' }), DEFINITION);
    expect(definition).toContain('export const alphaWidget: WidgetDefinition');
    expect(definition).toContain("selector: 'widget-alpha'");
    expect(definition).toContain("name: 'Alpha'");
    expect(definition).toContain("description: 'Shows the boat\\'s alpha'");
    expect(definition).toContain("import icon from './widget-alpha.icon.svg';");
    expect(definition).toContain("category: 'Gauge'");
    expect(definition).toContain("import * as config from './widget-alpha.config';");
    expect(definition).toMatch(/^  config,$/m);
    expect(definition).not.toMatch(/minWidth|minHeight|defaultWidth|defaultHeight/);
    expect(definition).toContain("load: () => import('./widget-alpha.component').then(m => m.WidgetAlphaComponent)");
    expect(definition).not.toMatch(/^import .*component'/m);
  });

  it('adds its import and its entry to the registry, and nothing else', async () => {
    appTree = await run({ name: 'wind-rose', title: 'Wind Rose' });
    const registry = read(await run({ name: 'beta', title: 'Beta' }), REGISTRY);
    expect(registry).toContain("import { windRoseWidget } from './wind-rose/widget-wind-rose.definition';\nimport { betaWidget } from './beta/widget-beta.definition';\n\n");
    expect(registry).toMatch(/\n {2}windRoseWidget,\n {2}betaWidget,\n\];/);
    expect(registry.split('\n').filter(line => !/(windRose|beta)Widget/.test(line)).join('\n')).toBe(registrySource);
  });

  it('refuses to overwrite an existing widget', async () => {
    appTree = await run();
    await expect(run()).rejects.toThrow('Widget already exists: widget-alpha');
  });

  it.each([['3d-view', 'must start with a letter'], ['group', 'already in widget-registry.ts']])('refuses the name %s', async (name, message) => {
    await expect(run({ name })).rejects.toThrow(message);
  });

  it('skips registration when registerWidget is No', async () => {
    const tree = await run({ name: 'gamma', title: 'Gamma', registerWidget: 'No' });
    expect(read(tree, REGISTRY)).toBe(registrySource);
    expect(tree.exists('src/app/widgets/gamma/widget-gamma.component.ts')).toBe(true);
  });

  it('fails loudly when the registry no longer has its list', async () => {
    appTree.overwrite(REGISTRY, 'export const nothing = [];');
    await expect(run()).rejects.toThrow('WIDGET_REGISTRY not found');
  });

  it('writes the number path options into DEFAULT_CONFIG', async () => {
    const config = read(await run({ convertUnitTo: 'knots', sampleTime: 500, pathDefault: 'self.navigation.speedOverGround' }), CONFIG);
    expect(config).toContain("path: 'self.navigation.speedOverGround'");
    expect(config).toContain("convertUnitTo: 'knots'");
    expect(config).toContain('sampleTime: 500');
    expect(config).toContain("displayName: 'Alpha'");
    expect(config).not.toContain('ignoreZones');
    expect(config).toContain("  { kind: 'group', label: 'Readout', options: [DECIMAL_PLACES] }\n];");
    expect(config).toContain("signalKPath: { description: 'Alpha', pathType: 'number', showPathSkUnitsFilter: true }");
    expect(config).not.toContain('isPathConfigurable');
  });

  it('declares no options of its own for a string path: KIP gives the label and the colour', async () => {
    const config = read(await run({ pathType: 'string' }), CONFIG);
    expect(config).toContain("color: 'contrast'");
    expect(config).not.toContain('export const OPTIONS');
  });

  it('shows the unit of a number path after the reading', async () => {
    const tree = await run();
    expect(read(tree, `${WIDGET}.ts`)).toContain('this.units.getSymbol(');
    expect(read(tree, `${WIDGET}.html`)).toContain('[unit]="unit()"');
  });

  it('leaves unit options out for a string path', async () => {
    const tree = await run({ pathType: 'string' });
    const component = read(tree, `${WIDGET}.ts`);
    const config = read(tree, CONFIG);
    expect(config).toContain("pathType: 'string'");
    expect(config).not.toContain('convertUnitTo');
    expect(component).toContain('signal<string | null>');
    expect(component).not.toContain('UnitsService');
    expect(read(tree, `${WIDGET}.html`)).not.toContain('[unit]');
  });

  it('adds zone colouring and the ignoreZones option when zones are supported', async () => {
    const tree = await run({ zonesSupport: true });
    const component = read(tree, `${WIDGET}.ts`);
    expect(read(tree, CONFIG)).toContain('ignoreZones: false');
    expect(component).toContain('resolveZoneAwareColor');
    expect(read(tree, `${WIDGET}.spec.ts`)).toContain('when zones are ignored');
  });
});
