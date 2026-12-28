# Phase 0 findings

Tested December 2026 with Electron 45.8.2, Ruffle 0.8.0, DirPlayer 0.8.1 (built from commit `68376fb`), cage 0.3.1, greetd 0.10.3, Fedora 45.
Test code is in `spikes/phase-0/`. It is throwaway and must not be deployed.

| Item | Answer | Short version |
|---|---|---|
| HTML5 game in sandboxed iframe, signed URLs | **Yes** | Modules, `fetch` and saves work |
| Ruffle (Flash) in the same setup | **Yes** | Draws, and Flash saves persist, using a storage shim |
| DirPlayer (Shockwave) in the same setup | **Partly proven** | Starts and loads a movie. No real game tested |
| Save and load through `postMessage` | **Yes** | Oversized saves are rejected |
| Back, forward, refresh | **Yes, with a workaround** | The portal must do the navigating |
| Electron blocks outside requests | **Yes** | 21 leaks without the lock, 0 with it. Needs two layers |
| `cage` login session on Fedora | **Yes, with a workaround** | Must be a user session, not a greeter |
| Read aloud in Electron on Linux | **Workaround** | Pre-made audio is reliable. Browser speech is fragile |

**No second content hostname is needed.** The sandboxed iframe worked for everything tested.

## Content isolation
- `sandbox="allow-scripts"` on the iframe, plus `sandbox allow-scripts` in the content's own CSP header. The header matters: without it, opening a content URL directly would run it with the portal's origin.
- The signature covers profile, item and expiry. Changing the item or the profile returns 403.
- CSP sources include the signed path, so content can load its own folder and the players, but not `/api`.
- The portal cookie is `SameSite=Strict`. It is sent for the frame document only, never for requests that content makes. Content routes must ignore it.
- **CSP does not stop everything.** In plain Chromium, WebRTC and DNS prefetch got past it. The SDK removes the WebRTC constructors, but only the client truly blocks both. Browsers enrolled without the client keep this gap.
- `localStorage` shim: the saved state is written into the SDK script so reads can stay synchronous. It must support property access (`localStorage[key]`), because Ruffle reads that way.
- **Ruffle names its saves after the movie URL.** Our URLs change every launch, so saves would silently vanish. The shim swaps the signed part for a fixed name.

## Players
- **Ruffle:** tested with our own ActionScript 1/2 file (`make-swf.js`). ActionScript 3 was not tested. Its WebAssembly file is about 14 MB.
- **DirPlayer:** license confirmed as GPL-3.0. No ready-made polyfill was found on npm, so it was built from source (18 MB, 7.5 MB compressed). The one freely licensed movie found has no pictures, text or scripts, so a blank stage is the right result. The output was pixel-identical inside and outside the sandbox. **Still to do:** try real Shockwave games the owner has.
- **js-dos** is GPL-2.0 on npm. Treat it like DirPlayer: an optional add-on, not bundled.

## History
Chromium applies a portal `replaceState` to every history entry that shares the portal page, so pages opened inside a frame cannot each have their own address. After a refresh, Back stopped working.

Workaround: the SDK catches link clicks and asks the portal to navigate. The portal pushes the address and rebuilds the frame. Pages that navigate by script instead still get normal Back, but a refresh returns to the last page the portal knew about.

## Client filter
The hostile page tries fetch, WebSocket, EventSource, worker, beacon, form, popup, redirect, lookalike host, wrong port, frames, media, prefetch, DNS prefetch, WebRTC, downloads, `mailto:`, `steam:` and leaving the page. It ran with server protection off, on a closed network where every name led to a trap.

- One `webRequest` filter compares parsed scheme, host and port (`client/filter.cjs`, with unit tests).
- **A second layer is required.** `webRequest` never sees DNS lookups or WebRTC. `host-resolver-rules` limits lookups to the FamNet host, and the WebRTC policy blocks direct UDP.
- Electron contacts a Google host (`redirector.gvt1.com`) by itself. The resolver rule stops it, and the spellchecker is turned off.
- A self-signed certificate was refused, and the device token was never sent to the trap.
- The resolver rule must be extended when "outside sites" ships in Phase 5. It is set at launch, so approving a site will need a client restart or a different second layer.

## Kiosk session
Run on a Fedora 45 virtual machine with SELinux enforcing: boot, automatic login, FamNet full screen.

- **Use greetd's `initial_session`, not `default_session`.** The default session runs in SELinux's login-screen context. There Electron crashed and could not write to its home folder.
- With `initial_session`, a login prompt sits behind it for the parent.
- The session script restarts the app if it dies. Confirmed by killing `cage`.
- **Turn off extra text consoles** (`NAutoVTs=0`, `ReserveVT=0` in logind). While `cage` runs it blocks Ctrl+Alt+F2, but during boot or a restart that key reached a text login. It still needed a password. With the setting, no login appeared when the key was pressed during boot.
- With the page up, none of these got out: Ctrl+Alt+F2/F3, Alt+Esc, Alt+F4, Ctrl+Q, Ctrl+W, Ctrl+N, Ctrl+Shift+I, F11, F12.
- The boot menu, USB boot and firmware settings are outside FamNet's control. The setup guide should cover them.
- Config used: `spikes/phase-0/kiosk/`.
- Not tested: real hardware, GPU drawing, sound in the session, Bazzite/Atomic, or a GDM/SDDM desktop next to it.

## Read aloud
| Method | Result |
|---|---|
| Browser speech, default settings | Fails (`synthesis-failed`) |
| Browser speech with `--enable-speech-dispatcher` | Audible, but reports 0 voices, so voice choice is not possible |
| Pre-made audio file in sandboxed content | Works |

Recommendation: generate audio on the server and play files. It sounds the same on every client. Choosing a pleasant voice is a Phase 2 task; `espeak-ng` was used here only to prove the path.

## Facts that differ from the spec
- **Wikipedia for Schools (English) is no longer in the current Kiwix catalog.** The newest copy found is September 2018, in Kiwix's archive, and is 2.5 GB (the spec says 1.3 GB). It still works as a default, but it is old and will not be updated.
- `kiwix-serve --blockexternal` exists (3.8.2). So do `--address` (needed for localhost only; the default is all interfaces) and `--urlRootLocation`. License: GPL-3.0-or-later.

## Running the tests
`node make-swf.js`, then `node test-browser.mjs [html5|history|flash|director|hostile]` with Playwright installed. `PLAYERS_DIR` must hold `ruffle/` and `dirplayer/`, `SAMPLES_DIR` a `sample.dcr`, and `SHOTS_DIR` is for screenshots. Client: `node --test client/filter.test.cjs`. The network-trap and virtual machine setups were scratch work and are not in the repo.
