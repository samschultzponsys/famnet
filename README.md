# FamNet

A self-hosted, private internet for a family's kids, ages 3 to 16. One small server holds the sites, games and tools. Kids' devices see what you approved and nothing else on FamNet.

**Status:** 0.1. The server, the kids' portal and the parents' Admin work. The locked-down apps for laptops and Android come later, so for now a device uses a normal browser, which FamNet can't stop from opening other sites. Admin labels those devices.

## What it does

- **A look for each age.** Five age groups (3–5, 6–7, 8–10, 11–13, 14–16), each with its own design, words, sign-in and time limits. The birthday suggests the group. You can change every setting for each kid.
- **Screen time.** Minutes a day, open hours, and limits for a section. One clock follows the kid across devices. Add time, pause everyone or end the day from Admin.
- **Devices.** Nothing shows until you add the device with a one-time code or QR code. Removing one cuts it off immediately.
- **Content.** Drop in a folder or upload a zip. Kids see it after you approve it. Allow or block single items for each kid.
- **Address bar.** Names like `sand.fam`, plus search. Nothing leads outside.
- **Saves** are kept on the server and follow the kid to every device.
- **Parents** sign in with a password, a passkey or single sign-on (OIDC). Admin works from the home network only, unless you turn on remote access.
- **Backups** every day, with restore.

It comes with three small original items: Bubble Pop, Mirror Paint and Falling Sand.

## Install

Save this as `compose.yaml`, change the folder on the left of `/data`, and start it.

```yaml
services:
  famnet:
    image: ghcr.io/samschultzponsys/famnet:latest
    container_name: famnet
    restart: unless-stopped
    ports:
      - "8080:8080"
    environment:
      PUID: "1000"
      PGID: "1000"
      TZ: "America/Chicago"
    volumes:
      - /srv/famnet:/data
```

[compose.yaml](compose.yaml) is the version for a host with an external Docker network and a reverse proxy.

1. Open FamNet. It asks for the setup code, which is in the container's log.
2. Create your parent account. If a reverse proxy sits in front, leave the proxy box ticked, so FamNet can tell your home network from the outside.
3. In Admin, add your kids, then their devices.

Your reverse proxy needs to pass WebSockets, the `Host` header, `X-Forwarded-For` and `X-Forwarded-Proto`. Passkeys need https.

Set `TZ` to where you live. Open hours and the daily reset follow it.

## Settings

Everything is in Admin, under Settings. An environment variable wins over Admin, and Admin shows which one.

| Variable | What it does | Default |
|---|---|---|
| `PUID`, `PGID` | User and group that own the files | `1000` |
| `TZ` | Time zone for screen time | `UTC` |
| `PORT` | Port inside the container | `8080` |
| `PUBLIC_URL` | FamNet's address, such as `https://famnet.example.com` | set during setup |
| `TRUSTED_PROXIES` | Reverse proxy addresses or ranges, separated by commas | none |
| `HOME_NETWORKS` | Extra ranges that count as home. Private ranges already do | none |
| `ADMIN_REMOTE` | `true` opens Admin outside the home network | `false` |
| `OIDC_ISSUER`, `OIDC_CLIENT_ID`, `OIDC_CLIENT_SECRET` | Single sign-on for parents | none |
| `OIDC_NAME` | Text on the sign-on button | `Single sign-on` |
| `OIDC_AUTO_REDIRECT` | `true` goes straight to the provider. `/login` always shows the local form | `false` |
| `UPDATE_CHECK` | `true` asks GitHub for a new version once a day | `false` |
| `GITHUB_TOKEN` | Only needed for a private fork: fine-grained, read-only Contents access | none |
| `MAX_UPLOAD_MB` | Largest zip you can upload | `512` |
| `BACKUP_KEEP` | Daily backups to keep | `14` |
| `LOG_LEVEL` | `debug`, `info`, `warn` or `error` | `info` |

FamNet contacts nothing on the internet by itself. The update check is off until you turn it on.

## Add your own content

Put a folder in `/data/content`, or zip it and upload it in Admin. It needs a `manifest.json`:

```json
{
  "schema": 1,
  "id": "my-game",
  "title": "My Game",
  "type": "html5",
  "entry": "index.html",
  "section": "arcade",
  "ages": { "min": 6, "max": 12 },
  "license": "CC0-1.0"
}
```

`thumb`, `description`, `address` (a `.fam` name) and `tags` are optional. All fields are in [shared/manifest.schema.json](shared/manifest.schema.json). Each item runs in a sandbox: it can't reach the network, FamNet or other items. Normal `localStorage` works and is saved for each kid. Pages can also use `famnet.save(key, value)`, `famnet.load(key)`, `famnet.getTheme()` and `famnet.onPause(fn)`.

Only add games and art you have the right to use.

## Backups and updates

Backups are in `/data/backups`. They hold profiles, settings, devices, screen time and saves. Copy `/data/content` yourself.

To update, pull the new image and recreate the container. Admin shows a dot on the version number when an update is out, if you turned the check on.

## Development

Node 24. `npm ci`, `npm run build`, `npm start`. Checks: `npm run typecheck`, `npm test`, `npm run e2e` (needs Chrome).

[SPEC.md](SPEC.md) is the plan, [DEVLOG.md](DEVLOG.md) the working notes. **FamNet is not open source.** All rights reserved: no one may copy, use, change, share or sell it without written permission. See [LICENSE](LICENSE). Third-party parts are listed in [THIRD-PARTY.md](THIRD-PARTY.md).
