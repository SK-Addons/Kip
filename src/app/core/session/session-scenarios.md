# Session scenarios

The sign-in, access and configuration-storage behaviour KIP supports. Code in `core/session/` (session,
SSO, interceptor, where the configuration goes), `kip-ui/session/` (sign-in, device access and first-start
dialogs), `app-network-init.service.ts`,
`signalk-requests.service.ts`, `core/config/` (the configuration engine, and this
display's id and sign-in choice) and the Sign-in section follows this file. When a change
contradicts it, decide first whether the scenario or the code changes; a scenario and its test change
together. Each combination (`C3`), use case (`U-B3`) and event (`E4`) has an id that its test names.

> Status tag: **[ok]** implemented.

How the file works: three sets of criteria (P who connects, M how the server is set up, S where a
configuration can live), then their combinations (what KIP does), then use cases and events that run
through the combinations.

Principle: **configurations live on the server whenever the server allows it.** The browser, or memory
only, is a fallback for the cases where the server cannot read or write them.

Scope:
- This file sets the **expected result**: where a configuration is read from, and whether changes are
  saved. How it is carried out (memory, browser, server, reading, validating, retrying) belongs to the
  configuration engine (`core/config/`): `ConfigService` reads it for the session, saves its settings
  and dashboards, and replaces it.
- What the user keeps and manages as profiles and templates (Options › Configurations) is
  `core/config/profiles-scenarios.md`.

## 1. Criteria

### P: participants

Who connects to KIP on a boat. Several can be on board at the same time, each on their own device, or one
after the other on a shared one.

| Id | Participant | Connects with | Signal K rights |
|----|-------------|---------------|-----------------|
| P1 | Skipper | Own account (form or SSO) | admin |
| P2 | Crew member | Own account (form or SSO) | readwrite |
| P3 | Guest with an account | Read-only account (form or SSO) | readonly |
| P4 | Guest without an account | Nothing: opens KIP, continues without signing in | readonly (anonymous) |
| P5 | Fixed device (a screen under the mast, the helm MFD) | Device access token, approved once by an admin | what the admin granted at approval |

### M: server modes

| Id | Signal K security | Anonymous read (`allow_readonly`) | Sign-in |
|----|-------------------|-----------------------------------|---------|
| M1 | Off | n/a: everyone has full access | none |
| M2+ | On | Allowed | KIP form |
| M2− | On | Not allowed | KIP form |
| M3+ | On, with OIDC (SSO) | Allowed | SSO button, KIP form for local accounts |
| M3− | On, with OIDC (SSO) | Not allowed | SSO button, KIP form for local accounts |

M3 differs from M2 only in how one signs in; storage and rights are the same.

### S: storage

Where a KIP configuration can live, and who may read or write it.

| Id | Where | M1 | Read (M2/M3) | Write (M2/M3) |
|----|-------|----|--------------|---------------|
| S1 | Server, user folder (`applicationData/users/<user>/kip/`) | off | the user | the user, if readwrite or admin |
| S2 | Server, device folder (`applicationData/users/<device id>/kip/`) | off | the device | the device, if approved readwrite or admin |
| S3 | Server, Global (`applicationData/global/kip/`) | off | anyone, anonymous readers too (M2+/M3+) | admins |
| S4 | Browser (localStorage) | yes | yes | yes |
| S5 | Not saved: changes last until KIP reloads (kept by the configuration engine) | yes | yes | yes |

S3 holds the templates and the **default template** (D2), which the admin sets from one of them in
Options › Configurations (profiles-scenarios CF-A6). KIP only reads the default template, as the starting
configuration of whoever has none. Without it, KIP starts from its blank configuration (`config.blank.const.ts`).
The demo configuration is not a fallback: it stays a choice the user makes to start a profile with sample
dashboards (for example on demo.signalk.org).

### Facts from the server (2.38) behind these tables

- The session is the server's httpOnly cookie, per browser. KIP and the Admin UI of the same browser
  share it. Other devices are not affected by a sign-in or sign-out. On REST the cookie is read before a
  device token.
- `applicationData` is off when security is off: nothing can be read or saved on the server in M1.
- Writing a user or device folder needs `readwrite` or `admin`, and only the principal itself can write
  its folder: a read-only account's or device's folder can only be filled by an admin, by hand, on the
  server. Anonymous readers have a shared `AUTO` folder they can only read; KIP does not use it.
- A device's rights are the server's: when the access request names no permission, the admin picks it at
  approval (default Read only) and can change it later in Security › Devices, at once, without a new
  token. When the request names a permission, the admin can no longer change it at approval.
- A device access request carries the device's client id and a description. The admin sees the
  description in Access Requests, and Security › Devices keeps it. A device cannot read it back:
  `loginStatus` gives only its client id and level, and the list of devices, like any change to one, is for
  admins.
- A device already approved can send a new access request under the same client id: the server refuses
  only a second pending one. Approving it replaces the device's entry (the new description, the level chosen
  then, a new token); until then the earlier token keeps working, and a denial changes nothing. The device's
  folder is named after the client id, so its configuration stays.
- A device cannot change or withdraw a request that waits: only the admin answers it. The server keeps requests
  in memory and forgets them about an hour after they were sent, as a restart does (E8).
- A denied write (rights too low) is answered with 401, like a missing session, not 403.
- A revoked or expired device token is refused: `loginStatus` answers "not logged in" and every other
  request gets 401, even where anonymous read is allowed.
- With SSO, the server creates a local Signal K user at the first SSO sign-in (rights from the SSO
  groups) and issues its own cookie: an open session keeps working without Internet until it expires.
  A first SSO sign-in needs the identity provider, so usually Internet.
- SSO sign-in is a page navigation: KIP sends the browser to `oidcLoginUrl?redirect=<path>`, the
  provider signs the user in, and the server sets its usual session cookie and sends the browser back to
  `<path>`. The server accepts only a path on its own origin as `redirect`. KIP never sees a provider
  token; what comes back is the same cookie session as the form gives.
- `loginStatus` gives `oidcEnabled`, `oidcAutoLogin`, `oidcLoginUrl` and `oidcProviderName`. It does not
  say whether the current session came from SSO or from the form.
- Signing out of Signal K (`PUT /signalk/v1/auth/logout`) does not sign out of the provider: the next SSO
  sign-in in that browser goes through without a password, as the same person.
- A refused SSO sign-in (provider error, user creation off) lands on the Admin UI's sign-in page, not
  back in KIP: the server decides that.

## 2. What the user chooses in KIP

- **Sign in, or continue without signing in** (sign-in dialog; "Continue without signing in" only when the
  server allows anonymous read). KIP remembers the choice in `connectionConfig.signInExpected`.
- **Sign out** (KIP goes back to the startup sign-in) or **Switch user** (the sign-in dialog opens over
  KIP; signing in shows the same page as that user, closing it changes nothing).
- **Request device access** (only when nobody is signed in and the server accepts requests),
  **Cancel request**, **Remove device access**.
- **Receive other vessels** (`unsubscribeRemoteSources` off, the default): per device, applies at once (D19).
- **Reset the connection** (Options › Connection › This device): this device's settings start over, applied at once (D18).
- **Name of this device** and **Enable Remote Control** (Options › Connection): per device, kept in this
  browser with its id. The name names the device in Remote Control and in its device access request (D20).

## 3. Combinations: what KIP does

P and M are the inputs; the storage follows from them. "Read" lists where KIP looks for the
configuration, in order. "Default" is KIP's blank configuration.

| Id | P | M | Sign-in at start | Read | Changes saved to | Sign-in section |
|----|---|---|---|---|---|---|
| C1 | anyone | M1 | Never | S4, else default [ok] | S4 | "Connected, server security is off", Full access, no buttons [ok] |
| C2 | P1, P2 | M2, M3 | When nobody is signed in and `signInExpected` (always in M2−/M3−) | S1; none: first start (below) | S1 | "Signed in as <name>", Admin or Read/Write; Sign out, Switch user [ok] |
| C3 | P3 | M2, M3 | Same as C2 | S1, else S3 template, else default | S5 | "Signed in as <name>", Read only, says it cannot change the boat data; Sign out, Switch user [ok] |
| C4 | P4 | M2+, M3+ | When `signInExpected` | S4; first time: copied from S3 template, else default | S4 | "Connected without signing in", Read only; Request device access (if accepted), Sign in [ok] |
| C5 | nobody | M2−, M3− | Always | nothing until sign-in | — | (sign-in dialog, with Request device access when the server accepts requests) [ok] |
| C6 | P5 readwrite/admin | M2, M3 | Never | S2; none: first start (below) | S2 | "Device access: <name>" (D20), its id on a line under it, granted level; Remove device access only [ok] |
| C7 | P5 readonly | M2, M3 | Never | S2, else S3 template, else default | S5 | Same as C6, says it cannot change the boat data [ok] |
| C8 | P5 | M1 | Never | Same as C1 (no token needed, device access not offered) | S4 | Same as C1 [ok] |

First start of a user or device with no configuration on the server yet (C2, C6) [ok]:
- This browser already has dashboards: KIP asks, **Keep these dashboards** (saved on the server for
  this user or device) or **Start fresh**.
- Else, no question.
- Starting fresh is the default template (S3), else KIP's blank configuration, saved on the server. The question
  has no close button: both answers lead to a usable configuration, which KIP shows without restarting.
- The first start is part of the startup: the question shows over the startup spinner, like the sign-in
  dialog before it, and KIP opens on the first dashboard of the configuration it gives.

A write of the active configuration the server refuses: KIP checks the session first. Signed out or
another identity: KIP follows it (§6). Rights lowered: KIP keeps the changes in memory (S5) and tells the
user they are not saved. [ok]

## 4. Use cases

Each use case runs in every server mode where it makes sense and refers to the combinations above.
"Check on device" is the manual test.

### A. Skipper alone (P1, with or without P5)

- **U-A1 First start, M1.** KIP starts at once, default config in the browser (C1). [ok]
- **U-A2 First start, M2 / M3.** Sign-in dialog, then the first start (C2). In M3 the SSO button
  comes first; the form is behind "Use another account". With automatic SSO (D14), KIP goes to the
  provider without showing the dialog. [ok]
- **U-A3 Same skipper, phone and MFD.** Signs in on both. Each device has its own cookie; both load the
  same S1 config. A change saved on one appears on the other after a reload. Signing out on one leaves
  the other signed in. [ok]
- **U-A4 Skipper adds a fixed display (P5).** On the display: Connected without signing in (C4) or
  sign-in dialog (C5) → Request device access. Before sending, KIP says what device access is for; once KIP
  runs, the dialog links to the Device Access help, which explains the approval and what each level
  allows (Read/Write keeps the display's own configuration, Admin adds what only an administrator can
  do in KIP, Read only always starts from the template). The request names no permission. It asks for the
  Name of this device, required, filled in when the device has one, and sends "KIP Device - <name>" as the
  request's description (D20). While an earlier request of this device still waits (after Cancel request), the
  field shows that request's name and cannot be changed: Send request waits on it. The skipper approves in the
  Admin UI → C6 or C7. [ok]
- **U-A5 The fixed display stays a device.** A display with a token always connects as the device, also
  after a reload or a restart. To use it otherwise, Remove device access: KIP goes back to the normal
  choice (sign in, continue without signing in, or request device access again). [ok]

- **U-A6 Rename a fixed device.** The skipper changes the Name of this device on a device
  with device access. The server cannot rename it from there (it keeps the name of the request), so KIP says
  first that a new device access request will be sent and must be approved in the Signal K Admin UI, that the
  device keeps its access and its configuration while it waits, and that the admin chooses the level again
  (Read only unless they pick another). Confirmed: KIP sends the request under the same id, with the new name.
  On a device, the name is taken when the field is left or Enter is pressed, not while the skipper types.
  Cancel keeps the old name and sends nothing.
  - While it waits, the device keeps working with its token and its old name; the Sign-in section shows the
    new name waiting (Open Access Requests, Remove device access) and the name field shows it, and cannot be
    changed. There is no Cancel request: the device cannot withdraw its request, and the server would still
    apply an approval. To stop it, the admin denies it. Remove device access stops KIP waiting.
  - A reload or a restart follows the request again, at the start of the device's session, also when the admin
    answered it meanwhile.
  - Another new name while an earlier one still waits, or was approved meanwhile: KIP says so and follows the
    earlier one (U-A4, U-A7).
  - Approved: KIP keeps the new token, shows the new name and the level granted (E5, D9 when it is lower).
  - Denied, or forgotten by the server (E8): the old name stays; KIP says why.
  - Without device access (a user, a guest, security off), the name changes at once, with no request. [ok]
- **U-A7 An earlier request was answered while KIP did not wait.** A request KIP stopped waiting for
  (Cancel request) and that the admin approved meanwhile: the next Request device access takes its token
  instead of sending a new one. Denied meanwhile: a new request is sent. [ok]

Check on device: A2 (form and Create), A3 (two devices, sign out on one), A4 (request, approve with each
level, reload, the display keeps its access), A5 (remove, choose again), A6 (rename, approve with another
level, then deny one).

### B. Skipper and guests in read-only (P1, P3, P4, with or without P5)

- **U-B1 Guest without an account, M2+ / M3+.** Continues without signing in (C4). Next start: no sign-in dialog, same browser config. Commands that write to Signal K are refused by the server. [ok]
- **U-B2 Guest without an account, M2− / M3−.** Sign-in dialog, no way around it (C5). [ok]
- **U-B3 Guest with a read-only account.** Signs in (C3): their own config if the admin placed one,
  else the template, else the blank one. Can rearrange dashboards for the visit. [ok]
- **U-B4 Skipper prepares the template.** Makes or edits a template and sets it as the default template
  (profiles-scenarios CF-A1, CF-A6; admin only). The next C3 without a config, the next new C4 browser, C6 and C7
  displays and new accounts start from it. Changing it later does not change configurations already
  created.

Check on device: B1 (continue, reload, no sign-in dialog), B3 with and without a template, B4.

### C. Full crew (P1, P2, P3, P4, P5 at the same time)

- **U-C1 Everyone signed in at once on their own devices.** Each loads their own config. No one signs
  anyone else out. A crew member's change does not appear for the skipper. [ok]
- **U-C2 Shared helm tablet.** Skipper signed in → Switch user → crew member signs in → the tablet
  goes on with the crew member's config, on the same page (L-B1). [ok]
- **U-C3 Admin UI in the same browser.** The skipper signs in to the Admin UI as another user in another
  tab: KIP sees a new identity and goes on with that user's config (L-D1). Never writes the old config to the
  new user. [ok] On a device display, KIP ignores it and stays the device. [ok]
- **U-C4 The skipper signs out on their phone.** The fixed display and the crew devices keep running. [ok]

Check on device: C1 with two users, C2, C3.

### D. Charter fleet (C on each boat, several boats, customers who change)

Each boat has its own Signal K server. Nothing syncs configurations between boats: an account can be the
same on all boats (SSO), its KIP configuration is per boat.

- **U-D1 Boat standard configuration.** The company sets the default template on each boat (CF-A7). Customers
  who do not sign in, sign in read-only, or sign in for the first time start from it.
- **U-D2 Customer signs in with the company SSO.** Like U-A2 in M3. [ok]
- **U-D3 Customer without the SSO provider.** An open session keeps working until its cookie expires. A
  new sign-in uses a local Signal K account ("Use another account") or continues without signing in
  (M3+). [ok]
- **U-D4 Customer leaves.** Signs out; the next customer starts clean. Fixed displays keep running across
  customers. [ok]

Running a fleet (Internet on board, fallback local accounts, deploying configurations to every boat) is
the fleet manager's job, not KIP's.

### Administration (P1: the boat's admin, or a fleet admin)

For KIP an administrator is a P1: same session, rights and storage. What changes is the tasks. Each one
says where it is done: in KIP, in the Signal K Admin UI, or outside (fleet tools, SSO provider).

| Task | Where |
|------|-------|
| Prepare or change the default template | KIP, Options › Configurations › Templates: edit a template, then Set as default template (CF-A1, CF-A6) |
| Manage the templates | KIP, the same list (CF-A2 to CF-A5) |
| Create accounts, choose their rights | Admin UI › Users, or the SSO provider's groups (M3) |
| Approve a fixed display, set or change its rights | Admin UI › Access Requests, then Devices |
| Revoke a display or an account | Admin UI; KIP reacts by itself (E6, E4) |
| Force sign-in, or allow anonymous read | Admin UI › Security (M2+ / M2−) |
| Fix a user's or a display's configuration | KIP on that device (Switch user, or Remove device access and sign in), or a file placed by hand on the server |
| Deploy to many boats, manage accounts across a fleet | Fleet tools and SSO provider, outside KIP |

- **U-ADM1 Prepare the template on a boat.** The admin makes a template (New, or Save as template from one of
  their profiles) or edits one, then sets it as the default template (CF-A3, CF-A5, CF-A1, CF-A6). Their own
  profile is unchanged.
- **U-ADM2 Spread the template across a fleet.** On a reference boat: Download the template. On each other boat,
  signed in as admin: Templates › Upload, then Set as default template (CF-A7). The admin's profiles are unchanged.
- **U-ADM3 Approve, adjust and revoke a fixed display.** Request from the display (U-A4), approve with a
  level in the Admin UI, change it later in Devices, delete it to revoke. KIP on the display follows:
  C6/C7 after approval, the new level at the next session check (E5), E6 after revocation. [ok]
- **U-ADM4 Choose the boat's mode.** Forcing sign-in (M2−) means guests need an account (C5, then C2/C3);
  allowing anonymous read (M2+) lets guests continue without signing in (C4) and start from the
  template. [ok]
- **U-ADM5 Help a user or a display.** Sign in on the device with Switch user to see and fix the
  configuration, then switch back. On a display with a token: Remove device access first (D4), which
  needs a new device access request afterwards. [ok]

Check on device: ADM1 (Save to Global, own config unchanged), ADM2 between two servers, ADM3 with each
level.

## 5. Events

What happens to a running KIP. Applies to every participant unless said.

- **E1 Reload, or the browser is closed and reopened.** Same session (the cookie persists), same
  config. Changes kept in memory (S5) are gone. [ok]
- **E2 Server restarts, network lost, at sea out of Wi-Fi range.** KIP keeps the last known session and
  reconnects; no sign-in dialog because of a failed check. [ok]
- **E3 Back on the KIP tab, or the PWA resumes.** KIP checks the session again. [ok]
- **E4 Cookie expired (device off for days).** P1/P2/P3: startup sign-in at the next start or check, then
  their own config (L-C3). [ok]
- **E5 The user's or device's rights change in the Admin UI.** Applied at the next session check: the
  Sign-in section shows the new level. What a save does then belongs to the configuration (D9). [ok]
- **E6 Device token revoked or expired.** The token does not renew itself. KIP deletes it at once, tells
  the user, and goes back to the normal choice (U-A5), where Request device access starts again. When
  the startup sign-in dialog shows, it says why at its top; otherwise a toast says it. [ok]
- **E7 Device access denied.** Toast; Sign-in section back to Request device access. [ok]
- **E8 Connection lost while a device access request waits.** KIP keeps waiting on the same request and
  reads the answer once the server is back; a reload waits on it again. A server restart forgets the
  request: KIP says so, and Request device access sends a new one. [ok]
- **E9 Update from KIP 3 or KIP 4.** KIP starts and finds their configuration: it always asks, **Upgrade** or
  **Start fresh**, during the startup; an admin is asked a second time, for Global's configurations
  (profiles-scenarios CF-U1). The questions have no close button. An accepted upgrade shows its progress, then the
  upgraded dashboards. Start fresh gives a new configuration, as a first start does. The original stays as it was,
  in the older KIP's file on the server or in the browser's keys KIP 4 used, to send when an upgrade goes wrong.
  - Read-only account or device: KIP says it cannot save the upgrade and to ask the administrator, and asks for the visit:
    **Use a converted copy** or **Start fresh**. Nothing is saved, so it asks again at each start. [ok]
  - KIP 4 signed in (config on the server): sign-in dialog once (KIP does not store the password), then
    the question; the KIP 4 config is upgraded into profiles and templates (CF-U1).
  - KIP 4 local (config in the browser): the question, then the browser config is upgraded into "My profile"; no sign-in dialog in
    M1 / M2+; sign-in dialog in M2− / M3−. [ok]
  - KIP 4 "connected to another server": not supported; KIP talks only to the server that serves it. [ok]
- **E10 Remote access through an HTTPS tunnel (Victron VRM) or reverse proxy.** Same behaviour as on
  board: cookie, WebSocket over `wss://`, sign-in. To check in every server mode. [ok]
- **E11 Back from SSO without a session** (the provider's answer did not reach the server, or the
  cookie was not set on this address). With automatic SSO, KIP tries again; after 3 automatic attempts
  in this tab it shows the sign-in dialog instead. A session that comes back resets the count. [ok]

## 6. Sign-in, and where KIP opens

One question decides what the user sees: **is there still a session to show behind the sign-in?**

**KIP starts.** The sign-in shows over the startup spinner, only when nobody is signed in and either the
server requires it or this display expects a user (`signInExpected`). Then KIP opens the address it was
given, else its first dashboard.

- **L-A1** Already signed in, or an approved device: no sign-in. [ok]
- **L-A2** Nobody signed in, sign-in expected or required: startup sign-in first. [ok]
- **L-A3** "Continue without signing in" chosen before, or security off: no sign-in. [ok]
- **L-A4** No configuration yet: the first start (§3), its question included, then the first dashboard. [ok]
- **L-A5** The admin left a default template (S3): as L-A4, on the template's first dashboard. [ok]
- **L-A6** SSO: the provider, then KIP opens the same way. [ok]
- **L-A7** An address with a route is followed (`#/dashboard/3`, `#/options`), after the sign-in when one is
  needed, also when the page is reloaded. A page or a dashboard that does not exist opens the first
  dashboard. The Chartplotter's place follows the user's own setting. An address gives no right. [ok]

**The user acts inside KIP**: the sign-in dialog opens over KIP, and KIP comes back to the same page. The
startup sign-in never shows.

- **L-B1** Switch user. [ok]
- **L-B2** Sign in, from KIP used without an account. [ok]
- **L-B3** The dialog is closed: nothing changes. [ok]
- **L-B4** Wrong password: the dialog stays, with the error. [ok]
- **L-B5** The new user has no configuration: the first start, its question over the waiting screen, then the
  same page. [ok]
- **L-B6** The device access requested from the Sign-in section is approved. [ok]
- **L-B7** Switch user with SSO: the provider, then the same page. [ok]

**No session is left**: KIP goes back to the startup sign-in, with nothing of the previous user behind it,
then opens the first dashboard. "Continue without signing in" stays offered where the server allows reading.

- **L-C1** Sign out. [ok]
- **L-C2** Remove device access. [ok]
- **L-C3** The session ended by itself (cookie expired, signed out in another tab, device access revoked): the
  sign-in says why. [ok]
- **L-C4** Reset connection, with nobody signed in and a server with security. [ok]

**Someone else signs in, in another tab of this browser**:

- **L-D1** KIP follows without asking and stays on its page; from a dashboard, it opens the new user's first
  one. The startup sign-in, when it shows, gives way to them. [ok]

**KIP cannot get what it needs to start** (at startup, or while a session is replaced). KIP opens nothing until it
has the user's configuration: on an empty dashboard, nothing would be saved. It shows no toast.

- **R1** The server does not answer, or fails to read or save the configuration: the startup screen says so, and
  KIP tries again after 3, 5 then 10 seconds. A first start's question is not asked again. KIP looks again before
  each save: dashboards made on another display while the question or the server waited stay. [ok]
- **R2** Still nothing: a message says what failed and to check the Signal K server and the connection, with Try
  again. Behind it, KIP checks every 30 seconds, and at once when KIP comes back to the screen or the device to its
  network. It goes on by itself as soon as it can. One sound when the message shows, one when KIP goes on: the
  checks are silent. [ok]
- **R3** The connection drops while another user takes over: as R1 and R2, then where that change leads. [ok]
- **R4** KIP cannot use the configuration: it comes from a newer version of KIP, from one that is too old, or it is
  something else. KIP says why and asks: Start fresh or Cancel. A missing or invalid setting is not a reason: it takes
  its default. [ok]
  - Start fresh: the user's or device's profiles are replaced by one new profile, from the default template, else KIP's
    blank configuration (CF-G7). Nothing of the old ones is kept.
  - Cancel at startup: nothing changes, and KIP goes back to the sign-in, also with automatic SSO.
    Where nobody else can sign in (a device, a server without security), a message stays, with Try again.
  - Someone is signed in and another user signs in, in KIP: KIP asks before it changes the session. Cancel leaves the
    user who was there signed in, on the same page. Start fresh leads where that change leads, without asking again.
    With SSO, or a sign-in in another tab, the session has already changed: as at startup.
  - A read-only user has nothing to replace: KIP says so, and shows a new configuration for the visit.
  - An older configuration KIP can upgrade (KIP 3 or 4) is not one of them. Found at startup: E9. Uploaded
    while KIP runs: KIP upgrades it, without a question (CF-B5).
  - KIP 2's configuration is too old. Its file on the server stays as it is.
  - KIP refuses to upload a configuration it cannot use, and does not offer to keep one found in this browser.
  - Another display with a newer KIP takes the configuration over while this one runs: KIP writes nothing more in it
    once it finds out, and says so.

When the server itself is off, the browser cannot load KIP: it shows its own error page.

In every case the page is not reloaded, except to go to the SSO provider. While a session is replaced, KIP
shows its background, then the startup spinner if it takes long. If the change fails, KIP reloads the page.

The startup screen, and the sign-in dialog over it, show in the theme (Light or Dark) of the last session on this
device. They are Dark when KIP does not know it yet, and always from 19:00 to 7:00 on the device's clock. Once the
configuration is read, KIP shows the user's own theme.

### The sign-in dialog

- **At startup** (KIP still loading): the dialog shows over the startup spinner, without dimming it. It
  cannot be closed (no close button, no Escape). Its low-key action, left of Sign in, depends on the
  server: "Continue without signing in" when it allows anonymous read; else "Request device access"
  when it accepts device access requests (the only way for a fixed display to connect there); else
  none. A step back in the browser does not close it. [ok]
- **Once KIP runs** (Sign in, Switch user): the dialog opens over KIP with KIP's usual dialog backdrop,
  closes with its close button or Escape, and shows neither the continue link nor the server line. [ok]
- **Server with SSO (M3):** "Sign in" comes first and goes to the provider's page. Its texts name neither
  SSO nor the provider: for the crew, it is the way to sign in. "Use another account" shows the form
  instead, for a Signal K account. The low-key action stays the same (continue, or request device access).
  From the form, the close button or Escape goes back to these choices, and forgets what was typed, at startup
  too. Once KIP runs, a second time closes the dialog. [ok]

## 7. Sign-in section

The Sign-in section shows who is signed in, with which rights, and the actions that change it. Where the
configuration is saved is not its subject: the Configuration page shows that.


- P1/P2/P3: Sign out, Switch user. [ok]
- P4: Request device access (if the server accepts requests), Sign in. [ok]
- P5: "Device access: <name>" (D20), the device's id on a line under it, to find it in the Admin UI's
  Security › Devices; Remove device access only. A new name waiting for approval shows under the title, with
  Open Access Requests and Remove device access, no Cancel request (U-A6). [ok]
- Device access requested: Cancel request. [ok]
- An SSO user shows as any user, "Signed in as <name>": the server does not say how the session was
  opened. [ok]

## 8. Decisions

- **D1 Read-only account.** Once signed in, KIP loads the account's own configuration from the server,
  one of an older KIP included (E9); if there is none, the template, else the default configuration. KIP never saves it on the server.
- **D2 Default template.** The configuration in Global that the admin sets from one of the templates (CF-A6),
  read by KIP wherever Global is readable. Starting configuration for a first start without a configuration, a
  read-only account or device without one, a browser without an account, and fleet customers. It lets the admin
  force sign-in, or allow anonymous read, and still control what is on screen.
- **D3 Device rights are the server's.** KIP's device access request names no permission; the approver
  chooses. The Device Access help explains the levels.
- **D4 A display with a device token stays a device.** It always connects with its token; its Session
  block offers only Remove device access. Removing the token sends KIP back to the normal choice.
- **D5 Revoked or expired device token.** KIP deletes it at once and tells the user.
- **D6 Read-only account editing dashboards.** Allowed for the visit; kept in memory; lost at reload.
- **D7 Template for new full accounts.** Starting fresh, on a first start, uses the template when
  there is one.
- **D8 Read-only device.** Same storage as a read-only account (C7): reads its folder, else the template;
  changes kept in memory.
- **D9 Rights lowered while KIP runs.** A refused write switches KIP to memory-only saving, with a
  message; the next session check shows the new level.
- **D10 No server storage (M1, or nothing readable).** KIP works from the browser (S4) or memory (S5).
  No server-side storage through the KIP plugin.
- **D11 A device display ignores other sign-ins.** In device mode KIP does not follow a user who signs
  in to the Admin UI in another tab of the same browser: it stays the device, with the device's
  configuration. The server reads the cookie before the device token on REST, so KIP's requests
  with the device token leave the cookie out (fetch `credentials: 'omit'`); the WebSocket uses the token.
- **D12 Device access from the startup sign-in dialog.** On a server without anonymous read (M2−/M3−),
  the startup sign-in dialog offers Request device access instead of Continue without signing in, so a
  fixed display can connect there (U-A4). The request goes through Signal K's REST access request,
  which works without an account and without the WebSocket; KIP waits for the answer on the startup
  screen. The Sign-in section sends its request the same way.

- **D13 SSO sign-in.** Offered when the server has SSO (`oidcEnabled`), as the main "Sign in" of
  the sign-in dialog. KIP sends the whole page to the server's SSO login with the current page as the
  way back, and finds the session there as after the form. Choosing it counts as choosing to sign in
  (`signInExpected`).
- **D14 Automatic SSO.** When the server asks for it (`oidcAutoLogin`) and KIP would show the startup
  sign-in dialog with `signInExpected` set, KIP goes to the provider directly. Never inside an iframe
  (the provider refuses to show there), at most 3 automatic attempts per tab (E11), and none when the
  tab cannot keep the count. Otherwise the dialog shows, SSO button included.
- **D15 Sign out with SSO.** Sign out signs out of Signal K only, as for a local account; the provider
  session stays open. Sign out sets `signInExpected` to false, so KIP does not go back to the provider
  by itself (D14): the startup sign-in shows (L-C1); reloaded there, it shows again in M3−, and KIP
  starts without signing in in M3+. Signing in as someone else uses the form, or signing out at the provider.
- **D16 What KIP offers follows the session's rights.** Changing data or KIP's records on the server
  (remote control, history series) needs Read/Write; reading or changing a plugin's configuration needs
  Admin; security off allows both. KIP skips what the rights forbid instead of getting a refusal, and
  greys an offer it cannot carry out, saying why. A page that is of no use without the right is not offered
  (Remote Control in Settings); opened by its address, it says which right it needs. Reading data and
  history stays open to every session the server lets read. The KIP plugin applies the same rule on its
  routes.
- **D17 A fixed device keeps its id.** Its device access token is tied to the device's id
  (`kipUUID`). Resetting the connection configuration (Options › Connection › This device) would give it a new id,
  so it is greyed for a device, with a note: Remove device access first (D4).
- **D18 Resetting the connection applies at once.** The device gets a new id, `signInExpected` is set
  again and remote sources come back, without restarting KIP: remote control leaves the old id and goes on
  under the new one, KIP stops waiting on a device access request sent under the old id and sends any new one
  under the new id, and with no session KIP goes back to the startup sign-in (L-C4).
- **D19 Remote sources follow the choice at once.** Turned off, KIP drops what it received from other
  vessels and aids to navigation, then opens its WebSocket again for this vessel only; turned on, it opens
  it again for every context. Opening it again is not a lost connection. Without a connection, the choice
  waits for the next one.

- **D20 One name per device.** The Name of this device and Enable Remote Control belong to the
  device, not to who uses it: kept in this browser beside its id (`kipUUID`), never in a user's
  configuration, so two devices of the same user have their own name and their own Remote Control. Remote
  Control lists the device by its name, and its device access request sends "KIP Device - <name>" as its
  description, so the admin tells the devices apart in Access Requests and Devices. KIP cannot read the
  description back from the server (§1), so the name KIP keeps is the one it shows; a description the admin
  changes in the Admin UI does not come back to KIP. Once the admin approves a request, the device takes the
  name that request carries (U-A6, U-A7). The name is required on a device with device access and
  while Remote Control is on: empty there, its field shows its error at once. Resetting the connection (D18)
  starts the device over: a new id, no name, Remote Control off.
  - Taken over in the update from KIP 4 (E9): KIP 4 kept them in the user's configuration (`instanceName`,
    `isRemoteControl`). The device that upgrades the configuration takes them, and the upgraded configuration
    does not hold them, so no two devices get the same name. The user's other devices start with no name and
    Remote Control off. [ok]

## 9. Open questions

None at the moment.
