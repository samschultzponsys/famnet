# FamNet on a Linux laptop

The FamNet app shows one address, your server, and refuses every other one. It works at home and away.

## Set up

1. In Admin, open **Devices**, then **Laptop app**, and set a **parent PIN** (6 to 12 numbers). It works on every laptop, even offline.
2. On the laptop, install the package from the [latest release](https://github.com/samschultzponsys/famnet/releases/latest), or download it from the same window in Admin.
   - Fedora: open the `.rpm`.
   - Debian and Ubuntu: open the `.deb`.
   - Bazzite and other Atomic Fedora: run `rpm-ostree install` with the file, then restart.
3. In Admin, press **Add a device**. Type the address and the code into the app.
4. In Admin, **Edit** the laptop and choose its options.

| Option | What it does |
|---|---|
| Open at startup | FamNet opens with the desktop |
| Fullscreen | No window frame |
| Locked | Fullscreen, stays in front, and leaving takes the parent PIN |

## How strong is "locked"?

On a normal desktop it is a strong nudge. The app ignores the keys that close and switch windows, but the desktop's own shortcuts, such as the Super key, belong to the desktop and can still work.

For a real lock, use the **FamNet (locked)** session:

1. Install `cage` if the package didn't bring it.
2. Give your own account a password the kids don't know. Make a separate, ordinary account for the kids.
3. On the login screen, pick the kids' account, then choose **FamNet (locked)** where you normally choose the desktop.

In that session nothing else runs: no desktop, no menus, no shortcuts. If the app crashes, it comes back. The parent PIN ends the session and returns to the login screen. To start it by itself, turn on automatic login for the kids' account in your login screen's settings, after signing in to the locked session once.

Two doors stay open unless you close them: Ctrl+Alt+F3 shows a text login, which still needs a password, and someone with a USB stick can start another system. A firmware (BIOS) password closes the second one.

## Away from home

- **Join a Wi-Fi:** Parents, PIN, Join a Wi-Fi. Also on the offline screen.
- **Hotel sign-in pages:** Parents, PIN, Hotel Wi-Fi sign-in. A plain browser opens without FamNet's sign-in in it. It closes once FamNet answers, or after 10 minutes. Stay with it, because it can open other sites.
- Your server has to be reachable from outside, over https.

## Updates

After you update the server, the parents' screen in the app shows a dot on the version number. Press **Update**. The laptop gets the package through your server, checks it, and Linux asks for the laptop's admin password. Updates can't be silent for that reason. In the locked session, sign in to the normal desktop to update.
