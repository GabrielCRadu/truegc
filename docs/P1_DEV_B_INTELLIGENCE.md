# Phase 1 - Dev B - Intelligence

Owns: packages/ai.
Partner: Dev A builds API, job runner, renderer, MCP and calls your functions.
You export from packages/ai (types from packages/contracts):

```
questToCriteria(text): Promise<Criterion[]>
analyzeClip(filePath, quest, submissionId, { signal }?): Promise<Analysis>
rankClips(analyses, quest): Promise<string[]>      // submission ids, best first
buildTimeline(quest, analyses, brand, clipUrls): Promise<Timeline>
```

Start every Claude Code session with:
"Read CLAUDE.md and docs/P1_DEV_B_INTELLIGENCE.md. I am on task N."

---

## Step 0 - together

Same as Dev A's step 0 (monorepo, contracts, Supabase, keys, fixtures).
You own fixtures/expected.json: for each fixture clip, what the right answer
is (rejected? which criteria pass?). This is your test set.

---

## Tasks

1. **Quality gate with ffmpeg**
   - [ ] ffprobe: duration, resolution, rotation, fps
   - [ ] blackdetect -> blackRatio; blurdetect -> blurScore;
         ebur128 -> loudnessLufs; also detect silent audio
   - [ ] Reject only obvious garbage (mostly black, extremely blurry, under
         2s). Festival night shots are dark on purpose: be lenient
   - [ ] Rejected clips never reach Gemini (saves cost)
   - [ ] Fallback: if blurdetect is missing in the ffmpeg build, sample 5
         frames and compute Laplacian variance with sharp/opencv-wasm

2. **Gemini analysis**
   - [ ] Upload clip via Gemini Files API, one call with structured JSON output
         matching Analysis (safety, criteria, roles, bestSegment, summary)
   - [ ] Prompt: festival-aware safety policy (crowds, swimwear, moshpits,
         pyro, alcohol are normal; nudity, real violence, drugs are not).
         `rejected` only for clear violations; `brandSafe=false` when unsure
   - [ ] Every passed criterion must give evidenceSec + reason
   - [ ] score = weighted: criteria passed 60, quality 20, hook strength 20
   - [ ] Validate output with Zod, retry once on invalid JSON

3. **Checkpoint 1 with Dev A** (fixture clip -> SCORED via API)

4. **Quest -> criteria**
   - [ ] Claude turns organiser free text into Criterion[] (type: phrase,
         visual, action, brand; plain-language description)

5. **Ranking + timeline**
   - [ ] rankClips: drop rejected and not brandSafe, sort by score, then one
         Claude call over the top 10 summaries to pick and order the best
   - [ ] buildTimeline: one Claude call picks a hook clip, 1-3 content clips
         and a CTA clip from bestSegment ranges, writes short captions;
         validate with Zod; total length 15-30s
   - [ ] Fallback: deterministic version (top score = hook, next 2 = content)

6. **Eval and tuning**
   - [ ] `pnpm eval`: run analyzeClip on all fixtures, compare with
         fixtures/expected.json, print pass/fail per clip
   - [ ] Tune prompt and thresholds until the demo clips behave correctly
   - [ ] Cache Gemini results per file hash so reruns are instant

---

## Checkpoint 2 (end of phase 1)

- [ ] `pnpm e2e` passes with real AI (Dev A runs it)
- [ ] Eval result noted in docs/decisions.md
- [ ] packages/ai frozen: from now on only prompt fixes and bugfixes

---

## Later (full scope)

- [ ] Separate normalize stage: CFR conversion, HDR -> SDR tone map,
      rotation fix, 1080p mezzanine (possibly a Python worker on Modal or
      Cloud Run when GPU models are added)
- [ ] Dedicated moderation vendor (Hive or Sightengine) on scene-change +
      motion frames, transcript/audio moderation; cascade: vendor -> vision
      model with festival policy for the uncertain band -> human queue
- [ ] Specialist requirement checks:
      - phrase: faster-whisper word timestamps + fuzzy phonetic match
      - pose: MediaPipe/RTMPose keypoints vs reference pose
      - brand stand: geofence/beacon + logo check vs brand reference images
      - stage/artist: stage geofence + capture time + festival timetable
        (no face recognition)
- [ ] Subject tracks (face, person, logo) for the renderer's smart crop
- [ ] SigLIP embeddings: topic relevance, dedupe, diversity in cuts
- [ ] Ranking via Claude pairwise comparisons on keyframes + transcript
- [ ] Timeline cuts on word boundaries, beats and scene changes
- [ ] FCPXML / OTIO export for DaVinci / Premiere
- [ ] Bigger labelled eval set, precision/recall per check, threshold tuning
- [ ] docs/metrics.md with exact quality metric definitions for the mobile
      on-device checks
- [ ] Cost per clip logging, budget alarm, timeouts and fallbacks per
      external API (vendor down -> queue, never auto-approve)
