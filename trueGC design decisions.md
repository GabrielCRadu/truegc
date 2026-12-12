# trueGC design decisions

Dec 12, 2026 · @Someone

trueGC has a web app where festivals, artists and sponsors run campaigns, and a phone app where the crowd films them. This document records what was decided for the design, and where it differs from the [GitHub repository](https://github.com/GabrielCRadu/trueGC) (commit 88af31a).

The screens are in the [design mockup](https://claude.ai/artifact/EDC6mZwQqAK1f7PMGgxRVJ). Versions A (blue and orange) and C (monochrome) are both current choices; B is kept for reference.

## Campaign structure

\[embedded content: campaign structure · two types\]

The manager comes with one idea and, for multi-cut, splits it into separate challenges. The crowd sees each as its own quest under the campaign.

- **Each quest** has a title, video description, must be visible, must be said, vibe, avoid and a reference video.
- **Final video settings** belong to the campaign: song, logo overlay, music, captions, end card, brand colours.
- **Campaign stages** on the dashboard: Draft, Filming, Ready.

## Menus and navigation

Both apps use a bottom bar with an icon and a name, with no border or box around the items.

| App | Menu item | Opens |
| --- | --- | --- |
| Web | Dashboard | Campaigns in Draft, Filming and Ready columns |
| Web | Campaigns | All campaigns; create a campaign and its quests |
| Web | Brand Assets | Logo, colours, font, transition and sound packs |
| Web | Gear icon, far right | Account popup |
| Phone | Feed | Winning videos, view only |
| Phone | Quests | Quests grouped by campaign |
| Phone | Profile | Name, quest count, own videos |

The phone camera has no menu item; it opens only from a quest's Join button.

| Popup | App | Purpose |
| --- | --- | --- |
| New campaign | Web | Name, Single video or Multi-cut, cover |
| Publish | Web | Confirm the quests going live |
| Clip details | Web | Score, summary, pass or fail per requirement, use this clip |
| Export | Web | AI edit (MP4), raw clips (ZIP), DaVinci Resolve (FCPXML + clips) |
| Account | Web | Organisation, signed-in person, Log out |
| Quest details | Phone | What to show, say and do, then Join |
| Uploading | Phone | Progress and Cancel |
| Rejected | Phone | Reason and Film again |

## Screens and flow

The web flow runs from creating a campaign to exporting the video. The phone flow runs from picking a quest to seeing its result.

### Web

1. **Dashboard:** campaigns by stage.
2. **Campaigns:** every campaign with its quests. The **New campaign** popup creates one and sets its type.
3. **Campaign page:** its quests with clip counts, plus final video settings. A new multi-cut campaign shows empty Hook, Content and CTA slots to fill, and more Content quests can be added.
4. **Quest editor:** one challenge at a time.
5. **Publish** popup.
6. **Review, multi-cut:** an editor layout with a clip bin ranked by score, a viewer, and a timeline (Captions, Video, Clip audio, Music). Click Hook, Content or CTA on the timeline, then pick another clip.
7. **Review, single video:** ranked clips and one preview, no timeline.
8. **Clip details** and **Export** popups.
9. **Brand Assets:** a brand sheet with logo, colours, font, transitions and sound effects.

### Phone

1. **Who's filming:** pick a demo person on first launch.
2. **Feed:** winning videos with the creator's handle. No likes, comments or follow.
3. **Quests**, then the **quest details** popup.
4. **Camera:** 30-second limit, flash, flip, short reminders of what to do. No gallery, no photo.
5. **Retake or Send**, then **Uploading**, then **Sent**.
6. **Profile:** own videos marked Checking, In feed or Rejected, with the **rejected** popup.

## Look and interface rules

The style is flat, print-like posters with simple geometric shapes on a near-black app. Web and phone share the same colours.

| Version | Poster colours | Status and timeline accents |
| --- | --- | --- |
| A, blue and orange | #1F3AFF, #FF7A1A, cream #F4EFE6 | Amber #E3AF35, red #FF6467 |
| B, green and pink | #0E6B4E, #FF90B3, cream #F4EFE6 | Pink #FF90B3, red #FF6467 |
| C, monochrome | #303034, #A3A3A8, #F2F2F2 | Greys and white only |

The base is the same in all three: background #09090B, cards #101013, text #FAFAFA, main buttons white with black text. Sponsor brand colours are a separate thing from the app's own colours.

Fonts are **Bricolage Grotesque** for headings and **Instrument Sans** for everything else.

- No points or rewards.
- No helper or explanation text under fields and boxes, only names.
- Web pages are centred both ways.
- No analytics or AI moderation screens.
- No phone preview inside the web app.
- Avoid generic AI-design habits: purple gradients, glow, decorative status dots, side-stripe cards, default Inter.

## Differences from the GitHub repo

The biggest gap is that the repo has quests but no campaigns, and it builds a Hook, Content and CTA video from the clips of a single quest.

| Topic | Design | Repo today |
| --- | --- | --- |
| Campaigns | Group quests; Single video or Multi-cut | No campaign object |
| Multi-cut | One quest per part | AI assigns hook, content and CTA roles to clips of one quest |
| Quest fields | Visible, said, vibe, avoid, reference video | Title and free text; AI writes the criteria |
| Final video | Song, on/off switches, colour pack, transitions, sounds | Logo URL, two colours, font, CTA text |
| Timeline | Manual clip swap per part | Built automatically |
| Export | AI edit, raw ZIP, DaVinci Resolve | MP4 download of an approved cut |
| Stages | Draft, Filming, Ready, Publish step | No draft or publish; cuts are Rendering, Ready, Approved or Failed |
| Web app | Bottom menu, campaign screens, three colour versions | One page with a sidebar and a rose to indigo header |
| Phone app | 10 screens, including a feed | Not started; the repo's plan has no feed |

Already matching: the upload flow, 30-second 1080p vertical clips, rejection reasons, and pass or fail per requirement. The clip score and summary shown in Clip details also exist in the API.

## Decisions

| Question | Decision |
| --- | --- |
| Colour version | A (blue and orange), with C (monochrome) also kept as a choice |
| Web app | Follows the mockup, replacing the repo's current page |
| Campaigns | Added in full to the data and API, each quest with a Hook, Content or CTA role |
| First version also includes | Clip swap, raw clips download, DaVinci Resolve export |
| Web menu | Campaigns replaces Quests: all campaigns, and creating campaigns and their quests |
| Settings gear | Account popup only |
