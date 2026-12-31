const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { ESLint } = require('eslint');
const { PROTECTED } = require('./architecture-owners.cjs');

const ROOT = path.resolve(__dirname, '../..');
const APP = path.join(ROOT, 'src/app');
const eslint = new ESLint({ cwd: ROOT });

/** What `kip/architecture` says of a code, with KIP's own ESLint configuration. */
async function check(file, code) {
  const [result] = await eslint.lintText(code, { filePath: path.join(APP, file) });
  assert.ok(!result.messages.some(({ fatal }) => fatal), JSON.stringify(result.messages));
  return result.messages.filter(({ ruleId }) => ruleId === 'kip/architecture');
}

const inApp = service => `import { inject, Service } from '@angular/core';\n@Service()\nexport class Probe { private readonly x = inject(${service}); }`;
const PAGE = 'kip-ui/pages/options/probe.ts';
const CORE = '../../../core';

const REFUSED = {
  'the writer in a page': [PAGE, `import { ConfigWriterService } from '${CORE}/config/config-writer.service';`],
  'the writer in another service of core/config': ['core/config/probe.ts', `import { ConfigWriterService } from './config-writer.service';`],
  'a renamed import': [PAGE, `import { ConfigWriterService as W } from '${CORE}/config/config-writer.service';`],
  'a whole module': [PAGE, `import * as targets from '${CORE}/config/config-targets';`],
  'a lazy import': [PAGE, `export const x = () => import('${CORE}/config/config-targets');`],
  'an export of it': ['core/config/probe.ts', `export * from './config-targets';`],
  'a named export of it': ['core/config/probe.ts', `export { BrowserProfiles } from './config-targets';`],
  'the applicationData client': ['core/dashboard/probe.ts', `import { ApplicationDataApiClientService } from '../config/application-data-api-client.service';`],
  'the reads with a token': [PAGE, `import { tokenReader } from '${CORE}/config/application-data-api-client.service';`],
  'a second store': ['core/data/probe.ts', `import { signalStore } from '@ngrx/signals';`],
  'localStorage': [PAGE, `export const x = () => localStorage.setItem('a', 'b');`],
  'localStorage through window': ['widgets/label/probe.ts', `export const x = () => window.localStorage.getItem('a');`],
  'localStorage through globalThis, by key': [PAGE, `export const x = () => globalThis['localStorage'];`],
  'localStorage taken from window': [PAGE, `const { localStorage: store } = window;\nexport const x = store;`],
  'sessionStorage': ['core/dashboard/probe.ts', `export const x = () => sessionStorage.clear();`],
  'a second session injector': ['core/ui/probe.ts', `import { createEnvironmentInjector } from '@angular/core';`],
  'location.reload()': [PAGE, `export const x = () => location.reload();`],
  'window.location.reload()': [PAGE, `export const x = () => window.location.reload();`],
  'reloadApp()': [PAGE, `export class Probe { constructor(private readonly app: { reloadApp(): void }) {}\n go() { this.app.reloadApp(); } }`],
  'a device access request': [PAGE, `export const x = (auth: { requestDeviceAccess(): void }) => auth.requestDeviceAccess();`],
  'a snack bar in a widget': ['widgets/label/probe.ts', `import { MatSnackBar } from '@angular/material/snack-bar';`],
  'HttpClient in a widget': ['widgets/label/probe.ts', `import { HttpClient } from '@angular/common/http';`],
  'fetch()': [PAGE, `export const x = () => fetch('/signalk/v1/applicationData/user/kip/13');`],
  'load() of the injected store': [PAGE, `export class Probe { private readonly config = inject(ConfigService);\n go() { this.config.load({}); } }`],
  'load() used before its declaration': [PAGE, `export class Probe { go() { this.config.load({}); }\n private readonly config = inject(ConfigService); }`],
  'load() from an injector': [PAGE, `export const x = injector => injector.get(ConfigService).load({});`],
  'a service of the app that injects one of the session': ['core/platform/probe.ts', inApp('ConfigService')],
  'an older service of the app that does': ['core/platform/probe.ts', inApp('DataService').replace('@Service()', `@Injectable({ providedIn: 'root' })`)]
};

const ALLOWED = {
  'an import type': ['core/config/probe.ts', `import type { ConfigWriterService } from './config-writer.service';\nimport { type ICollection } from './config-targets';`],
  'other names of a shared module': [PAGE, `import { HttpErrorResponse } from '@angular/common/http';\nimport { inject } from '@angular/core';`],
  'the owner': ['core/config/local-config.service.ts', `export const x = () => localStorage.getItem('connectionConfig');`],
  'a local variable of the same name': [PAGE, `export const x = (fetch: () => void) => fetch();`],
  'reload() and load() of something else': [PAGE, `export class Probe { private readonly sounds = inject(SoundService);\n go(menu) { this.sounds.load(); menu.reload(); } }`],
  'ConfigService in a page': [PAGE, `export class Probe { private readonly config = inject(ConfigService);\n go() { this.config.setSettings({}); } }`],
  'a service of the session that injects another': ['core/dashboard/probe.ts', inApp('ConfigService').replace('@Service()', '@Service({ autoProvided: false })')],
  'a service of the app that injects another': ['core/platform/probe.ts', inApp('ToastService')],
  'a spec': ['core/config/probe.spec.ts', `localStorage.clear();`]
};

for (const [name, [file, code]] of Object.entries(REFUSED)) {
  test(`refuses ${name}`, async () => assert.equal((await check(file, code)).length > 0, true));
}
for (const [name, [file, code]] of Object.entries(ALLOWED)) {
  test(`allows ${name}`, async () => assert.deepEqual(await check(file, code), []));
}

test('every owner exists and still needs its exception', async () => {
  for (const entry of PROTECTED) {
    const { owners } = entry;
    entry.owners = [];
    try {
      for (const owner of owners) {
        const found = await check(owner, fs.readFileSync(path.join(APP, owner), 'utf8'));
        assert.ok(found.some(({ message }) => message.endsWith(entry.message)), `${owner} no longer needs: ${entry.message}`);
      }
    } finally {
      entry.owners = owners;
    }
  }
});

test('no comment turns the rule off', () => {
  // A directive without a rule's name turns every rule off.
  const off = /eslint-disable(?:-next-line|-line)?(?=\s*(?:\*\/|--|$)|[^\n]*kip\/)|eslint\s+["']?kip\//m;
  const files = fs.readdirSync(APP, { recursive: true }).filter(file => file.endsWith('.ts'));
  assert.deepEqual(files.filter(file => off.test(fs.readFileSync(path.join(APP, file), 'utf8'))), []);
});
