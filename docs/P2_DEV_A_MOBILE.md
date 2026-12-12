# Phase 2 - Dev A - Mobile app

Owns: apps/mobile (+ bugfixes in apps/api, apps/renderer, apps/mcp).
Partner: Dev B builds apps/web.
Use the frozen API from phase 1. Need a new endpoint? Add it yourself
(you own the API), additive only, tell Dev B.

Stack: Expo + expo-router + expo-camera. Test in Expo Go on a real phone,
no native build.

Start every Claude Code session with:
"Read CLAUDE.md and docs/P2_DEV_A_MOBILE.md. I am on task N."

---

## Tasks

1. **Scaffold + quest list**
   - [ ] Expo app, API base URL from env, simple brand-neutral styling
   - [ ] Pick a demo attendee on first launch (no real auth)
   - [ ] Quest list -> quest detail (title, description, what to show/say)

2. **Record + upload**
   - [ ] expo-camera video recording, vertical, max 30s, 1080p 30 fps,
         bitrate capped at ~8 Mbps (30 s = ~30 MB, under the 50 MB cap)
   - [ ] Preview with retake / submit
   - [ ] Upload to the signed URL with progress bar, then `POST .../done`
   - [ ] Plain retry button on failure
   - [ ] Fallback: pick from gallery (expo-image-picker) if camera is buggy

3. **Checkpoint 3 with Dev B** - phone upload appears scored in web app

4. **My submissions**
   - [ ] List with status: processing / scored (score + short summary) /
         rejected (reason)
   - [ ] Pull to refresh (polling every 5s while something is processing)

5. **Polish**
   - [ ] Loading and error states, app icon + name
   - [ ] Test on one Android and one iPhone

---

## Feature freeze (checkpoint 4)

Then together: e2e rehearsal on real phones, backup demo video, pitch.

---

## Later (full scope)

- [ ] Custom native camera APIs for Samsung and iPhone, to use their advanced
      on-device processing (needs a dev build, not Expo Go)
- [ ] VisionCamera frame processors (needs a dev build, not Expo Go)
- [ ] On-device checks using docs/metrics.md: exposure, sharpness, black
      frames, gyro shake, audio clipping, person present (MediaPipe)
- [ ] Live coaching overlay ("hold steady", "too dark, move closer"), soft
      scores with per-quest thresholds, never hard-block
- [ ] Re-encode before upload, tus resumable upload with background
      continuation, offline queue for bad festival networks
- [ ] Capture metadata (GPS, time, device) for geofence/timetable checks;
      gallery upload disabled for authenticity
- [ ] Rewards / leaderboard, push notifications (new quest nearby, clip
      featured)
- [ ] Real auth: sign-up requires accepting the image-use terms; consent
      stored server-side and checked on upload (see docs/decisions.md)
- [ ] Battery test on low-end Android, throttled-network testing, TestFlight
      and internal Android track builds
