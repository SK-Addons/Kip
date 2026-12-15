import { SchematicTestRunner, UnitTestTree } from '@angular-devkit/schematics/testing';
import { Tree } from '@angular-devkit/schematics';
import { readFileSync } from 'node:fs';
import * as path from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';

const collectionPath = path.join(__dirname, '..', '..', 'collection.json');
const SERVICE = 'src/app/core/services/widget.service.ts';
// The real service, so the test fails when its shape drifts from what the schematic edits.
const serviceSource = readFileSync(path.join(__dirname, '..', '..', '..', '..', SERVICE), 'utf-8');
const WIDGET = 'src/app/widgets/widget-alpha/widget-alpha.component';

describe('create-host2-widget schematic', () => {
  const runner = new SchematicTestRunner('kip-schematics', collectionPath);
  let appTree: UnitTestTree;

  beforeEach(() => {
    appTree = new UnitTestTree(Tree.empty());
    appTree.create(SERVICE, serviceSource);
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
    expect(tree.files.some(f => f.includes('widget-alpha') && (f.endsWith('.template') || f.endsWith('README.md')))).toBe(false);
  });

  it('registers a lazy loader and no static import', async () => {
    const service = read(await run(), SERVICE);
    expect(service).toContain("WidgetAlphaComponent: () => import('../../widgets/widget-alpha/widget-alpha.component').then(m => m.WidgetAlphaComponent)");
    expect(service).not.toMatch(/^import .*WidgetAlphaComponent/m);
    expect(service).not.toContain('WidgetAlphaComponent: WidgetAlphaComponent');
  });

  it('inserts the definition with the given description, icon and category', async () => {
    const service = read(await run({ description: "Shows the boat's alpha", icon: 'numericWidget', registerWidget: 'Gauge' }), SERVICE);
    const entry = service.slice(service.indexOf("name: 'Alpha'"), service.indexOf("selector: 'widget-alpha'"));
    expect(entry).toContain("description: 'Shows the boat\\'s alpha'");
    expect(entry).toContain("icon: 'numericWidget'");
    expect(entry).toContain("category: 'Gauge'");
  });

  it('only adds lines to the service, leaving commented-out entries as they are', async () => {
    const service = read(await run({ registerWidget: 'Gauge' }), SERVICE);
    const withoutComma = (l: string) => l.replace(/,$/, '');
    const result = service.split('\n').map(withoutComma);
    let next = 0;
    for (const line of serviceSource.split('\n').map(withoutComma)) {
      next = result.indexOf(line, next) + 1;
      expect(next, `missing line: ${line}`).toBeGreaterThan(0);
    }
    expect(result.length - serviceSource.split('\n').length).toBe(14); // 1 loader + 13 definition lines
  });

  it('inserts a second widget of the same category after the first', async () => {
    appTree = await run();
    const service = read(await run({ name: 'beta', title: 'Beta' }), SERVICE);
    const alphaIdx = service.indexOf("selector: 'widget-alpha'");
    expect(alphaIdx).toBeGreaterThan(-1);
    expect(service.indexOf("selector: 'widget-beta'")).toBeGreaterThan(alphaIdx);
  });

  it('refuses to overwrite an existing widget', async () => {
    appTree = await run();
    await expect(run()).rejects.toThrow('Widget already exists: widget-alpha');
  });

  it('skips registration when registerWidget is No', async () => {
    const tree = await run({ name: 'gamma', title: 'Gamma', registerWidget: 'No' });
    expect(read(tree, SERVICE)).toBe(serviceSource);
    expect(tree.exists('src/app/widgets/widget-gamma/widget-gamma.component.ts')).toBe(true);
  });

  it('fails loudly when the service no longer has the component map', async () => {
    appTree.overwrite(SERVICE, 'export class WidgetService {}');
    await expect(run()).rejects.toThrow('_componentTypeMap not found');
  });

  it('writes the number path options into DEFAULT_CONFIG', async () => {
    const component = read(await run({ convertUnitTo: 'knots', sampleTime: 500, pathDefault: 'self.navigation.speedOverGround' }), `${WIDGET}.ts`);
    expect(component).toContain("path: 'self.navigation.speedOverGround'");
    expect(component).toContain("convertUnitTo: 'knots'");
    expect(component).toContain('sampleTime: 500');
    expect(component).toContain("displayName: 'Alpha'");
    expect(component).not.toContain('ignoreZones');
  });

  it('shows the unit of a number path after the reading', async () => {
    const tree = await run();
    expect(read(tree, `${WIDGET}.ts`)).toContain('this.units.getSymbol(');
    expect(read(tree, `${WIDGET}.html`)).toContain('[unit]="unit()"');
  });

  it('leaves unit options out for a string path', async () => {
    const tree = await run({ pathType: 'string' });
    const component = read(tree, `${WIDGET}.ts`);
    expect(component).toContain("pathType: 'string'");
    expect(component).not.toContain('convertUnitTo');
    expect(component).toContain('signal<string | null>');
    expect(component).not.toContain('UnitsService');
    expect(read(tree, `${WIDGET}.html`)).not.toContain('[unit]');
  });

  it('adds zone colouring and the ignoreZones option when zones are supported', async () => {
    const tree = await run({ zonesSupport: true });
    const component = read(tree, `${WIDGET}.ts`);
    expect(component).toContain('ignoreZones: false');
    expect(component).toContain('resolveZoneAwareColor');
    expect(read(tree, `${WIDGET}.spec.ts`)).toContain('when zones are ignored');
  });
});
