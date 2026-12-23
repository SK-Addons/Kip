---
paths:
  - "e2e/**"
---

# End-to-end tests

`e2e/` runs KIP against a real Signal K server with Playwright. It checks what unit tests cannot: what the server really does with sign-in, cookies, `loginStatus`, device access requests and rights. It covers the scenarios in `src/app/core/session/session-scenarios.md`.

## Run

- Needs only Node, Docker and Playwright's Chromium (`npx playwright install chromium`, once per machine).
- `npm run test:e2e` builds KIP and the plugin, starts the bench, runs the tests, then removes the bench.
- Skip the build when `public/` and `plugin/` are current: `npx playwright test --config e2e/playwright.config.ts`. Add a file name or `-g "<test name>"` to run part of the suite.
- A failed test keeps a trace: `npx playwright show-trace e2e/test-results/<test>/trace.zip`.
- Run it by hand and before a release. It is not part of CI.

## The bench

- `e2e/bench/docker-compose.yml` is a Compose project of its own (`kip-e2e`). It holds one Signal K (pinned image) per server mode, each serving this repository's build (`public/`, `plugin/`, `package.json`, read-only):
  - `signalk` (port 3300): security on, no anonymous read, device access requests accepted (M2−). The default for tests.
  - `signalk-anonymous-read` (port 3301): the same, with anonymous read (M2+). A test file picks it with `test.use({ baseURL: bench.servers.anonymousRead })`, and `SignalKAdmin.signIn(bench.servers.anonymousRead)`.
  - `signalk-security-off` (port 3304): the server's security is off (M1), `bench.servers.securityOff`. It starts without the image's startup script, which turns security on.
  - `signalk-sso` (port 3302) and `signalk-sso-auto` (port 3303): no anonymous read, sign-in through an OIDC provider, without and with automatic SSO sign-in (`bench.servers.sso`, `bench.servers.ssoAuto`).
  - `authelia` (port 9192, `e2e/bench/authelia/`): the OIDC provider, over HTTPS with a self-signed certificate (SSO tests use `ignoreHTTPSErrors`). Accounts `sso-crew` (group `sk-rw`, so Read/Write on Signal K) and `sso-guest` (Read only), password `kip-e2e`. `signInAtProvider()` fills its sign-in form. Each SSO server reaches it at the same `https://127.0.0.1:9192` address as the browser, through a small relay container. Its keys, certificate and secrets are for this bench only.
- At each start, a server copies `e2e/bench/signalk-config/` (common to every mode), then its mode's folder in `e2e/bench/modes/` (its `security.json`):
  - accounts `admin`, `skipper` (Read/Write), `guest` (Read only) and `crew` (Read/Write, only for tests that change a user's configuration), all with the password `kip-e2e`. A test that changes a user's rights adds a user of its own (`SignalKAdmin.addUser()`);
  - boat data flowing, as on a boat: the server's own sample NMEA 0183 log (`samples/plaka.log`), replayed in a loop. Values change all the time: never test an exact value.
- `e2e/global-setup.ts` recreates the bench for each run; `e2e/global-teardown.ts` removes it with its volumes. Tests share one server, so they run one at a time.
- The bench reads nothing from the machine and changes nothing outside its own project: no path to a home folder, no host name, no other container, no developer's own Signal K.
- Machine-specific changes go only in `e2e/.env`, which is git-ignored. `e2e/.env.example` lists the variables (port, Signal K image, keep the bench running after the tests). Docker's own variables apply as usual, for example `DOCKER_CONTEXT`.
- Another server mode gets its own folder in `modes/` when it needs its own files, its own service in the Compose file (from the `x-signalk` base) and its own entry in `bench.servers`. Do not change an existing mode: its tests rely on it.

## Writing tests

- Tests are filed by domain, one file per scenario family, named `*.e2e.ts` (the `.spec.ts` suffix belongs to Vitest):
  - `e2e/tests/session/`: who is signed in, sign-in and sign-out, device access, SSO, the rights KIP shows and follows.
  - `e2e/tests/storage/`: where the configuration is read and saved, and what happens to a save. These tests name the ids of `session-scenarios.md` until the configuration engine has scenarios of its own.
  - `e2e/tests/dashboards/`: dashboards and their edit (Cancel, Save, widget menu, options, moves, the chartplotter's width), the history series of their widgets, and replacing the whole configuration. They seed a configuration in the browser on the security-off server, and read the series from KIP's reconcile requests to the plugin.
  - A test that touches both is split in two, one per folder.
- A test's name starts with the scenario ids it covers (`D12 E7 …`). When a scenario changes, its end-to-end test changes in the same commit.
- Click buttons by `data-action` (`action(page, 'sign-in')`), never by label. Find form fields by `formcontrolname`. Outside the session UI, controls have no `data-action`: use roles and names (`getByRole('tab', { name: 'Units' })`), knowing such a test changes with the label.
- What an administrator does in the Admin UI (approve, deny, revoke, change rights) goes through Signal K's REST API: `e2e/support/signalk-admin.ts`. `restartSignalK()` restarts the server; `context.setOffline()` cuts the browser's connection.
- A sign-in in another tab of the same browser (the Admin UI): `signInInAnotherTab()`. KIP sees it when its tab comes back: `returnToKip()` plays the browser's visibility events, since headless tabs are always visible.
- A sign-in or an approved device at the startup sign-in opens the first dashboard. Wrap the cause in `opensDashboard()` before looking at the page: it waits until KIP shows a dashboard, after the first start's answer too. Inside KIP (Switch user, Sign in, a device approved), the page stays the same: check it with `countLoads()`, since nothing reloads.
- Each test starts in a new browser context: no cookie, no `localStorage`, a new `kipUUID`. Do not rely on another test's state on the server. Use the accounts as they are, and a test's own device id.
- Embedded apps (Freeboard-SK in the chart plotter) make their own requests: a test about KIP's requests counts only the page's main frame.
- Wait for what the user would see (`expect(...).toHaveText`, `waitForURL`), never for a fixed time. A long press holds the pointer for the press's duration: that is a gesture, not a wait.
