import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { cwd } from 'node:process';
// Mark global test flag before anything else so app code can detect test context
// eslint-disable-next-line @typescript-eslint/no-explicit-any
(window as any).__KIP_TEST__ = true;

// jsdom in this unit-test runner ships WITHOUT Web Storage, so `localStorage`/`sessionStorage`
// are undefined. Any service that reads localStorage in its constructor (AuthenticationService,
// LocalConfigService, StorageService, …) throws "Cannot read properties of undefined (reading
// 'getItem')" and every spec that builds that real service fails. Provide an in-memory polyfill.
if (typeof globalThis.localStorage === 'undefined') {
  class MemoryStorage implements Storage {
    private store = new Map<string, string>();
    get length(): number { return this.store.size; }
    clear(): void { this.store.clear(); }
    getItem(key: string): string | null { return this.store.has(key) ? this.store.get(key)! : null; }
    key(index: number): string | null { return Array.from(this.store.keys())[index] ?? null; }
    removeItem(key: string): void { this.store.delete(key); }
    setItem(key: string, value: string): void { this.store.set(key, String(value)); }
  }
  for (const name of ['localStorage', 'sessionStorage']) {
    const value = new MemoryStorage();
    Object.defineProperty(globalThis, name, { configurable: true, value });
    if (typeof window !== 'undefined') {
      Object.defineProperty(window, name, { configurable: true, value });
    }
  }
}
// Neutralize hard navigation that break Karma connection
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const loc: any = window.location;
try {
  Object.defineProperty(window, 'location', {
    configurable: true,
    value: {
      ...loc,
      reload: () => { console.warn('[TEST] location.reload() called'); },
      replace: () => { console.warn('[TEST] location.replace() called'); }
    }
  });
} catch { /* ignore if not allowed */ }

if (!('fonts' in document)) {
  Object.defineProperty(document, 'fonts', {
    configurable: true,
    value: {
      status: 'loaded',
      ready: Promise.resolve(),
      add: () => undefined,
    },
  });
}

if (typeof window.matchMedia !== 'function') {
  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    value: (query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addListener: () => undefined,
      removeListener: () => undefined,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
      dispatchEvent: () => false,
    }),
  });
}

if (typeof globalThis.ResizeObserver === 'undefined') {
  class TestResizeObserver {
    constructor(private readonly callback?: ResizeObserverCallback) {}

    observe(target: Element): void {
      this.callback?.([
        {
          target,
          contentRect: target.getBoundingClientRect?.() ?? new DOMRectReadOnly(0, 0, 0, 0),
        } as ResizeObserverEntry,
      ], this as unknown as ResizeObserver);
    }

    unobserve(): void {}

    disconnect(): void {}
  }

  Object.defineProperty(globalThis, 'ResizeObserver', {
    configurable: true,
    value: TestResizeObserver,
    writable: true,
  });
}

const createCanvasContextStub = (): CanvasRenderingContext2D => {
  const gradient = { addColorStop: () => undefined };
  const baseContext: Record<string, unknown> = {
    save: () => undefined,
    restore: () => undefined,
    scale: () => undefined,
    rotate: () => undefined,
    translate: () => undefined,
    transform: () => undefined,
    setTransform: () => undefined,
    resetTransform: () => undefined,
    clearRect: () => undefined,
    fillRect: () => undefined,
    strokeRect: () => undefined,
    beginPath: () => undefined,
    closePath: () => undefined,
    moveTo: () => undefined,
    lineTo: () => undefined,
    arc: () => undefined,
    stroke: () => undefined,
    fill: () => undefined,
    fillText: () => undefined,
    strokeText: () => undefined,
    drawImage: () => undefined,
    clip: () => undefined,
    setLineDash: () => undefined,
    getLineDash: () => [],
    measureText: (text: string) => ({ width: String(text).length * 8 }),
    getTransform: () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }),
    createLinearGradient: () => gradient,
    createRadialGradient: () => gradient,
    createPattern: () => null,
    getImageData: () => ({ data: new Uint8ClampedArray(), width: 0, height: 0 }),
    putImageData: () => undefined,
  };

  return new Proxy(baseContext, {
    get(target, prop) {
      if (prop in target) {
        return target[prop as keyof typeof target];
      }

      return () => undefined;
    },
    set(target, prop, value) {
      target[prop as string] = value;
      return true;
    },
  }) as unknown as CanvasRenderingContext2D;
};

Object.defineProperty(HTMLCanvasElement.prototype, 'getContext', {
  configurable: true,
  value: () => createCanvasContextStub(),
});

Object.defineProperty(HTMLMediaElement.prototype, 'play', {
  configurable: true,
  value: () => Promise.resolve(),
});

Object.defineProperty(HTMLMediaElement.prototype, 'pause', {
  configurable: true,
  value: () => undefined,
});
// Vitest makes addEventListener() accept the AbortSignal of Node in the main window only: do the same in iframes.
const contentWindow = Object.getOwnPropertyDescriptor(HTMLIFrameElement.prototype, 'contentWindow')?.get;
const patchedPages = new WeakSet<Window>();
Object.defineProperty(HTMLIFrameElement.prototype, 'contentWindow', {
  configurable: true,
  get(this: HTMLIFrameElement): Window | null {
    const page: Window | null = contentWindow?.call(this) ?? null;
    if (!page || patchedPages.has(page)) return page;
    patchedPages.add(page);
    const add = page.addEventListener.bind(page);
    page.addEventListener = (type: string, listener: EventListenerOrEventListenerObject, options?: boolean | AddEventListenerOptions) => {
      const { signal, ...others } = typeof options === 'object' ? options : { capture: options };
      if (signal?.aborted) return;
      add(type, listener, others);
      signal?.addEventListener('abort', () => page.removeEventListener(type, listener, others));
    };
    return page;
  },
});
import './test-shims/steelseries-shim';
import { sessionOf } from './test-helpers/session.test-helper';
// Global test configuration (providers, stubs) inlined to avoid module resolution issues.
import { provideHttpClient, withInterceptorsFromDi } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { RouterTestingModule } from '@angular/router/testing';
import { MATERIAL_ANIMATIONS } from '@angular/material/core';
import { MatIconModule, MatIconRegistry } from '@angular/material/icon';
import { DomSanitizer } from '@angular/platform-browser';
import { MatDialogRef } from '@angular/material/dialog';
import { MatBottomSheetRef, MAT_BOTTOM_SHEET_DATA } from '@angular/material/bottom-sheet';
import { MAT_DIALOG_DATA } from '@angular/material/dialog';
import { UnitsService } from './app/core/services/units.service';
import { AppNetworkInitService } from './app/core/services/app-initNetwork.service';
import { AuthenticationService } from './app/core/session/authentication.service';
import { ActivatedRoute } from '@angular/router';
import { BehaviorSubject, Subject } from 'rxjs';
import { ReactiveFormsModule, FormGroupDirective, FormGroup } from '@angular/forms';
// Note: Avoid globally providing directive stubs for Host2 directives because it breaks their own specs.
// If a specific spec needs them, it should declare/provide local stubs in that spec.
import { SignalKConnectionService } from './app/core/services/signalk-connection.service';
import { ConnectionStateMachine } from './app/core/services/connection-state-machine.service';
import { PluginConfigClientService } from './app/core/services/plugin-config-client.service';
import { WidgetRuntimeDirective } from './app/core/directives/widget-runtime.directive';
import { WidgetDataDirective } from './app/core/directives/widget-data.directive';
import { ENVIRONMENT_INITIALIZER, signal, inject as diInject, provideZonelessChangeDetection } from '@angular/core';
import type { IWidgetPath, IWidgetSvcConfig } from './app/core/interfaces/widgets-interface';
import type {
  IPluginApiCapabilities,
  IPluginApiResult,
  IPluginConfigSaveResult,
  ISignalkPlugin,
} from './app/core/interfaces/signalk-plugin-config.interfaces';
// Global provider setup (HttpClient, RouterTestingModule, animation & material stubs, etc.)
import { TestBed } from '@angular/core/testing';
import type { Provider } from '@angular/core';

// NOTE: initTestEnvironment is handled by the Angular CLI (@angular/build:unit-test) via its
// internal init-testbed.js setup file. We must NOT call it here to avoid NG0400 platform conflict.

function readTestIconsSvg(): string {
  const basePath = cwd() || process.cwd() || '.';
  return readFileSync(join(basePath, 'src/assets/svg/icons.svg'), 'utf-8');
}

// Note: Icon sprite registration happens in ENVIRONMENT_INITIALIZER and/or per-spec helper.
// Note: Keep logs strict, but apply a very narrow filter for known MatIcon noise only.
// Test-only console.error filter: hide the specific MatIconRegistry noise for ':dashboard-dashboard'
// without suppressing other errors. This avoids distracting lines when suites run in groups.
(() => {
  try {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const origError = (console.error as any).bind(console);
    // Match only the MatIcon failure format that includes a leading-colon icon name (empty namespace)
    // Examples seen: (a) "Error retrieving icon :dashboard-dashboard! ..."
    //                (b) ['ERROR', Error('Error retrieving icon :troubleshoot! ...'), ...]
    //                (c) other icons like ':remote-control'
    const colonMatIconMsg = /^Error retrieving icon\s*:[A-Za-z0-9_-]+\b/i;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (console.error as any) = (...args: any[]) => {
      try {
        const first = args?.[0];
        const second = args?.[1];
        // Case (a): first arg is the string message
  if (typeof first === 'string' && colonMatIconMsg.test(first)) return;
        // Case (b): first arg is 'ERROR' and second is an Error with the message
  if (first === 'ERROR' && second instanceof Error && typeof second.message === 'string' && colonMatIconMsg.test(second.message)) return;
      } catch { /* fall through to original */ }
      return origError(...args);
    };
  } catch { /* ignore */ }
})();
class MatBottomSheetRefStub { dismiss(): void { /* noop */ } }
class MatDialogRefStub { close(): void { /* noop */ } }
class AppNetworkInitServiceStub {
  private _bootstrapStatusSubject = new BehaviorSubject<'starting' | 'ready' | 'degraded'>('ready');
  private _bootstrapIssueSubject = new BehaviorSubject<{ reason: 'none' | 'missing-shared-config' | 'network-unreachable' | 'unauthorized' | 'unknown'; statusCode?: number; sharedConfigName?: string; legacyUpgradeAvailable?: boolean }>({ reason: 'none' });

  public bootstrapStatus$ = this._bootstrapStatusSubject.asObservable();
  public bootstrapIssue$ = this._bootstrapIssueSubject.asObservable();
  public completeFirstStart(): void { this._bootstrapIssueSubject.next({ reason: 'none' }); this._bootstrapStatusSubject.next('ready'); }
}
class AuthenticationServiceStub {
  // Minimal stub surface for tests that inject AuthenticationService
  public identityChanged$ = new Subject<void>().asObservable();
  public session = signal(sessionOf('anonymous'));
  public deviceToken = signal(null);
  public isUserSession = signal(false);
  public isDeviceSession = signal(false);
  public isSignedIn = signal(false);
  public isSecurityOff = signal(false);
  public isAdmin = signal(false);
  public canWrite = signal(false);
  public identity = signal('none');
  public deviceTokenToSend = signal<string | null>(null);
  refreshLoginStatus = async () => this.session();
  login = async () => null;
  logout = async () => undefined;
  setDeviceAccessToken = (): void => undefined;
  removeDeviceAccessToken = (): void => undefined;
  consumeDeviceAccessEnded = (): boolean => false;
}
// ActivatedRoute stub must expose observable params/queryParams for components piping them
const ActivatedRouteStub = {
  snapshot: { params: {}, queryParams: {} },
  params: new BehaviorSubject<Record<string, unknown>>({}),
  queryParams: new BehaviorSubject<Record<string, unknown>>({})
} as unknown as Partial<ActivatedRoute>;

// Minimal SignalK/Connection stubs to satisfy services that subscribe/pipe on these
interface IEndpointStatusStub { operation: number; httpServiceUrl?: string; WsServiceUrl?: string; subscribeAll?: boolean }
class SignalKConnectionServiceStub {
  public serverServiceEndpoint$ = new BehaviorSubject<IEndpointStatusStub>({ operation: 0, httpServiceUrl: '', WsServiceUrl: '', subscribeAll: false });
  public serverVersion$ = new BehaviorSubject<string | null>(null);
  // Server base URL, for services building API URLs
  public serverUrl = 'http://localhost';

  getServiceEndpointStatusAsO() {
    return this.serverServiceEndpoint$.asObservable();
  }
}
enum ConnectionStateStub { Idle = 0, WebSocketConnecting = 1, Connected = 2, Disconnected = 3, WebSocketError = 4, PermanentFailure = 5 }
class ConnectionStateMachineStub {
  public state$ = new BehaviorSubject<ConnectionStateStub>(ConnectionStateStub.Idle);
  // Minimal status$ stream matching the shape AppComponent expects to subscribe to
  public status$ = new BehaviorSubject<{ state: string; operation: number; message: string; retryCount?: number; maxRetries?: number; timestamp: Date }>({
    state: 'Disconnected',
    operation: 0,
    message: 'Test: not connected',
    timestamp: new Date()
  });
  setWebSocketRetryCallback(): void { /* noop */ }
  isFullyConnected(): boolean { return false; }
  startWebSocketConnection(): void { /* noop */ }
  onWebSocketConnected(): void { /* noop */ }
  onWebSocketError(): void { /* noop */ }
}

class PluginConfigClientServiceStub implements Partial<PluginConfigClientService> {
  private readonly stubCapabilities: IPluginApiCapabilities = {
    listSupported: true,
    detailSupported: true,
    saveConfigSupported: true,
    detailFallbackToList: false,
  };

  async getPlugin(pluginId: string): Promise<IPluginApiResult<ISignalkPlugin>> {
    return {
      ok: false,
      error: {
        reason: 'not-found',
        statusCode: 404,
        message: `Plugin not found: ${pluginId}`,
      },
      capabilities: this.stubCapabilities,
    };
  }

  async listPlugins(): Promise<IPluginApiResult<ISignalkPlugin[]>> {
    return {
      ok: true,
      data: [],
      capabilities: this.stubCapabilities,
    };
  }

  async setPluginEnabled(pluginId: string, enabled: boolean): Promise<IPluginApiResult<IPluginConfigSaveResult>> {
    return {
      ok: true,
      data: {
        pluginId,
        state: {
          configuration: {},
          enabled,
          enableDebug: false,
          enableLogging: false,
        },
      },
      capabilities: this.stubCapabilities,
    };
  }
}

// Lightweight runtime directive stub so components can inject it in tests
class WidgetRuntimeDirectiveStub implements Partial<WidgetRuntimeDirective> {
  // Expose API surface commonly used by widgets; provide safe defaults
  public options = signal<IWidgetSvcConfig | undefined>({} as unknown as IWidgetSvcConfig);
  public firstPathKey = signal<string | undefined>(undefined);
  public getPathCfg(pathKey: string): IWidgetPath | undefined { void pathKey; return undefined; }
  public setRuntimeConfig(cfg: IWidgetSvcConfig | undefined): void { void cfg; }
  public initialize(defaultCfg: IWidgetSvcConfig | undefined, savedCfg: IWidgetSvcConfig | undefined): void { void defaultCfg; void savedCfg; }
}

// Lightweight data directive stub so components can inject it in tests without wiring live data
class WidgetDataDirectiveStub implements Partial<WidgetDataDirective> {
  private _cfg: IWidgetSvcConfig | undefined;
  public setDataConfig(cfg: IWidgetSvcConfig | undefined): void { this._cfg = cfg; }
  public applyDataConfigDiff(cfg: IWidgetSvcConfig | undefined): void { this._cfg = cfg; }
  public observe(): void { /* no-op stub */ }
  public metaOf() { return signal(null).asReadonly(); }
}

// Monkey-patch TestBed to always merge in our global imports/providers for every spec
const GLOBAL_IMPORTS = [RouterTestingModule, ReactiveFormsModule, MatIconModule];
type GlobalProvider = Provider | import('@angular/core').EnvironmentProviders;
const GLOBAL_PROVIDERS: GlobalProvider[] = [
  provideZonelessChangeDetection(),
  {
    provide: ENVIRONMENT_INITIALIZER,
    multi: true,
    useValue: () => {
      try {
        // No debug wrapper around MatIconRegistry in tests.
        // Ensure we only register once across multiple configureTestingModule calls
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const w2 = window as any;
        if (w2.__KIP_ICONS_REGISTERED__) return;
        const iconRegistry = diInject(MatIconRegistry);
        const sanitizer = diInject(DomSanitizer);
        const iconSvg = readTestIconsSvg();
        if (typeof iconSvg === 'string' && iconSvg.length > 0) {
          const parser = new DOMParser();
          const doc = parser.parseFromString(iconSvg, 'image/svg+xml');
          // Register the whole set in supported namespaces (default and 'kip')
          const trusted = sanitizer.bypassSecurityTrustHtml(iconSvg);
          // Default (no namespace, svgIcon="name")
          iconRegistry.addSvgIconSetLiteral(trusted);
          // App-level namespace commonly used in KIP (svgIcon="kip:name")
          iconRegistry.addSvgIconSetInNamespace('kip', trusted);
          const svgs = Array.from(doc.querySelectorAll('svg[id]')) as SVGSVGElement[];
          for (const svg of svgs) {
            const id = svg.getAttribute('id');
            if (!id) continue;
            iconRegistry.addSvgIconLiteral(id, sanitizer.bypassSecurityTrustHtml(svg.outerHTML));
          }
          // Mark as registered to avoid rework in subsequent modules
          w2.__KIP_ICONS_REGISTERED__ = true;
        } else {
          console.error('[TEST BOOTSTRAP] Failed to load src/assets/svg/icons.svg. SVG icon ids will not be validated.');
        }
      } catch (err) {
        console.error('[TEST BOOTSTRAP] Error while registering SVG icons for tests:', err);
      }
    }
  },
  provideHttpClient(withInterceptorsFromDi()),
  provideHttpClientTesting(),
  { provide: MATERIAL_ANIMATIONS, useValue: { animationsDisabled: true } },
  UnitsService,
  { provide: MAT_DIALOG_DATA, useValue: {} },
  { provide: MatBottomSheetRef, useClass: MatBottomSheetRefStub },
  { provide: MatDialogRef, useClass: MatDialogRefStub },
  { provide: MAT_BOTTOM_SHEET_DATA, useValue: {} },
  { provide: AppNetworkInitService, useClass: AppNetworkInitServiceStub },
  { provide: AuthenticationService, useClass: AuthenticationServiceStub },
  { provide: ActivatedRoute, useValue: ActivatedRouteStub },
  { provide: SignalKConnectionService, useClass: SignalKConnectionServiceStub },
  { provide: ConnectionStateMachine, useClass: ConnectionStateMachineStub },
  { provide: PluginConfigClientService, useClass: PluginConfigClientServiceStub },
  { provide: WidgetRuntimeDirective, useClass: WidgetRuntimeDirectiveStub },
  { provide: WidgetDataDirective, useClass: WidgetDataDirectiveStub },
  { provide: FormGroupDirective, useValue: { control: new FormGroup({}) } as Partial<FormGroupDirective> }
];

interface PartialTestingModule { imports?: unknown[]; providers?: unknown[] }
const tbPatched = TestBed as unknown as { configureTestingModule: (moduleDef: PartialTestingModule) => unknown };
const _origConfigure = tbPatched.configureTestingModule.bind(TestBed);
tbPatched.configureTestingModule = (moduleDef: PartialTestingModule = {}) => {
  moduleDef.imports = [...(moduleDef.imports ?? []), ...GLOBAL_IMPORTS];
  const localProviders = moduleDef.providers ?? [];
  const hasProvide = (prov: unknown): prov is { provide: unknown } => !!prov && typeof prov === 'object' && 'provide' in prov;
  const alreadyProvidesWidgetData = localProviders.some((p: unknown) => p === WidgetDataDirective || (hasProvide(p) && p.provide === WidgetDataDirective));
  let globals = GLOBAL_PROVIDERS;
  if (alreadyProvidesWidgetData) {
    globals = globals.filter((p: unknown) => !(hasProvide(p) && p.provide === WidgetDataDirective));
  }
  // Prepend globals so spec-local providers can override by later entries
  moduleDef.providers = [...globals, ...localProviders];
  return _origConfigure(moduleDef);
};

// Angular CLI will find and run specs automatically (FindTestsPlugin). No manual __karma__.start().
console.log('[TEST BOOTSTRAP] Global test environment configured. Waiting for spec auto-discovery...');
