# Fixtures

Short test clips (5-20s, vertical, phone camera) in `clips/`, plus
`expected.json` (owned by Dev B): for each clip, the right answer
(rejected? brandSafe? which criteria pass?).

Clips we have:

| File | What |
|---|---|
| IMG_8043.mp4 | People at laptops talking, with sound |
| 13138648_1080_1920_50fps.mp4 | Window and curtains, no audio (off topic) |

Still useful to add: a clip saying the quest phrase (`phrase-1.mp4`), an
almost black one (`dark-1.mp4`), a very blurry one (`blurry-1.mp4`) and one
under 2 seconds (`short-1.mp4`). Add each to `expected.json` with the same name.

Keep each file small (under 10 MB) so the repo stays light.
