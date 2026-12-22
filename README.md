# YouTube Studio Autofill (Chrome extension)

Pick a video from a dropdown and it fills in YouTube Studio's Details form:
title, description, tags, category and "made for kids".

## Install
1. Unzip this folder somewhere it can stay (Chrome loads it from there).
2. Open chrome://extensions and turn on **Developer mode** (top right).
3. Click **Load unpacked** and choose this folder.
4. Pin "YouTube Studio Autofill" from the puzzle-piece menu.

## Use
1. Click the extension icon → **Video data** → **Choose Files**, and pick one or more JSON files
   (e.g. mango_videos.json, santa_videos.json). They stay saved in the extension.
2. In YouTube Studio, upload a video and stay on the **Details** step
   (or open an existing video's Details page).
3. Pick the title in the dropdown and click **Fill details**.
4. Check the form, then click Next/Save in Studio as usual. The video gets a ✓
   in the dropdown and the next unfilled one is selected.

## JSON format
An array of:
  { "title": "...", "description": "...", "tags": ["..."], "category": "Pets & Animals", "madeForKids": false }
The full YouTube metadata format ({ "videos": [ { "snippet": {...}, "status": {...} } ] }) also works.
Loading a file with a title that's already there updates that video.

## If something stops filling
YouTube changes Studio's page code now and then. The status line under the button
says which field it couldn't find; that field just needs filling by hand until the
selectors in popup.js (fillStudio) are updated.
