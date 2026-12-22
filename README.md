# YouTube Studio Autofill

A Chrome extension that fills YouTube Studio's **Details** form from a JSON file.
Pick a video's title from a dropdown and click **Fill details**. It fills in the:

- title
- description
- tags (it opens "Show more" for you)
- category
- "made for kids" setting

It's built for posting a series of Shorts: load the whole series once, and after each fill
the extension ticks that video off and selects the next one.

![popup](docs/popup.png)

## Install

1. Download this repo: **Code → Download ZIP**, then unzip it somewhere it can stay
   (or `git clone https://github.com/RK905/youtube-studio-autofill.git`).
2. Open `chrome://extensions` and turn on **Developer mode** (top right).
3. Click **Load unpacked** and choose the `extension` folder.
4. Pin **YouTube Studio Autofill** from the puzzle-piece menu.

Works in Chrome, Edge, Brave and other Chromium browsers.

## Use

1. Click the extension icon, open **Video data** and click **Choose Files**.
   Pick one or more JSON files (try [`examples/example_videos.json`](examples/example_videos.json)).
   They stay saved in the extension until you click **Clear all**.
2. In YouTube Studio, upload a video and stay on the **Details** step,
   or open an existing video's **Details** page.
3. Choose the video in the dropdown and click **Fill details**.
4. Look the form over, then click **Next** / **Save** in Studio as usual.

The tick-boxes under **Video data** let you skip tags, category or made-for-kids.
Loading a file with a title that's already in the list updates that video.

## JSON format

An array with one object per video:

```json
[
  {
    "category": "Pets & Animals",
    "description": "First line.\n\nSecond paragraph.\n\n#Shorts #example",
    "madeForKids": false,
    "tags": ["tag one", "tag two"],
    "title": "My video title #Shorts"
  }
]
```

| Key | Type | Notes |
|---|---|---|
| `title` | string | Required, unique. Max 100 characters (YouTube's limit). |
| `description` | string | Use `\n` for new lines. Max 5000 characters. |
| `tags` | array of strings | Under 500 characters in total. A comma-separated string also works. |
| `category` | string | The name as YouTube Studio shows it, e.g. `Education`, `Pets & Animals`, `Entertainment`. |
| `madeForKids` | boolean | `true` / `false`. Leave it out to keep Studio's current choice. |

The full YouTube API style (`{"videos": [{"snippet": {...}, "status": {...}}]}`) also loads:
it reads `snippet.title`, `snippet.description`, `snippet.tags`, `snippet.categoryId`
and `status.selfDeclaredMadeForKids`.

## Claude skill

[`skills/youtube-shorts-metadata`](skills/youtube-shorts-metadata/SKILL.md) is a skill that teaches Claude
to write this JSON for a Shorts series: titles, descriptions with a part N/M teaser,
about 10 tags, a valid category and YouTube's length limits, checked with a small validator.

- **Claude apps:** zip the `youtube-shorts-metadata` folder and upload it under Settings → Capabilities → Skills.
- **Claude Code:** copy the folder to `~/.claude/skills/`.

Then ask something like: *"Write the YouTube metadata JSON for my 5-part Shorts series"*.

## When a field doesn't fill

YouTube changes Studio's page code from time to time. After each fill, the status line says which
fields worked, e.g. `title ✓ · description ✓ · tags ✗ (field not found)`. Fill any missed field by hand,
and open an issue. The selectors are all in `fillStudio()` in [`extension/popup.js`](extension/popup.js).

## Privacy

Everything stays in your browser (`chrome.storage.local`). The extension only runs on
`studio.youtube.com` when you click **Fill details**, and it sends nothing anywhere.

## License

MIT
