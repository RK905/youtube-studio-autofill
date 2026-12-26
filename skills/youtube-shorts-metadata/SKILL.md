---
name: youtube-shorts-metadata
description: Write the upload metadata (title, description, tags, category, made-for-kids) for a YouTube Shorts series as a JSON file that the YouTube Studio Autofill Chrome extension can load. Use when asked for video titles/descriptions/tags for Shorts, or a "videos.json" for the autofill extension.
---

# YouTube Shorts metadata for YouTube Studio Autofill

Produce one JSON file per series that the YouTube Studio Autofill extension
(https://github.com/RK905/youtube-studio-autofill) loads into its dropdown.

## Output format

A JSON array, one object per video, keys in this order:

```json
[
  {
    "category": "Pets & Animals",
    "description": "Hook line. 🧡\nSeries name, part 1/5. Part 2 drops tomorrow.\n\nQuestion for the comments? 👇\n\n#Shorts #tag1 #tag2 #tag3",
    "madeForKids": false,
    "tags": ["tag one", "tag two"],
    "title": "Punchy title with an emoji or two #Shorts"
  }
]
```

Write it with `json.dump(data, f, indent=2, ensure_ascii=False, sort_keys=True)` so emoji stay readable.

## Rules (YouTube's limits)

- **title**: at most 100 characters, ends with `#Shorts`. Lead with the hook the video opens on.
- **description**: at most 5000 characters. Structure: punchline or summary line → series line with "part N/M" and a teaser for the next part → one question that invites comments → a blank line → 4 to 8 hashtags starting with `#Shorts`. Use `\n` for line breaks.
- **tags**: about 10 per video, broad to specific, no `#`. All tags together must stay under 500 characters. Keep a series tag (the series name) on every video.
- **category**: exactly one of the names YouTube Studio shows: `Autos & Vehicles`, `Comedy`, `Education`, `Entertainment`, `Film & Animation`, `Gaming`, `Howto & Style`, `Music`, `News & Politics`, `Nonprofits & Activism`, `People & Blogs`, `Pets & Animals`, `Science & Technology`, `Sports`, `Travel & Events`.
- **madeForKids**: `true` only when the video is made for children (COPPA). Ask the user if unsure; don't guess `true`.
- **publishAt** (optional): release time as `YYYY-MM-DDTHH:MM` in the user's local time. Add it only when the user gives a posting schedule; it goes after `madeForKids`. Otherwise leave it out: the extension can plan dates itself.
- Titles must be unique within the file: the extension uses the title as the key.
- The last video's description says the series is finished (no "drops tomorrow").

## Steps

1. Get the facts for each video: what happens, the hook, the punchline, the series name and episode count. Read scripts, captions or a posting doc if the user has them.
2. Write the entries following the rules above, in episode order.
3. Validate before handing over:

```python
import json
from datetime import datetime
CATS = {"Autos & Vehicles","Comedy","Education","Entertainment","Film & Animation","Gaming","Howto & Style",
        "Music","News & Politics","Nonprofits & Activism","People & Blogs","Pets & Animals",
        "Science & Technology","Sports","Travel & Events"}
d = json.load(open("videos.json"))
assert isinstance(d, list) and d
assert len({v["title"] for v in d}) == len(d), "duplicate titles"
for v in d:
    assert set(v) - {"publishAt"} == {"category","description","madeForKids","tags","title"}, v["title"]
    assert len(v["title"]) <= 100, v["title"]
    assert len(v["description"]) <= 5000, v["title"]
    assert len(",".join(v["tags"])) < 500, v["title"]
    assert v["category"] in CATS, v["category"]
    assert isinstance(v["madeForKids"], bool)
    if "publishAt" in v: datetime.strptime(v["publishAt"], "%Y-%m-%dT%H:%M")
print("ok", len(d), "videos")
```

4. Deliver the file and remind the user: click the extension icon → **Video data** → **Choose Files**, then pick each title on the YouTube Studio Details step and click **Fill details** (then **Set schedule** if it has a release time).

## Converting other formats

If the user has the full YouTube API style metadata (`{"videos": [{"snippet": {...}, "status": {...}}]}`),
the extension already loads it directly. To convert anyway: `title`, `description` and `tags` come from
`snippet`, `madeForKids` from `status.selfDeclaredMadeForKids`, and `category` from the series'
`categoryName` (or map `categoryId`: 27 Education, 15 Pets & Animals, 24 Entertainment, 23 Comedy,
22 People & Blogs, 28 Science & Technology, 20 Gaming, 10 Music, 1 Film & Animation, 26 Howto & Style).
