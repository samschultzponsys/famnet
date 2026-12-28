# FamNet: project spec

A self-hosted, private internet for a family's kids, ages 3 to 16. One server holds the sites, games, encyclopedia, art tools and pets. Locked-down client apps can reach that server and nothing else, at home or away.

**Status:** planning is done, nothing is built. Start at [Phase 0](#15-build-order).

---

## 0. Read this first (Claude Code)

### This repo already has templated rules
The repo was created from a personal template, so `CLAUDE.md` (and probably `.claude/commands/kickoff.md`) already exists. Read it before this file.

- `CLAUDE.md` controls **how to work**: git, Docker, versioning, updates, docs, licensing, Actions limits.
- This file controls **what to build**.
- Those rules are general defaults, and some need a slight adjustment for this project. The known ones are below. **Show the owner your proposed `CLAUDE.md` edits and get an OK before changing it.** Put them in its Project Notes section, which already overrides the defaults, and leave the general rules intact.
- If you find a conflict that isn't listed here, ask. Don't silently pick a side.

| Template rule (as last known; check the real file) | Adjustment for FamNet |
|---|---|
| Single container preferred | Keep it. Run `kiwix-serve` as a child process inside the same container, bound to localhost. |
| Local, OIDC and passkey login | Parents/admin only. Kids use an enrolled device plus a profile (section 5). |
| Apache-2.0 for personal projects | **Owner decision:** not for this one. All rights reserved from 0.2 on. DirPlayer and Kiwix tools are GPL-3.0, so see section 13 before bundling either. |
| Light and dark themes | Themes follow the kid's age group, with a per-kid override. Admin keeps normal light/dark. |
| Version number visible and linked to the changelog | In Admin and the client's parent screen, not on kid pages. |
| Auto-update where viable | Clients update through their own trusted code path, never through a kid-facing page. The updater is the only exception to the network filter. |
| Flatpak as a target | Fine for a windowed client. It can't provide the kiosk login session, so RPM and DEB are the main Linux packages. |
| Env vars override UI settings | Keep it, including showing when a setting is locked by an env var. |

### Suggested Project Notes entry
```markdown
- Project: FamNet. Full spec in SPEC.md. Work one phase at a time.
- This repo is PUBLIC. Never commit real names, kids' details, domains, IPs, tokens or third-party games.
- Host: Cheetah. Bind path: /mnt/nvme2tbadata/dockerstatic/famnet-1
- License: all rights reserved for our code. GPL components stay separate (SPEC.md section 13).
- Kid sign-in uses enrolled devices and profiles; local/OIDC/passkey applies to parents only.
```

### Ways of working here
- Build one phase, meet its "done when" list, then stop and report.
- Verify third-party facts (package names, flags, licenses, APIs) against current docs. Items marked **(verify)** were not confirmed while writing this.
- Choices marked "recommended" can change for a good reason. State the reason first.

---

## 1. Goals and non-goals

**Goals**
- Kids can explore, learn, play and make things with no ads, strangers, algorithms or open web.
- Works on the normal home network and over the internet, on one hostname. No separate Wi-Fi, no extra NAT, no special box.
- Useful for a 3-year-old and not embarrassing for a 16-year-old.
- Adding content means dropping in a folder, not rebuilding the app or updating clients.
- Any family can run their own instance.

**Non-goals**
- Hosting for other families, public sign-up, or linking separate instances.
- Filtering the real internet. FamNet is a closed set of content, not a web filter.
- Telemetry of any kind.

---

## 2. Terms and naming

| Thing | Name |
|---|---|
| Project | FamNet |
| Kid client | FamNet Browser |
| Parent area | FamNet Admin |
| Internal addresses | `something.fam` |
| Sections | Home, Library, Arcade, Studio, Museum, Aquarium, Pets, Messages, My Stuff |

Section names stay plain in code, URLs and by default on screen. Age groups may show friendlier labels ("Ask Owl" for Library, for example), but that is display text only. Nothing in the core project should sound babyish.

---

## 3. Architecture

```
FamNet Browser (Linux / Windows / Android)
   |  HTTPS, one hostname, device token
Reverse proxy (user-supplied, terminates TLS)
   |
famnet container
   |- API + web server
   |- portal (kid UI) and admin UI
   |- content server (signed URLs)
   |- kiwix-serve (child process, localhost only)
   `- /data: SQLite, content, ZIMs, media, backups
```

**Recommended stack:** TypeScript, current Node LTS, Fastify, SQLite, WebSockets for live features, Svelte + Vite for both UIs, Electron for Windows/Linux, Kotlin + WebView for Android.

**Principles**
1. **The server decides.** Identity, age rules, time limits and content access are enforced server-side. The client adds a second lock and never replaces the server check.
2. **The client stays small.** All UI is served by the server.
3. **Content is untrusted.** Old games and imported folders are isolated from the portal.
4. **No outbound calls by default.** The server only fetches something when a parent asks for it in Admin.

### Compose
```yaml
services:
  famnet:
    image: ghcr.io/OWNER/famnet:latest
    container_name: famnet-1
    restart: unless-stopped
    environment:
      PUID: "99"
      PGID: "100"
      TZ: "America/Chicago"
      PUBLIC_URL: "https://famnet.example.com"
    volumes:
      - /mnt/nvme2tbadata/dockerstatic/famnet-1:/data
    networks:
      - customnetex

networks:
  customnetex:
    external: true
```
Replace `OWNER` with the repo owner. Generate secrets on first run and store them in `/data`. The README also needs a generic version with a published port for people without this network setup.

### Data folder
```
/data
  famnet.db
  secrets/
  content/<id>/        # one folder per site or game
  zim/                 # Kiwix files
  media/               # family photos and videos
  creations/<profile>/ # saved kid artwork
  players/             # optional emulators (section 9)
  backups/             # scheduled SQLite backups
```

---

## 4. Age groups

A parent picks one per kid. It applies a preset, and **every value can then be changed for that kid**. Changing a kid's age group must show what will change and must not silently wipe manual overrides.

| | 3-5 | 6-7 | 8-10 | 11-13 | 14-16 |
|---|---|---|---|---|---|
| **Look** | Big pictures, almost no text, read aloud, playful motion | Playful, short words, read-aloud button | Colorful and adventurous, normal reading, not babyish | Clean and customizable, no cartoon styling | Like a grown-up app, dense, dark by default |
| **Sign-in** | Tap your picture | PIN | PIN | PIN | Password |
| **Library** | Picture books | Curated kids' encyclopedia | Same, plus science sims | Same | Adds full Wikipedia if a parent allows |
| **Create** | Coloring, stickers | Drawing, gear drawing | Animation, comics | Music, block coding | Coding, music, video |
| **Messages** | Off | Preset phrases | Siblings | Siblings | Siblings and parents |
| **Address bar** | Hidden | Optional, starts hidden | On | On | On |
| **Outside sites** | Off | Off | Off | Off | Off until a parent approves specific ones |

- Store presets as data, not `if age < 9` checks spread through the code.
- **Birthday (owner decision, replaces the earlier "store the age group, not a birth date"):** every kid profile requires a real birthday, entered by a parent. Age is calculated from it.
- The birthday and the age group are separate. Age suggests a group; the group carries the base settings, which can then be tweaked per kid. When a birthday moves a kid past their group, suggest the change to a parent. Never switch it silently.
- Only parents can see a birthday. Never show it to siblings, send it to content through the SDK, or log it.
- These five groups are agreed with the owner.
- Content is filtered by the kid's actual age, kept within their group's range. An 8-year-old placed in 6-7 sees content for a 7-year-old.
- Picture sign-in identifies a kid but isn't security. Only allow it on enrolled devices.

---

## 5. Identity, devices and access

**Device enrollment comes first. The portal, clients and outside access all depend on it.**

1. In Admin, a parent selects "Add device" and gets a one-time code and QR (10 minutes, single use).
2. The client submits the code and receives a long-lived random token. The server stores only its hash.
3. The client keeps the token in the OS secure store where one is available.
4. Admin lists devices with name, last seen, allowed profiles and a **Revoke** button that takes effect immediately.
5. An ordinary browser can also be enrolled, using an HttpOnly, Secure cookie. This covers devices with no client yet, and Admin labels them "not locked down".

**Without a valid device, the server shows only the enrollment and parent sign-in pages.** Content, library, media and API routes all return 401. Nothing is anonymously browsable.

**Kids:** device + profile + picture/PIN/password. Rate-limit and lock out guesses per device and profile.

**Parents:** separate accounts and sessions, using the login methods in `CLAUDE.md`. A kid's device token never grants Admin access. Include an "Admin from local network only" option, and trust forwarded IP headers only from configured proxies.

---

## 6. Screen time

- Limits belong to the **profile**, not the device, so switching laptops doesn't reset them.
- Settings: daily minutes, allowed hours by day of week, and optional per-section limits.
- The server counts active time from client heartbeats. Two devices at once must not double-count.
- Warn at 10 and 2 minutes, save the kid's work, then show a friendly "done for today" screen.
- Parents can add time, pause everything or end a session now. It takes effect within a few seconds.
- If the server is unreachable, the client shows an offline screen. It never opens anything else.
- Pets sleep outside allowed hours (section 10). Logging off is never punished.

---

## 7. Portal

**Page chrome lives in the portal, not the client:** back, forward, refresh, home, favorites, address bar.

**Polish (owner requirement):** the permanent UI (chrome, Home, sign-in, section pages, time-up and offline screens, Admin) must be finished and very polished, not placeholder. How childlike it looks follows the kid's age group: layout, type size, wording, motion and sound, not only colors. Each group should feel designed for that age.

- **Home:** sections, favorites, recently used, pets needing attention, today's discoveries.
- **Address bar:**
  - `aquarium.fam` opens the matching site. Aliases come from each manifest.
  - Any other text searches FamNet content and the Library, limited to what that profile may see.
  - A real address like `youtube.com` shows "That's not on FamNet", or opens it if approved for that profile.
  - `.fam` names are resolved by the portal and never reach DNS.
- **Daily discoveries:** three rotating items per kid, picked from allowed content they haven't opened lately.
- **My Stuff:** saved art, bookmarks, stories and collected items.
- **Family media:** photos and videos a parent adds.
- Back/forward needs real history handling across embedded content. Prove it in Phase 0.

---

## 8. Content system

Each site or game is a folder in `/data/content`:

```
/data/content/gear-drawing/
  manifest.json
  thumb.png
  index.html
```

```json
{
  "schema": 1,
  "id": "gear-drawing",
  "title": "Gear Drawing",
  "type": "html5",
  "entry": "index.html",
  "address": "gears.fam",
  "section": "studio",
  "ages": { "min": 4, "max": 16 },
  "tags": ["art", "math"],
  "size": { "width": 960, "height": 640 },
  "input": ["mouse", "touch"],
  "saves": true,
  "license": "All rights reserved",
  "source": "FamNet"
}
```

**Types:** `html5`, `swf`, `dcr`, `dos`, `scummvm`, `zim`.

- Validate manifests against a JSON Schema. A bad folder shows an error in Admin and never breaks the portal.
- Add content by dropping in a folder and rescanning, or by uploading a zip in Admin. Protect against path traversal, zip bombs, symlinks and oversized files.
- New imports are hidden until a parent previews and approves them.
- Parents can override title, ages, section and visibility without editing the folder.

### Isolation
Games must not be able to read the portal session or call the API as the kid.

- Recommended: an iframe with `sandbox="allow-scripts"` and no `allow-same-origin`, so each item gets an opaque origin.
- Cookies and normal same-origin loading won't work there. Serve files under a short-lived signed path such as `/c/<signature>/<id>/...`, so relative URLs keep working, and send suitable CORS headers on that path only.
- Set a strict CSP that blocks connections outside FamNet. WebAssembly players need `'wasm-unsafe-eval'`.
- Provide a small `famnet.js` SDK over `postMessage`: `save`, `load`, `saveImage`, `getTheme`, `onPause`. The portal checks and size-limits every message.
- `localStorage` throws in an opaque origin, so offer a shim for games that expect it.
- If this breaks too many old games, the fallback is a second content hostname. **Test it in Phase 0.**

---

## 9. Library and players

**Library:** `kiwix-serve` with external links blocked **(verify flag)**, proxied through FamNet so device and age checks apply. Map each ZIM file to age groups in Admin.
- Default kids' encyclopedia: a Wikipedia for Schools ZIM (about 10,000 articles, 1.3 GB).
- Simple English Wikipedia uses simpler wording but is **not** filtered for kids. Don't treat it as child-safe.
- Admin shows a ZIM's size before downloading. Nothing downloads automatically.

| Type | Player | Notes |
|---|---|---|
| `swf` | Ruffle, self-hosted | MIT/Apache. Strong on ActionScript 1/2; ActionScript 3 varies by game. |
| `dcr` | DirPlayer polyfill | GPL-3.0. Younger project, so test each game. |
| `dos` | js-dos | Check the license **(verify)**. |
| `scummvm` | ScummVM web build | The user supplies their own game files. |

Load a player only when needed. Give each imported game a "works / partly works / broken" status in Admin.

---

## 10. Aquarium and pets

**One engine runs all of it.** The aquarium, other animals and the virtual pet share the code for needs, mood, growth, items and saving. A new species should be a data file plus art, not new logic.

**Rules**
- **Nothing ever dies.** Neglected animals get hungry, messy, sulky or sleepy, and recover with care.
- **No guilt mechanics:** no streaks, no "your pet misses you" messages, no paid or random-chance items.
- State lives on the server and follows the kid across devices.
- Calculate state from elapsed time when it's opened. Don't run a constant ticker.
- The clock pauses outside allowed hours, and long absences are capped, so a kid away for two weeks returns to something fixable.

**Aquarium**
- Choose a tank, add fish, plants and decorations.
- Feed (overfeeding clouds the water), clean, and watch water quality and temperature.
- Fish have sizes, schooling behavior and tank-mate preferences based on real species.
- Each species links to its Library article.
- 3-5 version: tap to feed, tap to clean, fish always do fine. 9+ gets the real water-chemistry version.

**Other animals (later):** farm, terrarium, bird feeder. Each gets one or two activities of its own.

**Virtual pet**
- Hatch from an egg, grow through stages shaped by care, play mini-games, customize a room.
- Use original characters and never the word "Tamagotchi", which is a trademark.

**Siblings** can visit each other's tanks and pets and leave a gift. They can't damage or remove anything.

---

## 11. Client apps

The client is a locked browser shell. It does only this: enroll, hold the token, filter requests, send heartbeats, show offline/time-up screens, and offer a parent exit.

**Hiding the address bar isn't the lock. Refusing requests is.**

### Required on every platform
- Block **every** request not going to the configured FamNet server: pages, frames, scripts, images, WebSockets, redirects.
- Match on parsed scheme, host and port. Never use string prefixes (`famnet.example.com.evil.com` must fail).
- Deny new windows, downloads outside "save my art", external protocols (`mailto:`, `steam:`), file access, dev tools, context menu and unneeded permissions.
- Give pages no Node or native access: sandbox and context isolation on, and a minimal, validated IPC surface.
- Accept no invalid certificates.
- Require the parent PIN to exit, change server, or temporarily reach a hotel Wi-Fi sign-in page. Verify the PIN offline, with rate limiting.
- Set the server address on first run behind the parent PIN. Never hard-code a domain.

### Outside sites
The allowlist comes from the server per profile, so the client must support this from day one even though it ships off.
- Open approved sites in a separate view with separate storage. Never send the FamNet token there.
- Restrict top-level navigation to approved hosts. Most sites also need CDNs, so let parents approve suggested supporting hosts.
- Admin should say plainly that an approved site is the real internet, and FamNet can't vouch for its content.

### Platforms

| Platform | App | OS lock |
|---|---|---|
| **Linux (first)** | Electron; RPM and DEB | A "FamNet" login session running only the app under `cage`. The normal desktop is a separate, password-protected login. Must also install on Fedora Atomic/Bazzite. |
| **Windows** | Electron | Shell Launcher on Enterprise, Education or IoT Enterprise. Document assigned access or a restricted account for other editions **(verify)**. |
| **Android** | Kotlin + WebView | Device owner with lock task mode. Document the setup, since it may need a factory reset. |

**Owner decision:** the kids' laptops keep their normal desktops, so a regular desktop app is the main client. The kiosk login session proven in Phase 0 is an optional extra, not required.

Per-device options, set in Admin:
- **Open at startup:** the app starts when the kid's desktop does.
- **Fullscreen.**
- **Locked:** stays on top and needs the parent PIN to leave. Meant for the youngest kids.

Locked mode on a normal desktop is a strong nudge, not a full lock: the desktop can still offer its own shortcuts. Admin must say so and point to the kiosk session for a real lock.

---

## 12. Messages and privacy

- Only between profiles on the same instance. No links, no file uploads, no outside contact.
- 6-7 uses preset phrases and stickers. Free text starts at 8-10.
- Parents can see messages, **and kids are told so on the Messages page**.
- Use nicknames and drawn avatars. Don't ask kids for real names, photos, birth dates or location. The birthday on a profile is entered by a parent in Admin (section 4).
- Admin can export or delete everything for a profile.
- Keep activity history short and adjustable. It exists for screen time and discoveries, not surveillance.
- Logs must not contain tokens, PINs or message text.

---

## 13. Licensing and content rules

- **Never commit or ship third-party games, ROMs, Flash files, books or art without a license that allows it.** Most old Flash and Shockwave games are still copyrighted. The repo ships the engine, players and our own content. Each family adds the rest to its own server.
- Keep GPL components separate from our own code, which is all rights reserved. **Owner decision:** dependencies are baked into the image. `kiwix-serve`, DirPlayer and js-dos ship as unmodified, separate programs, each pinned to a version, with its license and source link. Their code never goes in this repo or into our bundles.
- Record all third-party components in `NOTICE`.
- Similar products inspired some features. Don't copy their names, text, artwork or site designs.

---

## 14. Content backlog

Original content is the priority. Kids come back for things they make, grow and share. Old games are a bonus.

| Section | Ideas | Ages |
|---|---|---|
| **Studio** | Gear drawing, color by number, free drawing, stickers, pixel art | 3+ |
| | Flipbook animation, comic maker, story maker, music maker | 6+ |
| | Block coding, simple game maker, video editor | 9+ |
| **Museum** | Solar system, night sky, ocean depths, dinosaurs and fossils, storms and tornadoes, underground, globe, food around the world, history of video games | 5+ |
| **Science** | Human body, microscope, pendulums, particles, falling sand, PhET simulations (check terms) | 6+ |
| **Arcade** | One-button games, puzzles, word and typing games, platformers | 4+ |
| | Sibling games: checkers, drawing guess, co-op puzzles | 6+ |
| **Library** | Encyclopedia, public-domain picture and chapter books | 3+ |
| **Together** | Shared magnet-letter board, family newspaper made from the week's creations, shared checkbox wall | 4+ |

**Every item must:** work with touch and mouse, make no outside requests, load quickly on a low-end laptop, support keyboard use where sensible, respect reduced-motion, include age range and license, and never dead-end a kid with an error.

Two drafts already exist outside the repo: gear drawing and color by number. The owner can supply them for Phase 2, and they'll need the `famnet.js` SDK added.

**Read aloud:** don't assume browser speech works in every client. Test it, and use pre-recorded or locally generated audio if it doesn't.

---

## 15. Build order

### Phase 0: prove the risky parts (throwaway code is fine)
Test, then write findings in `docs/phase-0.md`:
- [ ] Ruffle, DirPlayer and a plain HTML5 game running in the sandboxed iframe through signed URLs
- [ ] Save and load through `postMessage`
- [ ] Back, forward and refresh working across embedded content
- [ ] Electron blocking all outside requests, tested with a deliberately hostile page
- [ ] `cage` login session on Fedora
- [ ] Read-aloud audio in Electron on Linux

**Done when:** each item has a clear yes, no or workaround. Report before Phase 1.

### Phase 1: core
Container and CI, database, first-run setup, parent login, device enrollment, profiles, age presets, screen time, content scanning, basic portal with address bar.

**Done when:** a parent can set up two kids of different ages, each sees different content, limits work across two devices, a revoked device loses access immediately, and an unenrolled browser sees nothing.

### Phase 2: first real version
Library, five Studio tools, two Museum sites, a few Arcade games, daily discoveries, My Stuff, and the Linux desktop client with the startup, fullscreen and locked options.

**Done when:** a kid can use it on a locked laptop at home and away, and can't get out without the parent PIN.

**Then pause for real use.** Let the kids have it for two weeks and use what they open to reorder everything below.

### Phase 3: living things
Pet engine, Aquarium, virtual pet, sibling visits.

### Phase 4: more ways in
Windows client, Flash/Shockwave/DOS/ScummVM importers, Messages, Android client.

### Phase 5: older kids and extras
Outside sites, coding tools, multiplayer, more animals, family media, shareable content packs.

---

## 16. Tests that must always pass

- Unenrolled and revoked devices get nothing from content, library, media, API or WebSocket routes.
- A kid can't reach another profile's data, or content above their age rules, by editing a URL or ID.
- A kid session can't call any Admin route.
- Imported content can't read the portal session, call the API or contact an outside host.
- The client filter rejects lookalike hosts, redirects, `file:`, custom protocols and outside WebSockets.
- Time limits can't be reset by restarting, changing the device clock, switching devices or going offline.
- Malicious zips and invalid manifests are rejected safely.
- Backup and restore works on a fresh container.

---

## 17. Owner answers

1. GPL components are baked into the image as separate programs. Our code is all rights reserved.
2. The laptops have normal desktops. FamNet is an app on them, with startup, fullscreen and locked options.
3. Admin from outside the home is optional and off by default.
