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

- `e2e/bench/docker-compose.yml` is a Compose project of its own (`kip-e2e`). It holds a Signal K (pinned image) that serves this repository's build (`public/`, `plugin/`, `package.json`, read-only).
- `e2e/bench/signalk-config/` is the server's configuration, copied into the container at each start:
  - security on, no anonymous read, device access requests accepted (M2−);
  - accounts `admin`, `skipper` (Read/Write) and `guest` (Read only), all with the password `kip-e2e`;
  - boat data flowing, as on a boat: the server's own sample NMEA 0183 log (`samples/plaka.log`), replayed in a loop. Values change all the time: never test an exact value.
- `e2e/global-setup.ts` recreates the bench for each run; `e2e/global-teardown.ts` removes it with its volumes. Tests share one server, so they run one at a time.
- The bench reads nothing from the machine and changes nothing outside its own project: no path to a home folder, no host name, no other container, no developer's own Signal K.
- Machine-specific changes go only in `e2e/.env`, which is git-ignored. `e2e/.env.example` lists the variables (port, Signal K image, keep the bench running after the tests). Docker's own variables apply as usual, for example `DOCKER_CONTEXT`.
- Another server mode (security off, anonymous read, SSO) gets its own configuration folder and service in the same Compose file. Do not change the existing one: its tests rely on it.

## Writing tests

- One file per scenario family in `e2e/tests/`, named `*.e2e.ts`. The `.spec.ts` suffix belongs to Vitest.
- A test's name starts with the scenario ids it covers (`D12 E7 …`). When a scenario changes, its end-to-end test changes in the same commit.
- Click buttons by `data-action` (`action(page, 'sign-in')`), never by label. Find form fields by `formcontrolname`.
- What an administrator does in the Admin UI (approve, deny, revoke, change rights) goes through Signal K's REST API: `e2e/support/signalk-admin.ts`. `restartSignalK()` restarts the server; `context.setOffline()` cuts the browser's connection.
- A sign-in or an approved device restarts KIP, and a first start restarts it once more. Wrap the cause in `restartsKip()` before looking at the page.
- Each test starts in a new browser context: no cookie, no `localStorage`, a new `kipUUID`. Do not rely on another test's state on the server. Use the accounts as they are, and a test's own device id.
- Wait for what the user would see (`expect(...).toHaveText`, `waitForURL`), never for a fixed time.
