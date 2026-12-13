# Motion, deadlines and places Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Quests show how long they stay open and how many places are left, the most urgent come first, and the app moves in a calm, purposeful way.

**Architecture:** Two optional fields on a quest (`closesAt`, `spots`), enforced by the API and read by the phone. Motion uses `react-native-reanimated` (already compiled into the APK as a dependency of expo-router) and follows one set of timings.

**Tech Stack:** Supabase migration, Hono, Zod, Expo / React Native, Reanimated 4.

**Spec:** this document (request of 2026-12-13).

## State today

Neither deadlines nor places exist in contracts, API or database. Campaigns
unfold on tap with no animation, in the order the API returns them.

## Decisions (defaults used unless the team says otherwise)

| # | Question | Default |
|---|---|---|
| 1 | Deadline and places per quest or per campaign? | per quest; the campaign card shows the soonest open one |
| 2 | What takes a place? | decided: signing up to the quest; a rejected clip frees it while there is time (see decisions.md) |
| 3 | Who sets them? | the API now (`PUT /quests/:id/availability`, also for published quests); web inputs are the colleague's |
| 4 | A closed or full quest | stays visible, dimmed, at the bottom, with the reason; no filming |

## Motion rules

- 150-300 ms, ease out when entering, faster when leaving.
- Only position, size and opacity; never blocks a tap.
- One thing moves at a time; nothing loops except the last-hour pulse.
- "Remove animations" on the phone turns all of it off (`useReducedMotion`).
- Monochrome and navy as now: urgency is shown by words and shape, not red.

## Screen by screen

| Where | Motion |
|---|---|
| Campaign card | the body unfolds with its height, the chevron turns 180 degrees, tickets rise in 40 ms apart |
| Campaign order | cards slide to their new place when the order changes |
| Time left | a thin bar on the card shrinks to its value on first show; in the last hour the clock ticks and a dot pulses softly |
| Places | a row of small segments fills from the left; "3 places left" gets heavier type |
| Ticket | press scale (exists), then the sheet (exists) |
| Sending | progress bar glides instead of jumping; the check mark pops in once |
| Loading | grey ticket shapes instead of a spinner, so nothing jumps when data arrives |

## Time left, in words

| Remaining | Text |
|---|---|
| more than 48 h | `până marți, 18:00` |
| 1 to 48 h | `mai sunt 5 h 12 min` |
| under 1 h | `mai sunt 24:31` (live) |
| passed | `Închisă` |

One shared timer (30 s, 1 s in the last hour). The phone corrects its clock
with the server's `Date` header, so a wrong phone clock does not open or close
a quest.

## Global Constraints

- Contracts and database: additive only; tell Dev B before pushing; a new migration, never an edited one.
- All phone text in Romanian through `i18n.ts`.
- The API decides whether a clip is accepted; the phone only shows it.

## Review Focus

- Two people take the last place at the same instant: one is refused (Task 2).
- The quest closes while someone is filming: the send is refused with a clear message, the clip is not lost silently (Tasks 2 and 3).
- A quest with no deadline and no limit looks as it does today (Task 3).
- Phone clock set wrong (Task 3).
- "Remove animations" on: every card still opens and shows the same content (Task 4).

---

### Task 1: Fields

**Files:** Create `apps/api/supabase/migrations/20261213000000_availability.sql`; Modify `packages/contracts/src/index.ts`, `apps/api/src/store/{memory,supabase}.ts`, `ports.ts`.

**Interfaces:** Produces `Quest.closesAt?: string | null`, `Quest.spots?: number | null`, `Quest.taken?: number`.

- [ ] **Step 1:** Test: a quest keeps `closesAt` and `spots` in the memory store and returns `taken`. Fail.
- [ ] **Step 2:** `alter table public.quests add column if not exists closes_at timestamptz, add column if not exists spots int check (spots > 0)`; implement; `pnpm --filter @truegc/api db:test`. Pass, commit.

### Task 2: Rules in the API

**Files:** Modify `apps/api/src/app.ts`, `campaign-routes.ts`, tests.

**Interfaces:** Produces `PUT /quests/:id/availability { closesAt, spots }`; `POST /submissions` answers 409 `{ error: "closed" }` or `{ error: "full" }`.

- [ ] **Step 1:** Tests: after `closesAt` a new submission is refused; the third person on a 2-place quest is refused; the same person can send again; 5 simultaneous takers of 1 place give one success. Fail.
- [ ] **Step 2:** Implement with a per-quest lock around count and create (one API instance). Pass, commit.

### Task 3: Phone shows it and sorts

**Files:** Create `apps/mobile/src/availability.ts`, `test/availability.test.ts`; Modify `quests.tsx`, `Ticket.tsx`, `QuestSheet.tsx`, `send.tsx`, `api.ts`, `i18n.ts`.

**Interfaces:** Produces `timeLeft(closesAt: string | null, now: number): { kind: "open" | "soon" | "closed" | "none"; text: string }`; `byUrgency(campaigns: Campaign[], now: number): Campaign[]` (soonest open deadline first, then no deadline, then closed or full).

- [ ] **Step 1:** Tests for every row of the words table and for the order. Fail.
- [ ] **Step 2:** Implement; show on campaign card, ticket and sheet; refused send shows "Provocarea s-a închis" or "Nu mai sunt locuri". Pass, commit.

### Task 4: Motion

**Files:** Modify `quests.tsx`, `Ticket.tsx`, `ui.tsx`, `send.tsx`, `package.json` (add `react-native-reanimated` at the version in the lockfile).

**Interfaces:** Produces `TIMING = { enter: 260, exit: 180, stagger: 40 }` in `motion.ts`; `<Unfold open>`; `<TicketSkeleton />`.

- [ ] **Step 1:** `Unfold` and the turning chevron; staggered tickets; reorder transition.
- [ ] **Step 2:** Time bar, places segments, last-hour pulse.
- [ ] **Step 3:** Skeletons, send progress and check.
- [ ] **Step 4:** Check on the phone with animations on and off; typecheck, bundle, commit, build APK.

### Task 5: Demo data

- [ ] **Step 1:** With the team's agreement, give the three Hackstage quests a deadline and places through the new endpoint (changes live data).
- [ ] **Step 2:** Note for Dev B: web inputs for `closesAt` and `spots`.

## Not included

Push notifications before a deadline, waiting list for a full quest, haptics (needs another package).
