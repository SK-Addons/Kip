import { expect, test as base, type Locator, type Page } from '@playwright/test';
import { bench } from './bench';
import { openDashboard, seed, widget } from './dashboards';

const API = '/signalk/v2/api/notifications';

/** A notification as an app raises it on Signal K. */
export interface IRaised {
  state: 'normal' | 'nominal' | 'alert' | 'warn' | 'alarm' | 'emergency';
  message: string;
  location?: string;
}

/**
 * What raises notifications on a bench server: an app, through the Notifications API, and what a plugin or a device sends for
 * any vessel, as deltas. Every notification ends with `end()`: the server is shared.
 *
 * @example
 * test('…', async ({ page, signals }) => { await signals.raise('propulsion.port', { state: 'alarm', message: 'Engine hot' }); });
 */
export class Signals {
  private readonly raised: string[] = [];
  private readonly sent: { context: string; path: string }[] = [];

  private constructor(private readonly server: string, private readonly socket: WebSocket, private readonly headers: Record<string, string>) {}

  /**
   * @param server The bench server, from `bench.servers`.
   * @param token A user's token, where the server asks for a sign-in.
   */
  public static async connect(server: string, token = ''): Promise<Signals> {
    const socket = new WebSocket(`${server.replace('http', 'ws')}/signalk/v1/stream?subscribe=none${token && `&token=${token}`}`);
    await new Promise((resolve, reject) => {
      socket.addEventListener('open', resolve, { once: true });
      socket.addEventListener('error', () => reject(new Error(`No stream on ${server}`)), { once: true });
    });
    return new Signals(server, socket, token ? { Authorization: `Bearer ${token}` } : {});
  }

  /** The same, for a user of a server that asks for a sign-in. */
  public static async signIn(server: string, username: string): Promise<Signals> {
    const answer = await fetch(`${server}/signalk/v1/auth/login`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username, password: bench.password })
    });
    return Signals.connect(server, (await answer.json() as { token: string }).token);
  }

  /**
   * Raises a notification of our boat, as an app: Signal K lets the user clear it.
   *
   * @param path Its path, without `notifications.`.
   */
  public async raise(path: string, notification: IRaised): Promise<void> {
    this.raised.push(await this.post('', { path, ...notification }));
  }

  /** Raises a man overboard of our boat, as a button does. */
  public async manOverboard(): Promise<void> {
    this.raised.push(await this.post('/mob', {}));
  }

  /**
   * Sends a notification as a plugin or a device does: Signal K does not let the user clear it.
   *
   * @param path Its path, without `notifications.`.
   * @param context Another vessel; our boat when left out.
   */
  public notify(path: string, notification: IRaised, context = 'vessels.self'): void {
    const full = `notifications.${path}`;
    this.sent.push({ context, path: full });
    this.send(context, { [full]: { method: ['visual', 'sound'], ...notification } });
  }

  /**
   * Sends values of a vessel, as its AIS or our sensors do.
   *
   * @param context The vessel.
   * @param values The values, by path; '' for what is at the root, such as the name.
   * @param minutesAgo When they were measured: now, when left out.
   */
  public send(context: string, values: Record<string, unknown>, minutesAgo = 0): void {
    this.socket.send(JSON.stringify({
      context, updates: [{ $source: 'e2e', timestamp: new Date(Date.now() - minutesAgo * 60_000).toISOString(), values: Object.entries(values).map(([path, value]) => ({ path, value })) }]
    }));
  }

  /** Ends all that was raised, and the connection. */
  public async end(): Promise<void> {
    for (const { context, path } of this.sent) this.send(context, { [path]: { state: 'normal', method: [], message: '' } });
    // One the test cleared is refused, or already gone.
    await Promise.all(this.raised.map(id => fetch(`${this.server}${API}/${id}`, { method: 'DELETE', headers: this.headers })));
    this.socket.close();
  }

  private async post(route: string, body: object): Promise<string> {
    const answer = await fetch(`${this.server}${API}${route}`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', ...this.headers }, body: JSON.stringify(body)
    });
    expect(answer.ok, `raise a notification: ${answer.status}`).toBe(true);
    return (await answer.json() as { id: string }).id;
  }
}

/**
 * A test of the notifications: `signals` raises them on the test's server, and ends them after it. Where the server asks for a
 * sign-in, `raisedBy` says which user raises them.
 *
 * @example test.use({ baseURL: bench.servers.noAnonymousRead, raisedBy: bench.users.readWrite });
 */
export const test = base.extend<{ signals: Signals; raisedBy: string }>({
  raisedBy: ['', { option: true }],
  signals: async ({ baseURL, raisedBy }, use) => {
    const signals = raisedBy ? await Signals.signIn(baseURL!, raisedBy) : await Signals.connect(baseURL!);
    await use(signals);
    await signals.end();
  }
});

/** Opens a dashboard of this browser, where the floating button shows. */
export async function openBoat(page: Page, app: object = {}): Promise<void> {
  const clock = widget('clock', 'widget-datetime', { x: 0, y: 0, w: 24, h: 24 }, {});
  await seed(page, [{ id: 'main', name: 'Main', icon: 'dashboard-dashboard', collapseSplitShell: false, configuration: [clock] }], app);
  await openDashboard(page);
}

/** The floating button of the dashboards. */
export const floatingButton = (page: Page): Locator => page.getByRole('button', { name: /^Open the notifications/ });

/** Opens the panel with the floating button. */
export async function openPanel(page: Page): Promise<void> {
  await floatingButton(page).click();
  await expect(panel(page)).toBeVisible();
}

/** The notifications panel. */
export const panel = (page: Page): Locator => page.locator('menu-notifications');

/** The card of a notification or an emergency, by a text it shows. */
export const cardOf = (page: Page, text: string): Locator => panel(page).getByRole('article').filter({ hasText: text });

/** What a table of a card says for a name; no element when it has no such line. */
export const factOf = (card: Locator, name: string): Locator =>
  card.locator('.fact').filter({ has: card.page().locator('dt', { hasText: new RegExp(`^${name}$`) }) }).locator('dd');
