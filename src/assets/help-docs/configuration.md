## Configuration Management

Where KIP stores your configuration depends on whether you are signed in to the Signal K server:

- **Signed in** (recommended): the configuration is stored on the Signal K server, under your user. It loads on any device where you sign in with the same user (configuration sharing).
- **Not signed in**: the configuration is saved in this browser only.

At first start, KIP asks you to sign in when the server's security is on. Enter a Signal K user and password, or choose **Continue without signing in** when the server lets anyone read its data. KIP remembers the choice. To sign in, out, or as another user later, use the **Sign-in** section of **Settings › Connection**. See "Creating a Signal K user" below to create a user.

You can manage your configurations using the **Configurations** page, accessible from the right menu. Depending on whether you are signed in, different management options are available.

## Signing In

KIP uses the Signal K server's own session, the same as the Signal K Admin UI:

- Each browser keeps its own session. Signing in or out on your phone does not change the session of another device, and two devices can be signed in as different users.
- In one browser, KIP and the Admin UI share the session: signing in as another user, or signing out, in one of them changes the other.
- You stay signed in until you sign out. KIP never stores your password.
- KIP shows your access level in the Sign-in section: **Admin**, **Read/Write** or **Read only**. A Read only user loads its configuration but cannot save changes.
- **Switch user** signs in with another Signal K account on this device: KIP then shows that user's dashboards and settings, on the same page.
- When the server uses single sign-on (SSO), the sign-in dialog shows **Sign in with** and the provider's name: it opens the provider's sign-in page, then brings you back to KIP, signed in. **Use a Signal K account** shows the user and password form instead, for an account made on the Signal K server. When the server signs in through SSO by itself, KIP goes to the provider's page at start without asking. Signing out of KIP does not sign you out of the provider: to sign in as someone else, use a Signal K account or sign out at the provider.
- When the server's security is off, there is nothing to sign in to: everyone has full access, and the configuration stays in the browser.

A display without a user, such as a kiosk, can instead use **device access**: it connects on its own, with the rights an administrator approves. See [Device Access](#/help/device-access.md).

## Creating a Signal K User

To log in to Signal K, you must first create a user. Follow these steps to create a Signal K user:

1. Navigate to the Signal K server's **Security > Users** menu.
2. Click **Add** to create a new user.
3. Provide a **User ID** and **Password** for the user.
4. Assign **Read/Write** permissions at a minimum. To allow access to the Global storage scope, assign **Admin** permissions as well.
5. Click **Apply** to save the new user.

## Signed In

>In this mode, your configuration is shared across all devices **as long as you authenticate to Signal K using the same User ID**. It's that simple!

On the **Configurations** page, you can perform the following actions:

- **Backup**: Save the currently active configuration. Backups can be created in different scopes (see below for details).
- **Delete**: Permanently delete a backup configuration. This action is irreversible.
- **Restore**: Replace the active configuration with a selected backup; KIP shows it at once, on its first dashboard. It is recommended to back up your active configuration before restoring, to avoid losing it.

### Storage Scopes

When signed in, you can save and retrieve configuration backups from different storage scopes. Think of storage scopes as separate folders:

- **User Scope**: Each user has their own private storage space. Users cannot access or view each other's storage.
- **Global Scope**: Shared by everyone on the server. Only users with Signal K "Admin" permissions can save to it; everyone can read it.

### Default Configuration Template

An admin can choose the configuration people start with. Arrange the dashboards, then save the active configuration to the **Global** scope with the name `defaultConfigTemplate`. KIP then uses it:

- when a user creates their first configuration on the server;
- for read-only users who have no configuration of their own (they can rearrange it, but changes are not saved);
- the first time someone opens KIP without signing in, when the server allows it.

Changing the template later does not change configurations already created. Without a template, KIP starts from a blank configuration.

## Planning Configurations

If you sign in with the same user, your configuration will be consistent across all devices and browsers. 

To manage configurations for different devices, stations, or roles, you can create separate Signal K users, each with their own configurations. This approach allows you to tailor configurations to specific use cases. Plan carefully to take full advantage of KIP's flexible configuration management.

## Local Storage

If you do not sign in to the server, KIP saves and retrieves configuration changes using your browser's local storage. In this mode:

- Each browser instance has its own independent configuration.
- Configurations **cannot be shared** between different devices or browsers.
- Configuration management is limited to downloading and uploading configuration files.

## Advanced Operations

Use advanced operations with caution. All changes affect your active configuration in real time and are irreversible.

KIP separates configuration into two parts:
1. **Server Connection**: This configuration is always stored locally in your browser and is never shared. It is used in the **Connection** tab of the **Settings** page.
2. **Application Settings**: This includes the configuration settings you can back up, delete, and restore with the **Configurations** page. It contains all dashboards, widgets and other configuration settings.
