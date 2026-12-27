## Device Access

Device access is made for a dedicated device that stays on board, such as a display at the helm or under the mast. It connects to Signal K on its own, for everyone who uses it, without anyone signing in, and always shows its own dashboards and settings. On your phone, tablet or computer, sign in with your own Signal K account instead: your dashboards follow you to any device you sign in on, and someone else can sign in on yours to get theirs.

### How it works

<ul class="help-items">
<li><span class="material-symbols-outlined">send</span><div><strong>Send request</strong><span>In <strong>Options › Connection</strong>, in the Sign-in section, choose <strong>Request device access</strong>, give this device a name, then <strong>Send request</strong>: this device asks your Signal K server for access, as <em>KIP Device - &lt;name&gt;</em>. On a server that does not let anyone read without an account, KIP offers <strong>Request device access</strong> on the sign-in screen at start, next to <strong>Sign in</strong>.</span></div></li>
<li><span class="material-symbols-outlined">verified_user</span><div><strong>Approval</strong><span>Someone with administrator rights approves it in the Signal K Admin UI, under <strong>Security › Access Requests</strong>.</span></div></li>
<li><span class="material-symbols-outlined">check_circle</span><div><strong>Connected</strong><span>As soon as it is approved, KIP picks it up and starts using it. There is nothing else to do on this device.</span></div></li>
</ul>

### Access levels

When approving the request, the administrator also chooses what this device is allowed to do. Here is what each level means, to help choose the right one.

<ul class="help-items help-panel">
<li><span class="material-symbols-outlined">visibility</span><div><strong>Read only</strong><span>The device shows the boat data. Dashboard changes are not saved: it always starts from the boat's default configuration.</span></div></li>
<li><span class="material-symbols-outlined">edit</span><div><strong>Read/Write</strong><span>The device shows the data, can send commands (autopilot, switches) and keeps its own dashboards.</span></div></li>
<li><span class="material-symbols-outlined">admin_panel_settings</span><div><strong>Admin</strong><span>Everything Read/Write does, plus the operations only an administrator can do in KIP, such as saving configurations shared with everyone or enabling a plugin. This does not sign the Signal K Admin UI in: it uses its own sign-in.</span></div></li>
</ul>

The level can be changed later under **Security › Devices**, without a new request. The list shows the device by its name and its ID; the Sign-in section shows the ID under the device's name. The device uses the new level the next time KIP starts.

### Afterwards

- A device with device access always connects as that device, even when someone signs in to the Signal K Admin UI in the same browser.
- To rename the device, change **Name of this device** in Options › Connection › This device. Signal K knows the device by the name of its request, so KIP asks, then sends a new request under the new name, to approve again under **Security › Access Requests**, where the administrator chooses the level again. Until then the device keeps its access and its name, and the Sign-in section shows the new name waiting. To stop it, the administrator denies it.
- To use it otherwise, choose **Remove device access** in the Sign-in section of Options › Connection. KIP then asks how to connect: sign in with a Signal K account, continue without signing in, or request device access again.
- When the server revokes the access, or it expires, KIP deletes it, says so, and you can request it again.
