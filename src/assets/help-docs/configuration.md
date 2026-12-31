## Configuration Management

Where KIP stores your configuration depends on whether you are signed in to the Signal K server:

- **Signed in** (recommended): the configuration is stored on the Signal K server, under your user. It loads on any device where you sign in with the same user (configuration sharing).
- **Not signed in**: the configuration is saved in this browser only.

At first start, KIP asks you to sign in when the server's security is on. Enter a Signal K user and password, or choose **Continue without signing in** when the server lets anyone read its data. KIP remembers the choice. To sign in, out, or as another user later, use the **Sign-in** section of **Options › Connection**. See "Creating a Signal K user" below to create a user.

Your dashboards, their widgets and your settings are a **profile**. You can keep several profiles and switch between them in **Options › Configurations** (see "Profiles" below).

## Signing In

KIP uses the Signal K server's own session, the same as the Signal K Admin UI:

- Each browser keeps its own session. Signing in or out on your phone does not change the session of another device, and two devices can be signed in as different users.
- In one browser, KIP and the Admin UI share the session: signing in as another user, or signing out, in one of them changes the other.
- You stay signed in until you sign out. KIP never stores your password.
- KIP shows your access level in the Sign-in section: **Admin**, **Read/Write** or **Read only**. A Read only user loads its configuration but cannot save changes.
- **Switch user** signs in with another Signal K account on this device: KIP then shows that user's dashboards and settings, on the same page.
- When the server uses single sign-on (SSO), **Sign in** in the sign-in dialog opens the provider's sign-in page, then brings you back to KIP, signed in. **Use another account** shows the user and password form instead, for an account made on the Signal K server; the X button, or <kbd>Esc</kbd>, returns to the first choices. When the server signs in through SSO by itself, KIP goes to the provider's page at start without asking. Signing out of KIP does not sign you out of the provider: to sign in as someone else, use a Signal K account or sign out at the provider.
- When the server's security is off, there is nothing to sign in to: everyone has full access, and the configuration stays in the browser.

A display without a user, such as a kiosk, can instead use **device access**: it connects on its own, with the rights an administrator approves. See [Device Access](#/help/device-access.md).

## Creating a Signal K User

To log in to Signal K, you must first create a user. Follow these steps to create a Signal K user:

1. Navigate to the Signal K server's **Security > Users** menu.
2. Click **Add** to create a new user.
3. Provide a **User ID** and **Password** for the user.
4. Assign **Read/Write** permissions at a minimum. To manage the templates of the boat, assign **Admin** permissions.
5. Click **Apply** to save the new user.

## Profiles

A profile holds your dashboards, their widgets and your settings. Every change is saved at once into the profile that is open. In **Options › Configurations**, the open profile is the selected one, with a check. Tap a profile to see its actions:

- **Open**: KIP shows its dashboards, without reloading.
- **Rename**, **Duplicate** (adds "<name> copy") and **Delete**. The open profile cannot be deleted.
- **Download**: saves the profile as a file, named after it.

**New** makes a profile and opens it. Give it a name, and choose what it starts from: **None** (an empty profile), a template of the boat (the default one is marked **Default**), or **Demo**, KIP's sample dashboards.

**Upload** takes a file from your device: a profile downloaded from KIP, or a configuration of an earlier version of KIP, which KIP updates. When a profile of the same name exists, choose **Replace** to put the file in its place, or **Keep both**. KIP says when it cannot use a file, for example one of a newer version of KIP.

Where your profiles are kept follows how you use KIP: signed in, on the Signal K server under your user, so they follow you on every device where you sign in; with device access, on the server under the device; otherwise, in this browser only. A Read only user has no **Configurations** tab: their changes last until KIP reloads.

The settings of the connection itself, such as this device's name and Remote Control, belong to the device, not to a profile. **Reset connection settings** in **Options › Connection › This device** clears them; the profiles stay.

## Templates

An admin also sees **Profiles | Templates** at the top of **Options › Configurations**. Templates are starting points anyone can use for a new profile.

- **New** in Templates makes a template and opens it to edit. **Edit** works on a template the same way: KIP shows the template's dashboards in place of your profile, and a banner on every page says which template you are editing. Every change goes into the template. **Done** gives your profile back, as it was, and brings you back to the templates.
- **Save as template**, in the actions of one of your profiles, makes a template of a copy of it.
- **Upload** in Templates adds a template from a file; **Download** saves one.

### Default Template

**Set as default template** copies a template into the default template: what a newcomer starts from.

- a user or a device that has no profile yet on the server;
- a read-only user without a profile of their own (they can rearrange it, but nothing is saved);
- the first time someone opens KIP without signing in, when the server lets anyone read.

Editing a template later does not change the default template: its row then says **changed since it was set**, and **Update the default template** copies it again. **Remove as default template**, or deleting its template, makes newcomers start from an empty profile. Profiles already made never change.

To give several boats the same start, download the template on one boat, then on each other boat upload it in Templates and set it as the default template.

## Updating From KIP 3 or 4

At the first start after the update, KIP finds the configuration of the earlier version and asks: **Upgrade** or **Start fresh**. Upgrade makes your configuration in use your profile, "My profile", and your other saved configurations profiles under their names. An admin is asked a second time, for the shared configurations of the server: upgraded, they become templates. The earlier configuration stays as it was.

## Start Fresh

When KIP cannot use your configuration, for example one saved by a newer version of KIP, it asks whether to **Start fresh**: your profiles are replaced by one new "My profile", made from the default template, or empty without one. Nothing of the old ones is kept.

## Advanced

**Allow saving widgets with invalid paths**, at the end of **Options › Configurations**, lets a widget keep a path the Signal K server does not send. It is for development and troubleshooting, and turns off again when KIP restarts.
