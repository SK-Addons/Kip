import { expect, request, type APIRequestContext } from '@playwright/test';
import { bench } from './bench';

type TAccessAnswer = 'approved' | 'denied';
export type TPermission = 'readonly' | 'readwrite' | 'admin';

const APPLICATION_DATA = '/signalk/v1/applicationData';
/** What KIP keeps for a user or device. */
const CONFIGURATIONS = `${APPLICATION_DATA}/user/kip/13`;
/** The templates, in Global. */
const TEMPLATES = `${APPLICATION_DATA}/global/kip/13`;
/** The configurations of KIP 3 and 4, by name, for a user or device, or in Global. */
const OLDER_CONFIGURATIONS = (scope: 'user' | 'global') => `${APPLICATION_DATA}/${scope}/kip/11`;

/** The profiles of a user or device: the one open, and each by id with its name and version. */
interface IProfilesFile {
  activeProfile?: string;
  profiles?: Record<string, { name: string; app: { configVersion: number } }>;
}

/** Global's file of templates. */
interface ITemplatesFile {
  templates?: Record<string, { name: string }>;
  defaultTemplate?: unknown;
  defaultTemplateSource?: string;
}

interface IPendingAccessRequest {
  accessIdentifier: string;
  accessDescription?: string;
}

interface IDevice {
  clientId: string;
  description?: string;
}

/**
 * The administrator's part of a test, through Signal K's REST API: what an admin does in the Admin UI.
 *
 * @example
 * const admin = await SignalKAdmin.signIn();
 * await admin.answerAccessRequest(clientId, 'approved', 'readwrite');
 * await admin.dispose();
 */
export class SignalKAdmin {
  private constructor(private readonly api: APIRequestContext, private readonly server: string) {}

  /**
   * Signs in as the bench's admin.
   *
   * @param server The bench server, from `bench.servers`; the one without anonymous read by default.
   */
  public static async signIn(server: string = bench.servers.noAnonymousRead): Promise<SignalKAdmin> {
    const api = await request.newContext({ baseURL: server });
    const answer = await api.post('/signalk/v1/auth/login', { data: { username: bench.users.admin, password: bench.password } });
    expect(answer.ok(), 'admin sign-in on the bench').toBe(true);
    return new SignalKAdmin(api, server);
  }

  /**
   * Waits for a device's access request, then answers it as the Admin UI does.
   *
   * @param clientId The device's id (KIP's `kipUUID`).
   * @param answer Approve or deny.
   * @param permissions The access level given when approving.
   */
  public async answerAccessRequest(clientId: string, answer: TAccessAnswer, permissions: TPermission = 'readwrite'): Promise<void> {
    await this.waitForAccessRequest(clientId);
    const sent = await this.api.put(`/skServer/security/access/requests/${clientId}/${answer}`, {
      data: { permissions, expiration: '1d' }
    });
    expect(sent.ok(), `${answer} access request of ${clientId}`).toBe(true);
  }

  /**
   * Waits until the server has a device's access request, pending.
   *
   * @param clientId The device's id (KIP's `kipUUID`).
   */
  public async waitForAccessRequest(clientId: string): Promise<void> {
    await expect.poll(() => this.pendingAccessRequests(), { message: `access request of ${clientId}` })
      .toContain(clientId);
  }

  /**
   * The description of a device's pending access request, as Security › Access Requests shows it.
   *
   * @param clientId The device's id (KIP's `kipUUID`).
   * @returns The description; undefined when the device has no pending request.
   */
  public async accessRequestDescription(clientId: string): Promise<string | undefined> {
    const answer = await this.api.get('/skServer/security/access/requests');
    expect(answer.ok(), 'list of access requests').toBe(true);
    return (await answer.json() as IPendingAccessRequest[]).find(pending => pending.accessIdentifier === clientId)?.accessDescription;
  }

  /**
   * The description Security › Devices keeps for an approved device.
   *
   * @param clientId The device's id (KIP's `kipUUID`).
   * @returns The description; undefined when the server has no such device.
   */
  public async deviceDescription(clientId: string): Promise<string | undefined> {
    const answer = await this.api.get('/skServer/security/devices');
    expect(answer.ok(), 'list of devices').toBe(true);
    return (await answer.json() as IDevice[]).find(device => device.clientId === clientId)?.description;
  }

  /**
   * Revokes a device's access, as Security › Devices › Delete does in the Admin UI.
   *
   * @param clientId The device's id (KIP's `kipUUID`).
   */
  public async revokeDevice(clientId: string): Promise<void> {
    const sent = await this.api.delete(`/skServer/security/devices/${clientId}`);
    expect(sent.ok(), `revoke device ${clientId}`).toBe(true);
  }

  /**
   * Adds a user, as Security › Users › Add does in the Admin UI. For a test that changes the user's rights:
   * the bench's own accounts stay as they are for the other tests.
   *
   * @param username A name no other test uses.
   * @param permissions The user's access level.
   */
  public async addUser(username: string, permissions: TPermission): Promise<void> {
    const sent = await this.api.post(`/skServer/security/users/${username}`, { data: { password: bench.password, type: permissions } });
    expect(sent.ok(), `add user ${username}`).toBe(true);
  }

  /**
   * Changes a user's access level, as Security › Users does in the Admin UI.
   *
   * @param username The user.
   * @param permissions The new access level.
   */
  public async setUserPermissions(username: string, permissions: TPermission): Promise<void> {
    const sent = await this.api.put(`/skServer/security/users/${username}`, { data: { type: permissions } });
    expect(sent.ok(), `change rights of user ${username}`).toBe(true);
  }

  /**
   * Changes a device's access level, as Security › Devices does in the Admin UI.
   *
   * @param clientId The device's id (KIP's `kipUUID`).
   * @param permissions The new access level.
   */
  public async setDevicePermissions(clientId: string, permissions: TPermission): Promise<void> {
    const sent = await this.api.put(`/skServer/security/devices/${clientId}`, { data: { permissions } });
    expect(sent.ok(), `change rights of device ${clientId}`).toBe(true);
  }

  /**
   * Deletes a user, as Security › Users › Delete does in the Admin UI.
   *
   * @param username The user.
   */
  public async deleteUser(username: string): Promise<void> {
    const sent = await this.api.delete(`/skServer/security/users/${username}`);
    expect(sent.ok(), `delete user ${username}`).toBe(true);
  }

  /**
   * Saves a user's KIP configuration as their only profile, open, as another KIP would.
   *
   * @param username The user, able to write.
   * @param configuration The configuration.
   */
  public async saveConfiguration(username: string, configuration: object): Promise<void> {
    await this.asUser(username, async api => {
      const profiles = { activeProfile: 'p-e2e', profiles: { 'p-e2e': { name: 'My profile', ...configuration } } };
      const sent = await api.post(CONFIGURATIONS, { data: profiles });
      expect(sent.ok(), `save the configuration of ${username}`).toBe(true);
    });
  }

  /**
   * Reads the profiles KIP keeps for a user on the server.
   *
   * @param username The user.
   * @returns The profiles, each with its name, in the file's order.
   */
  public async configurationsOf(username: string): Promise<{ name: string; app: { configVersion: number } }[]> {
    return Object.values((await this.profilesFileOf(username)).profiles ?? {});
  }

  /**
   * Reads the names of a user's profiles on the server, and the one open.
   *
   * @param username The user.
   * @returns The names, in the file's order, and the open profile's name.
   */
  public async profilesOf(username: string): Promise<{ names: string[]; open: string | undefined }> {
    const { activeProfile, profiles = {} } = await this.profilesFileOf(username);
    return { names: Object.values(profiles).map(({ name }) => name), open: activeProfile && profiles[activeProfile]?.name };
  }

  /**
   * Saves a user's configurations as KIP 3 or 4 left them, by name: `default` is the one in use.
   *
   * @param username The user, able to write.
   * @param configurations The configurations by name.
   */
  public async saveOlderConfigurations(username: string, configurations: Record<string, object>): Promise<void> {
    await this.asUser(username, async api => {
      const sent = await api.post(OLDER_CONFIGURATIONS('user'), { data: configurations });
      expect(sent.ok(), `save the older configurations of ${username}`).toBe(true);
    });
  }

  /**
   * Reads the names of a user's configurations of KIP 3 and 4.
   *
   * @param username The user.
   * @returns The names, in the file's order.
   */
  public async olderConfigurationNamesOf(username: string): Promise<string[]> {
    return this.asUser(username, async api => {
      const answer = await api.get(OLDER_CONFIGURATIONS('user'));
      expect(answer.ok(), `read the older configurations of ${username}`).toBe(true);
      return Object.keys(await answer.json() as object);
    });
  }

  /**
   * Adds a configuration to Global as KIP 3 or 4 left it, under its name.
   *
   * @param name A name no other test uses, without `/`.
   * @param configuration The configuration.
   */
  public async addOlderGlobalConfiguration(name: string, configuration: object): Promise<void> {
    const sent = await this.api.post(`${OLDER_CONFIGURATIONS('global')}/${encodeURIComponent(name)}`, { data: configuration });
    expect(sent.ok(), `add the older configuration ${name} to Global`).toBe(true);
  }

  /**
   * Removes a configuration of KIP 3 or 4 from Global.
   *
   * @param name Its name.
   */
  public async removeOlderGlobalConfiguration(name: string): Promise<void> {
    const sent = await this.api.post(OLDER_CONFIGURATIONS('global'), { data: [{ op: 'remove', path: `/${name}` }] });
    expect(sent.ok(), `remove the older configuration ${name} from Global`).toBe(true);
  }

  /**
   * Reads the names of the templates in Global.
   *
   * @returns The names, in the file's order.
   */
  public async templateNames(): Promise<string[]> {
    return Object.values((await this.templatesFile()).templates ?? {}).map(({ name }) => name);
  }

  /** Removes Global's default template, if there is one: newcomers start from KIP's blank configuration again. */
  public async removeDefaultTemplate(): Promise<void> {
    const file = await this.templatesFile();
    const removed = (['defaultTemplate', 'defaultTemplateSource'] as const).filter(key => file[key] !== undefined)
      .map(key => ({ op: 'remove', path: `/${key}` }));
    if (!removed.length) return;
    const sent = await this.api.post(TEMPLATES, { data: removed });
    expect(sent.ok(), 'remove the default template').toBe(true);
  }

  /** Ends the admin's session. */
  public async dispose(): Promise<void> {
    await this.api.dispose();
  }

  private async profilesFileOf(username: string): Promise<IProfilesFile> {
    return this.asUser(username, async api => {
      const answer = await api.get(CONFIGURATIONS);
      expect(answer.ok(), `read the profiles of ${username}`).toBe(true);
      return await answer.json() as IProfilesFile;
    });
  }

  private async templatesFile(): Promise<ITemplatesFile> {
    const answer = await this.api.get(TEMPLATES);
    expect(answer.ok(), 'read the templates').toBe(true);
    return await answer.json() as ITemplatesFile;
  }

  /** The `user` folder is the one of whoever asks: it takes the user's own session. */
  private async asUser<T>(username: string, act: (api: APIRequestContext) => Promise<T>): Promise<T> {
    const api = await request.newContext({ baseURL: this.server });
    try {
      const answer = await api.post('/signalk/v1/auth/login', { data: { username, password: bench.password } });
      expect(answer.ok(), `sign-in of ${username} on the bench`).toBe(true);
      return await act(api);
    } finally {
      await api.dispose();
    }
  }

  private async pendingAccessRequests(): Promise<string[]> {
    const answer = await this.api.get('/skServer/security/access/requests');
    if (!answer.ok()) return [];
    return (await answer.json() as IPendingAccessRequest[]).map(pending => pending.accessIdentifier);
  }
}
