import { expect, request, type APIRequestContext } from '@playwright/test';
import { bench } from './bench';

type TAccessAnswer = 'approved' | 'denied';
type TPermission = 'readonly' | 'readwrite' | 'admin';

interface IPendingAccessRequest {
  accessIdentifier: string;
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
  private constructor(private readonly api: APIRequestContext) {}

  /**
   * Signs in as the bench's admin.
   *
   * @param server The bench server, from `bench.servers`; the one without anonymous read by default.
   */
  public static async signIn(server: string = bench.servers.noAnonymousRead): Promise<SignalKAdmin> {
    const api = await request.newContext({ baseURL: server });
    const answer = await api.post('/signalk/v1/auth/login', { data: { username: bench.users.admin, password: bench.password } });
    expect(answer.ok(), 'admin sign-in on the bench').toBe(true);
    return new SignalKAdmin(api);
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

  /** Ends the admin's session. */
  public async dispose(): Promise<void> {
    await this.api.dispose();
  }

  private async pendingAccessRequests(): Promise<string[]> {
    const answer = await this.api.get('/skServer/security/access/requests');
    if (!answer.ok()) return [];
    return (await answer.json() as IPendingAccessRequest[]).map(pending => pending.accessIdentifier);
  }
}
