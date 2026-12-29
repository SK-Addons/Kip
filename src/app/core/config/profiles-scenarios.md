# Profiles and templates scenarios

What the user keeps as configurations and how they manage them: profiles, templates, the default template,
Upload and Download (Options › Configurations). Code in `core/config/` (the profiles, the templates, the template
being edited, the upgrade) and `kip-ui/pages/options/configurations/` follows this file. Where a session reads and
saves its configuration (server, browser or memory) is `core/session/session-scenarios.md`: this file builds on its
participants (P), server modes (M), storage (S) and combinations (C). Each case has an id (`CF-A1`) that its test
names.

> Status tag: **[ok]** implemented.

## 1. Words

| Word | Meaning |
|------|---------|
| Profile | A user's or device's named configuration: dashboards, their widgets and settings |
| Open profile | The profile KIP shows and saves to now. Open: KIP loads a profile and its dashboards show |
| Template | A configuration in Global that anyone can start a new profile from |
| Default template | The configuration KIP gives by itself to a session without one (D2) |
| Default configuration | What a session starts from: the default template, else KIP's blank configuration |
| Edit | The admin works on a template, its dashboards and settings, in the template mode (CF-A1) |
| Start fresh | All the user's or device's profiles are replaced by one new "My profile" made from the default configuration. Nothing is kept |
| Empty | KIP's blank configuration, as a starting point. It is never listed |
| Demo | KIP's sample dashboards, as a starting point |

## 2. Principles

- **CF-P1 Each KIP works alone.** Signal K does not tell KIP that a configuration changed elsewhere: KIP finds out
  when it saves, and the configuration engine's rules apply (a setting: the last write wins; a dashboard: its id is
  tested first, and on a conflict KIP drops what waits to be saved for that profile or template, reads it again when
  it is the open one and says so; the changes of the others go on). It reads that profile, even when another device
  opened another one. When the user opened a profile or a template before the answer, KIP stays on it, and says that
  the changes of the profile left were not saved.
- **CF-P2 A reload keeps what was saved.** Every operation is saved when it is done, in one write that succeeds or
  changes nothing. A reload of the browser loses only a dashboard edit not yet validated and the template mode.
- **CF-P3 A change of session ends the session's work.** A write prepared for one identity is never sent for
  another; KIP then shows the new identity's profiles (session-scenarios §6).
- **CF-P4 Storage follows the session.** Profiles live where the session saves (session-scenarios §3): the user's
  folder (S1), the device's folder (S2) or the browser (S4). The user never chooses it, and it never changes during a
  session, only with a change of user or mode. KIP never keeps a profile in the browser on its own. A session that
  keeps its changes in memory (S5: read-only account or device) has no profiles to manage.

## 3. Storage

- The profiles of a user or device are one file: the id of the open profile (`activeProfile`), and the profiles by
  id, each with its name. KIP opens `activeProfile` at start, and saves each change straight into the open profile.
  Opening another profile changes `activeProfile` only.
- In the browser (S4), the same: an index key with the open profile's id and the ids, and one key per profile, so
  that a change rewrites that profile only.
- Global holds the templates by id, each with its name, the default template, and the id of the template it was set
  from (`defaultTemplateSource`).
- Ids are the keys; names are data. Renaming moves nothing. Names are unique within a list (case and spaces at the
  ends ignored); there is no reserved name.
- An unnamed open profile, as after a first start, is named "My profile".

## 4. Who sees what

| Session (session-scenarios §3) | Configurations tab |
|--------------------------------|--------------------|
| Admin user or device (C2, C6) | The switch **Profiles \| Templates**; New and Upload act on the list shown |
| Read/Write user or device (C2, C6) | Profiles only: no switch, no Templates, no trace of Global |
| Browser: no account, security on (C4) | Profiles, kept in this browser; New offers the server's templates when anonymous read is allowed |
| Browser: security off (C1) | Profiles, kept in this browser; New offers Empty and Demo |
| Read-only account or device (C3, C7) | No tab (D16); opened by its address, it says it needs Read/Write access |

The tab is shown only when the session can save its configuration. The Advanced section (allow saving widgets with
invalid paths) stays at its end. Nothing in the tab says where profiles are saved.

## 5. Use cases

### Profiles

- **CF-B1 See the profiles.** One list; the open profile is the selected item, with a check. A tap on a row opens its
  actions (CF-B2): changing profile takes two deliberate taps.
- **CF-B2 Act on a profile.** Its actions, in two groups: **Open**, **Rename**, **Duplicate**, **Delete** |
  **Save as template** (admin), **Download**. The open profile has no Open and no Delete. Download is always last.
  Duplicate adds "<name> copy" without opening it. Delete asks first.
- **CF-B3 New profile.** A name (required), and **Template**: None (Empty) by default, then the templates KIP can
  read (the default template marked "Default"), then Demo. Create makes the profile from it and opens it.
- **CF-B4 Open a profile.** KIP shows its dashboards without reloading. What the previous profile held was saved
  already (CF-P2).
- **CF-B5 Upload a profile.** The browser's file picker, for JSON files. KIP hands the file to the configuration
  engine, which says what it is:
  - a KIP 5 profile: **Upload profile**, the file shown, its name filled in from the file; Upload makes the
    profile and opens it. A new profile gets dashboards and widgets of its own, so it shares no history with the
    one the file came from; Replace keeps the file's;
  - a KIP 3 or 4 configuration: the same, with "This configuration is from an earlier version of KIP. It will be
    updated."; the engine upgrades it before it is saved (it does not bring the device's name or Remote Control);
  - a name in use: "A profile named "<name>" already exists." (and "It is the one open now." when it is), with
    **Replace** and **Keep both** ("<name> 2"). Replacing the open profile shows its new dashboards;
  - a newer KIP's configuration, or a file that is not a KIP configuration: **Can't use this file**, with the
    reason; nothing is made.
- **CF-B6 Download.** The profile as a JSON file named after it.

### Templates (admin)

- **CF-A1 Edit a template.** Edit (in the template's actions, or a tap on its row then Edit) puts the admin in the
  template mode: KIP shows the template's dashboards in place of the admin's profile, without reloading, and saves
  every change straight into the template, in Global. A banner on every page, dashboards included, says "Editing
  the template "<name>"." with **Done**; Done gives the admin their profile back, as it was, and shows the
  Templates list again, where the edit started. During the mode, KIP asks the plugin to record no history for the
  template's widgets, and Remote Control does not show its dashboards as this device's. A reload ends the mode
  (CF-P2). Opening one of the admin's profiles, or New in Profiles, ends it too.
- **CF-A2 Act on a template.** Its actions: **Edit**, **Rename**, **Duplicate**, **Delete** | **Set as default
  template**, **Download**. The template being edited has no Edit and no Delete.
- **CF-A3 New template.** As CF-B3 in Templates: the template is made and the admin edits it (CF-A1).
- **CF-A4 Upload a template.** As CF-B5 in Templates: the template is added, not edited. A name in use offers
  Replace and Keep both; replacing the template being edited shows its new dashboards.
- **CF-A5 Save as template.** In the actions of one of the admin's profiles: a copy of it becomes a template.
- **CF-A6 Set the default template.** **Set as default template** copies the template into the default template
  and remembers it as its source. Only this deliberate action changes what newcomers get: editing a template never
  does. The source's row shows a boat and "Default template"; once the source changed since, "Default template ·
  changed since it was set", and its actions offer **Update the default template**. **Remove as default template**
  deletes the default template: newcomers start from KIP's blank configuration. Deleting its source does the same.
- **CF-A7 Spread a template across a fleet.** On each boat: Templates › Upload, then Set as default template.

### Who

- **CF-C Read-only account or device.** No tab (§4); its changes last until KIP reloads (D6, D8).
- **CF-D Browser without an account.** As CF-B1 to CF-B6, kept in this browser. Signing in later shows the account's
  profiles; this browser's stay, and come back when nobody is signed in again. A first start of an account with
  nothing on the server: **Keep these dashboards** takes a copy of the open profile of this browser only, with
  dashboards and widgets of its own (session-scenarios §3).
- **CF-E Security off.** As CF-D, without Global: no templates.
- **CF-F Device with a device token.** Its level decides: read-only as CF-C, Read/Write as the profiles cases, admin
  with Templates too. Its profiles are in its own folder; Remove device access leaves them there.

## 6. Events

- **CF-G1 Rights lowered while KIP runs.** D9 applies; the tab goes; an operation refused changes nothing.
- **CF-G2 Admin rights lost in the template mode.** KIP leaves the mode, gives the admin their profile back and says
  they can no longer change the template.
- **CF-G3 Connection lost.** A warning under the tab's intro, and the actions are greyed, as the Sign-in section
  does; an operation already sent that fails changes nothing and says so. A browser session is not affected.
- **CF-G4 Another device of the same account.** CF-P1 applies. It opens another profile: this device follows at its
  next load. It renames or deletes a profile: an operation here on it fails, and KIP reads the list again. KIP reads
  the list each time the tab opens.
- **CF-G5 Reload during an operation.** The operation is done or not (CF-P2).
- **CF-G6 Change of identity.** CF-P3.
- **CF-G7 A configuration KIP cannot use at start.** R4's Start fresh replaces the user's or device's profiles with one
  new profile; nothing of the old ones is kept.

## 7. Upgrade from KIP 3 and 4

- **CF-U1** At the first start after an update (E9), KIP reads the older file and leaves it as it was, a copy to send
  when an upgrade goes wrong. Each question is **Upgrade** or **Start fresh**:
  - the user's or device's configurations: upgraded, the one in use becomes the open profile, "My profile", and the
    other named ones become profiles under their names; Start fresh makes one new profile instead;
  - with admin rights, a second question for Global's configurations, asked only when some are not templates yet:
    upgraded, they become templates under their names; one whose name is already a template was upgraded before and
    is left out. Start fresh makes none. KIP 4 had no default template: there is none to take over.
  - Another device of the same account that upgraded first: this one takes its profiles.
- **CF-U2** An older configuration uploaded while KIP runs (CF-B5) is upgraded by the engine, without a question.

## 8. Screen

- **CF-S1 Texts.** A tab intro of one line ("A profile holds your dashboards, their widgets and your settings."),
  and one line under the switch per list, the same room for both so that switching moves nothing: Profiles "Keep
  other setups to work on, and switch between them.", Templates "Starting points anyone can use for a new profile."
  No text says where profiles are saved; the help explains more.
- **CF-S2 Dialogs.** A title with a close button, a line above the actions, Cancel and one default button (filled),
  greyed while it cannot be sent. Enter in the name field sends; Escape closes. "A name is required." once the field
  was left empty or on sending; "A name already in use." at once. New focuses its name field; the others focus their
  default button, Delete included.
- **CF-S3 Keyboard.** Tab follows the screen: intro, warning, switch (one Tab stop, the arrows move the choice), the
  rows, Upload, New, Advanced. The actions sheet takes the focus on its first action; Escape closes it and gives the
  focus back to its row.
