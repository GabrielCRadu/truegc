# DaVinci Resolve export: how to make it seamless (research, 2026-12-13)

Nothing here was tested inside Resolve: it is not installed on Dev A's laptop.
"Verified" means checked in our code or clips; the rest comes from the sources
at the end, most of them community pages.

## Status

The FCPXML export imports into Resolve Studio on Mac (tested by Dev A,
2026-12-13) after two changes: clips converted to 1080x1920 at 30 fps, and
media beside the XML with real durations. The editor uses Studio on Mac.
Still missing from the timeline: logo, end card, markers, captions.

## Recommendation

1. **Everyone, no install:** export one self-contained file, with clips already
   converted for editing and with music, logo, end card and markers inside.
2. **Resolve Studio only:** add a "Send to Resolve" script that fetches the cut
   from the API and builds the timeline itself.

First question to answer: does the editor use **Studio or the free edition**,
on Windows or Mac?

## What the export does today (verified in `apps/api/src/export.ts`)

FCPXML 1.10 zip: original clips, trimmed on the spine, music, `captions.srt`.
The user unzips, imports the XML, maybe relinks, then imports the SRT.

| Gap | Why it hurts |
|---|---|
| Clips are copied as filmed. One stored clip is 1920x1080 with a -90 rotation flag at 30.01 fps, while the XML declares 1080x1920 at 30 | wrong frames, sideways picture or offline media |
| Media sits in `clips/`, referenced by relative path | one source says Resolve wants it beside the XML: untested |
| No logo, end card, transitions, camera moves or text layers | the Resolve timeline does not look like our video |
| Captions are a second manual import | SRT starts at 0, Resolve timelines at 01:00:00:00 |
| No markers | the editor cannot see creator, quest or score |

## Formats

| Format | One file with media | Notes |
|---|---|---|
| **OTIOZ** (OpenTimelineIO bundle) | yes | Resolve 18.5+: File > Import > Timeline unpacks beside the file and links by itself (Blackmagic guide). Does not carry titles; resolution probably comes from the project, so vertical must be tested |
| **FCPXML** (today) | no | carries the 1080x1920 format; titles possible; media may need relinking |
| DRT | no | Resolve-to-Resolve only, only Resolve can write it |
| EDL / AAF | no | loses too much |

Choose between OTIOZ and FCPXML with one test on the editor's machine. Both
are cheap to generate.

## Free or Studio

| Capability | Free 21.1 | Studio |
|---|---|---|
| Import FCPXML / OTIOZ by hand | yes | yes |
| Python scripts | no (removed in 21.1) | yes |
| Lua script from Workspace > Scripts | runs, but sandboxed: no network, files or shell, no windows (measured by others on macOS only) | yes |
| External program driving Resolve | no | yes |

So a one-click download is **not possible in the free edition**.

## Step 1: the better file (both editions)

Convert each source clip, full length so the editor keeps handles (verified on
the odd clip: 13 s took 9 s, result 1080x1920, 30/1, no rotation, 26 MB):

```
ffmpeg -i in.mp4 -vf "scale=1080:1920:force_original_aspect_ratio=decrease,
  pad=1080:1920:-1:-1,fps=30" -c:v libx264 -preset fast -crf 18
  -pix_fmt yuv420p -c:a aac -b:a 192k -ar 48000 -ac 2 out.mp4
```

Timeline layout: V1 clips, V2 logo (PNG), A1 clip audio, A2 music; end card as
a rendered 2 s clip at the end of V1; one marker per clip (creator, quest,
score, reason).

OTIOZ is a zip of `content.otio` (compressed), `version.txt` containing `1.0.0`,
and a flat `media/` folder stored uncompressed, referenced as `media/<file>`
with forward slashes. `fflate`, already used, can write it.

Keeping the "Edit with AI" look (text, graphics, camera moves): no interchange
format carries it. Render the graphics layers alone with Remotion as ProRes
4444 with alpha and place them on V3; keep camera moves as markers. This needs
the rendering machine.

## Step 2: "Send to Resolve" (Studio)

A Python script in `%APPDATA%\Blackmagic Design\DaVinci Resolve\Support\Fusion\Scripts\Utility`
(macOS: `/Library/Application Support/Blackmagic Design/DaVinci Resolve/Fusion/Scripts/Utility`):

1. `GET /cuts/:id`, download converted clips and assets.
2. `CreateProject`, set `timelineResolutionWidth=1080`,
   `timelineResolutionHeight=1920`, `timelineFrameRate=30` (key names to check
   in the local scripting README).
3. `MediaPool.ImportMedia`, `CreateEmptyTimeline`.
4. `MediaPool.AppendToTimeline([{mediaPoolItem, startFrame, endFrame,
   recordFrame, trackIndex, mediaType}])` for every track.
5. `Timeline.AddMarker(frameId, color, name, note, duration)`.
6. Optional: `LoadRenderPreset`, `AddRenderJob`, `StartRendering`.

The API has no calls for transitions or clip volume.

## To check on a real Resolve (30 minutes)

1. Import the current FCPXML zip: offline media? vertical timeline?
2. Same cut as OTIOZ: links by itself? resolution?
3. Do FCPXML `<title>` elements arrive as text?
4. Studio: the resolution keys and `AppendToTimeline` with `recordFrame`.

The authoritative API reference ships with Resolve:
`%PROGRAMDATA%\Blackmagic Design\DaVinci Resolve\Support\Developer\Scripting\README.txt`.

## Sources

- [Scripting README, community copy (v21.0.4)](https://gist.github.com/X-Raym/2f2bf453fc481b9cca624d7ca0e19de8)
- [Resolve 18.5 new features guide (OTIOZ)](https://documents.blackmagicdesign.com/SupportNotes/DaVinci_Resolve_18.5_New_Features_Guide.pdf)
- [OTIO file bundles](https://opentimelineio.readthedocs.io/en/latest/tutorials/otio-filebundles.html)
- [Free 21.1 scripting limits, measured on macOS](https://xere.my/journal/davinci-resolve-21-1-free-python-scripting-removed-lua-benchmark/)
- [Lua bridge for the free edition](https://github.com/saadk408/davinci-resolve-lua-mcp)
- [FCPXML titles issue](https://github.com/storytold/filmcraft/issues/2194)
- [FCPXML for Resolve guide](https://vod.ing/blog/fcpxml-for-davinci-resolve)
