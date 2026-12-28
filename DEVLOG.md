# Devlog

## Current state
- Phase 0 is done: see `docs/phase-0.md`. Phase 1 has not started and waits for the answers below.
- `spikes/phase-0/` is throwaway. The parts worth carrying over are `client/filter.cjs` (and its tests), the storage shim in `famnet.js`, and the content CSP in `server.js`.

## Decisions
- Kid profiles require a real birthday, entered by a parent (owner). This replaced "store the age group, not a birth date" in the spec. Age suggests a group; groups hold base settings that can be tweaked per kid.
- Permanent UI must be very polished, and its childishness follows the age group (owner).
- No second content hostname: the sandboxed iframe is enough.
- Read aloud will use server-made audio files, not browser speech.

## Waiting on the owner
- Final age groups.
- `CLAUDE.md` Project Notes edit.
- License question (SPEC.md section 17). `LICENSE` and `NOTICE` are held back until it is answered.
- Kids' laptops: FamNet only, or next to a normal desktop?
- Admin from outside the home by default?

## Open issues
- DirPlayer is not proven with a real game.
- Kiosk session not tested on real hardware or Bazzite/Atomic.
- English Wikipedia for Schools only exists as a 2018 archive copy.
