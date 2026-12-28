---
paths:
  - "src/app/core/session/**"
  - "src/app/kip-ui/session/**"
  - "src/app/core/config/application-data-api-client*"
  - "src/app/core/config/config-access*"
  - "src/app/core/config/config-file*"
  - "src/app/core/config/config-loader*"
  - "src/app/core/config/config-upgrade*"
  - "src/app/core/config/config-targets*"
  - "src/app/core/config/config-writer*"
  - "src/app/core/config/config.service*"
  - "src/app/core/config/local-config*"
  - "src/app/core/config/storage*"
  - "src/app/core/config/upgrade/**"
  - "src/app/core/signalk/signalk-requests.service.ts"
  - "src/app/core/signalk/signalk-delta.service.ts"
  - "src/app/core/interfaces/signalk-auth.interfaces.ts"
  - "src/app/kip-ui/pages/options/connection/**"
  - "src/app/kip-ui/pages/options/configurations/**"
---

# Session and storage rules

`src/app/core/session/session-scenarios.md` is the reference for sign-in, access and where a configuration is read and saved. It lists the participants (P), server modes (M), storage places (S), their combinations (C1…), use cases (U-…), events (E…) and decisions (D…).

- Read it before changing sign-in, session, device access or configuration storage.
- Code follows the file. When a change would contradict a combination, use case, event or decision, stop and ask: does the scenario change, or the code?
- Buttons of the sign-in, device access, first-start and Session UI carry `data-action` (what they do). Tests click by `data-action`, never by label, so labels can change freely.
- A scenario and its test change in the same commit, its end-to-end test in `e2e/` too. Tests name the id they cover (`C3`, `U-B3`, `E6`), so a scenario without a test, or a test without a scenario, shows.
- New behaviour in this area starts as a scenario, agreed with the maintainer, before code.
- Principle: a configuration lives on the server whenever the server allows it; the browser, or memory only, is the fallback when the server cannot read or write it.
- KIP reads the session from the server (`loginStatus`); it never stores a password or a user token.
- Every device access request goes through `DeviceAccessService`, which keeps the device's name and the one Signal K approved. Nothing else calls `AuthenticationService.requestDeviceAccess()` or `followDeviceAccessRequest()`.
- The request's lifecycle (send, wait, follow after a reload, cancel) still lives in `AuthenticationService`, which should only say who is signed in. A change that adds to it first moves it to `DeviceAccessService`, with its tests. `AuthenticationService` keeps the token: it checks and stores the approved one, and when it forgets the token it says so through a signal that `DeviceAccessService` follows to stop waiting (injecting `DeviceAccessService` there would be circular).
