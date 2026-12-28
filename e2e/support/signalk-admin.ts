import { expect, request, type APIRequestContext } from '@playwright/test';
import { bench } from './bench';

type TAccessAnswer = 'approved' | 'denied';
type TPermission = 'readonly' | 'readwrite' | 'admin';

/** What KIP keeps for a user or device. */
const CONFIGURATIONS = '/signalk/v1/applicationData/user/kip/13';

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
    return this.asUser(username, async api => {
      const answer = await api.get(CONFIGURATIONS);
      expect(answer.ok(), `read the profiles of ${username}`).toBe(true);
      const file = await answer.json() as { profiles?: Record<string, { name: string; app: { configVersion: number } }> };
      return Object.values(file.profiles ?? {});
    });
  }

  /** Ends the admin's session. */
  public async dispose(): Promise<void> {
    await this.api.dispose();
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
