import { expect, test, type Page } from '@playwright/test';
import { bench } from '../../support/bench';
import { action, kipUUID, openKip } from '../../support/kip';

// This display's own settings (`connectionConfig`), applied while KIP runs, without restarting it. On the
// security-off server (M1): nothing to sign in to, so a reset asks nothing.
test.use({ baseURL: bench.servers.securityOff });

/** Opens KIP on a dashboard, and counts the page loads from then on: a restart would add one. */
async function startKip(page: Page): Promise<{ loads: () => number; sockets: string[] }> {
  const sockets: string[] = [];
  page.on('websocket', socket => { if (socket.url().includes('/signalk/v1/stream')) sockets.push(socket.url()); });
  await openKip(page);
  await page.waitForURL(/#\/(dashboard|chartplotter)\/\d+$/);
  let loads = 0;
  page.on('load', () => loads++);
  return { loads: () => loads, sockets };
}

test('D19 remote sources follow the choice at once: the WebSocket opens again, KIP does not restart', async ({ page }) => {
  const kip = await startKip(page);
  await expect.poll(() => kip.sockets.at(-1)).toContain('subscribe=all');

  await openKip(page, 'options');
  const remoteSources = page.getByRole('switch', { name: /Unsubscribe from remote sources/ });
  await remoteSources.click();
  await expect.poll(() => kip.sockets.at(-1)).toContain('subscribe=self');

  await remoteSources.click();
  await expect.poll(() => kip.sockets.at(-1)).toContain('subscribe=all');
  expect(kip.loads()).toBe(0);
});

test('D18 resetting the connection gives this display a new id at once, without restarting KIP', async ({ page }) => {
  const kip = await startKip(page);
  const id = await kipUUID(page);

  await openKip(page, 'options');
  await page.getByRole('tab', { name: 'Configuration' }).click();
  await action(page, 'reset-connection').click();

  await expect.poll(() => kipUUID(page)).not.toBe(id);
  // Security off: nobody signs in, so no sign-in dialog opens.
  await expect(page.getByRole('dialog')).toHaveCount(0);
  expect(kip.loads()).toBe(0);
});
