# Devlog

## Current state
- Phase 0 is done: `docs/phase-0.md`. `spikes/phase-0/` is throwaway, except `client/filter.cjs` and its tests, which Phase 2's client should reuse.
- Phase 1 is built and tested. Next is Phase 2 (SPEC.md section 15). No GitHub issues are linked yet.

## Map
- `server/` runs as TypeScript directly in Node, no build. `app.ts` holds the gate that every request passes; `time.ts` screen time; `content.ts` scanning and who may see what; `live.ts` WebSockets.
- `shared/groups.ts` is the only place that knows what an age group means.
- `web/` has three pages: `portal` (kids), `admin`, `enroll`. Looks are tokens in `portal/looks.css`; layout per look is in `portal/Portal.svelte`; words per age in `portal/copy.ts`. The sky in `lib/Scene.svelte` is also the clock.
- `content/` has the built-in items. They are approved on arrival; anything in `/data/content` waits for a parent.
- Tests: `test/*.test.ts` drive the server with a fake clock. `test/e2e/` drives real Chrome through the Phase 1 "done when" list, a passkey and a test OIDC provider.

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
- Sections that have nothing in them, or that don't work yet, are not shown.

## Releases
- Actions tab, "Build image", Run workflow. Tick "Publish" to release: it tests, builds `latest` and the version, then creates the tag and release with the notes from `CHANGELOG.md`. Unticked builds the `edge` test image.
- Before a release, set the version in `package.json` (`0.2.0` means 0.2) and add its notes to `CHANGELOG.md`.
- Claude sessions can't create releases directly, so they start this workflow. The owner approved that, only when they ask for a release.
- After changing a dependency run `npm run licenses`.

## Open issues
- DirPlayer is not proven with a real game.
- English Wikipedia for Schools only exists as a 2018 archive copy.
- The browser version can't lock a device down. That is the Phase 2 client.
- Not tested on real phones, foldables or tablets, only at their sizes in Chrome.
