# Phase 2 - Dev B - Organiser web app

Owns: apps/web (+ prompt fixes in packages/ai).
Partner: Dev A builds apps/mobile and owns the API.
Use the frozen API from phase 1. Need a new endpoint? Ask Dev A.

Stack: React + Vite + Tailwind. Runs in the browser (desktop packaging is
roadmap).

Start every Claude Code session with:
"Read CLAUDE.md and docs/P2_DEV_B_WEB.md. I am on task N."

---

## Tasks

1. **Scaffold + quests**
   - [ ] App shell, API client with types from packages/contracts
   - [ ] Quest list; create quest: free text -> shows generated criteria ->
         save
   - [ ] Brand form per quest: logo upload, two colors, font (pick from 3),
         CTA text

2. **Submissions + evidence**
   - [ ] Grid of submissions for a quest, sorted by score, status badges,
         auto-refresh every 5s
   - [ ] Clip detail: video player, score, summary, criteria list with
         pass/fail; clicking a criterion seeks to evidenceSec
   - [ ] Rejected tab with reasons; "not brand-safe" badge

3. **Checkpoint 3 with Dev A** - phone upload appears scored here

4. **Cut builder**
   - [ ] "Build cut" button -> shows progress -> plays the rendered mp4
   - [ ] Shows which clips were used and why (role + caption)
   - [ ] Approve + download buttons
   - [ ] Fallback: if render is slow, show the timeline JSON as a storyboard
         while it renders

5. **Polish**
   - [ ] Empty and error states, festival-looking landing header

---

## Feature freeze (checkpoint 4)

Then together: e2e rehearsal on real phones, backup demo video, pitch.

---

## Later (full scope)

- [ ] Desktop packaging with Tauri (same React code)
- [ ] Quest editor: reference images (logos, reference pose), per-quest
      thresholds, geofences for stands and stages, festival timetable import
- [ ] Human review queue UI: approve, reject, mark not brand-safe
- [ ] Ranking view with overrides (pin / exclude a clip)
- [ ] Full brand kit manager: overlays, transitions, SFX, with validation
      messages from the API
- [ ] Cut builder: multiple templates, swap a clip, re-render, per-platform
      export (TikTok / Reels / Shorts), FCPXML / OTIO for editors
- [ ] Shared design tokens with the mobile app (packages/ui-tokens)
- [ ] Real auth, multiple organisers and brand partners per festival
