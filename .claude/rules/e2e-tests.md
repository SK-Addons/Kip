---
paths:
  - "e2e/**"
---

# End-to-end tests

Playwright drives KIP in Chromium against real Signal K servers, in Docker. These tests check what unit tests cannot: what the server really does with sign-in, cookies, device access, rights and saves.

| Where | What |
| --- | --- |
| `e2e/tests/` | The tests, `*.e2e.ts`, one folder per domain |
| `e2e/support/` | `bench.ts`: the addresses and accounts of the servers. `kip.ts`: what a test does in KIP. `dashboards.ts`: dashboards put in the browser, their edit and a widget's options. `notifications.ts`: what an app, a plugin or another vessel sends (`Signals`), and the notifications panel. `signalk-admin.ts`: what an administrator does in Signal K |
| `e2e/bench/docker-compose.yml` | The bench: the Docker servers. Its comments say what each one is |
| `e2e/playwright.config.ts`, `global-setup.ts`, `global-teardown.ts` | Start the bench, run the tests, remove the bench |

## Run

You never start a server yourself: each run creates the bench from nothing, waits until it answers, and removes it at the end.

1. Docker runs: `docker info` answers. If not, ask the user to start it.
2. Chromium is installed, once per machine: `npx playwright install chromium`.
3. Run:
   - everything, after a build of KIP and the plugin: `npm run test:e2e`
   - without the build: `npx playwright test --config e2e/playwright.config.ts`. The bench serves `public/` and `plugin/` as they are: after a change of the code, run `npm run build:all` first, or you test the old build.
   - a part: add a file name (`sign-in`) or `-g "<test name>"` to that command.

The tests share the servers, so they run one at a time. They are not part of CI: run them by hand and before a release.

## When a test fails

- See what the browser did: `npx playwright show-trace e2e/test-results/<test>/trace.zip`.
- See what the servers did: keep the bench after the run with `KIP_E2E_KEEP_BENCH=1` before the command, then:
  - `docker compose -f e2e/bench/docker-compose.yml ps`: the servers and their ports
  - `docker compose -f e2e/bench/docker-compose.yml logs signalk`: the log of one server
  - `http://localhost:3300/admin`: its Admin UI
  - `docker compose -f e2e/bench/docker-compose.yml down -v`: removes the bench. Always do it when you are done.
- A port is taken, or another Signal K image is needed: set it in `e2e/.env` (git-ignored; `e2e/.env.example` lists the variables). Then add `--env-file e2e/.env` to the `docker compose` commands above.
- Touch only the containers of the `kip-e2e` project. The others on the machine are the user's.

## Choose a server and an account

- A test uses the server without anonymous read, unless its file picks another of `bench.servers`: `test.use({ baseURL: bench.servers.anonymousRead })`, and the same address for `SignalKAdmin.signIn()`. An SSO test also needs `ignoreHTTPSErrors: true`.
- The accounts are in `bench.users` and `bench.ssoUsers`. Use them as they are. A test that changes a user's configuration signs in as `crew`; one that changes a user's rights adds its own user (`SignalKAdmin.addUser()`).
- Do not change an existing server: its tests rely on it. A new server mode is a new service in `docker-compose.yml`, with its folder in `e2e/bench/modes/` if it needs its own files, and an entry in `bench.servers`.
- The bench depends on nothing of the machine: no path to a home folder, no host name, no other container.

## Write a test

- One file per scenario family, in the folder of its domain. A test that touches two domains is split in two.
  - `session/`: who is signed in, sign-in and sign-out, device access, SSO, the rights KIP shows and follows.
  - `storage/`: where the configuration is read and saved, and what happens to a save.
  - `dashboards/`: dashboards and their edit, the history series of their widgets, replacing the whole configuration. These tests put a configuration in the browser, on the server without security.
  - `notifications/`: the notifications panel, its emergencies, the floating button and their settings, on the server without security. Its `test` comes from `support/notifications.ts`: `signals` raises notifications, and ends them after the test.
- A session or storage test starts its name with the ids it covers in `src/app/core/session/session-scenarios.md` (`D12 E7 …`), and changes in the same commit as the scenario. A notifications test does the same with the rules of `src/app/core/notifications/notifications-scenarios.md` (`NT-6 …`).
- Click buttons by `data-action` (`action(page, 'sign-in')`), never by label. Find form fields by `formcontrolname`. Outside the session UI, controls have no `data-action`: use roles and names (`getByRole('tab', { name: 'Units' })`).
- What an administrator does goes through `SignalKAdmin`, not the Admin UI. `restartSignalK()` restarts a server; `context.setOffline()` cuts the browser's connection.
- Another tab of the same browser: `signInInAnotherTab()`, then `returnToKip()`, because a headless tab is always visible and KIP checks the session when its tab comes back.
- A sign-in or an approved device at startup opens the first dashboard: wrap its cause in `opensDashboard()` before you look at the page. Inside KIP, nothing reloads: check it with `countLoads()`.
- Each test starts in a new browser context (no cookie, no `localStorage`, a new `kipUUID`), but the server keeps what earlier tests did: do not rely on it.
- The boat data changes all the time: never test an exact value.
- Embedded apps (Freeboard-SK) make their own requests: a test about KIP's requests counts only those of the page's main frame.
- Wait for what the user would see (`expect(...).toHaveText`, `waitForURL`), never for a fixed time. A long press holds the pointer for its duration: that is a gesture, not a wait.
