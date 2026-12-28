# Devlog

## Current state
- Phases 0 and 1 are done. 0.1 is released. `spikes/phase-0/` is throwaway.
- Phase 2 is built and tested here, and is version 0.2 in `package.json`. It is not released yet. After it, SPEC.md asks for a two-week pause so the kids' real use can reorder the rest. No GitHub issues are linked yet.

## Map
- `server/` runs as TypeScript directly in Node, no build. `app.ts` holds the gate that every request passes; `time.ts` screen time; `content.ts` scanning and who may see what; `live.ts` WebSockets.
- `shared/groups.ts` is the only place that knows what an age group means.
- `web/` has three pages: `portal` (kids), `admin`, `enroll`. Looks are tokens in `portal/looks.css`; layout per look is in `portal/Portal.svelte`; words per age in `portal/copy.ts`. The sky in `lib/Scene.svelte` is also the clock.
- `server/library.ts` runs `kiwix-serve` on 127.0.0.1 and turns each `.zim` into a normal content item (`book-...`), so approval, ages, rules and limits all apply. `creations.ts` is My Stuff, `discover.ts` the three daily picks, `laptop.ts` the app's options and packages.
- `client/` is the laptop app. `main.cjs` holds the window, the rules and the actions; `shell/` the local screens; `store.cjs` the PIN check; `system.cjs` Wi-Fi, startup and updates. `build/session/` is the locked login session.
- `content/.kit/studio.js` is shared by the Studio tools and copied into each one. A test checks the copies match.
- `content/` has the built-in items. They are approved on arrival; anything in `/data/content` waits for a parent.
- Tests: `test/*.test.ts` drive the server with a fake clock. `test/e2e/` drives real Chrome through the Phase 1 "done when" list, a passkey, a test OIDC provider and My Stuff. `client.test.ts` drives the real laptop app; it needs a display, Electron and a normal user (Chromium's sandbox won't run as root).

## Decisions
- Real birthday per profile, parents only. Age suggests a group and never moves a kid by itself. Changed settings survive a move.
- Deny by default. Kid pages need an enrolled device, a signed-in profile and time left. Content links are signed, tied to the session and checked on every request, so revoking works mid-game.
- Content runs in a sandboxed frame with an opaque origin and no network. No second hostname. The portal drives navigation, because frame history doesn't survive a refresh.
- A request that comes through a proxy FamNet doesn't trust counts as outside the home.
- Minutes are charged once per kid, however many devices are open. The server's clock and `TZ` decide.
- Remote Admin is a switch, off by default (owner).
- GPL players may ship in the image as separate, unmodified programs, each in the phase that needs it (owner).
- Laptops keep their normal desktop. The client gets startup, fullscreen and locked options, off by default (owner).
- Read aloud will use audio files made on the server.
- All rights reserved (owner). 0.1 went out under Apache-2.0, and copies of it keep that license.
- Kiwix is pinned to 3.8.2. 4.0 dropped the library file FamNet writes for it.
- The app gets package checksums from the server's image (`app-files.json`, made by the release workflow) and downloads through the server, so it works with a private repo and never asks GitHub itself.
- One parent PIN for all laptops, stored as a hash. The app checks it offline and slows guessing down.
- The laptop's token goes only with requests from FamNet's own pages, never from a game or site inside it.
- Locked on a normal desktop can't stop the desktop's own shortcuts. The locked login session can. Admin says so.
- The app goes through X11 when locked on Wayland, because Wayland won't let a window keep itself in front.
- Chromium replaces signal handlers while starting, so the app sets its own after `ready`. Without that a locked laptop stalls at shutdown.
- Sections that have nothing in them, or that don't work yet, are not shown.

## Releases
- Actions tab, "Build image", Run workflow. Tick "Publish" to release: it tests, builds `latest` and the version, then creates the tag and release with the notes from `CHANGELOG.md`. Unticked builds the `edge` test image.
- Before a release, set the version in `package.json` (`0.2.0` means 0.2) and add its notes to `CHANGELOG.md`.
- Claude sessions can't create releases directly, so they start this workflow. The owner approved that, and new versions don't need asking first (December 2026).
- After changing a dependency run `npm run licenses`.

## Open issues
- DirPlayer is not proven with a real game.
- English Wikipedia for Schools only exists as a 2018 archive copy.
- Never run on a real laptop: joining Wi-Fi with a real `nmcli`, a real hotel page, the pkexec update on Fedora, Debian and Bazzite, GNOME and KDE behavior while locked.
- A game with a file button could show the system's file picker. Imported content needs approval, so check for that.
- Gear drawing and color by number (owner's drafts) are not in yet.
- Not tested on real phones, foldables or tablets, only at their sizes in Chrome.
