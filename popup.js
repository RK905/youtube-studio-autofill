// YouTube Studio Autofill — popup
const $ = (id) => document.getElementById(id);
let videos = [];   // [{title, description, tags, category, madeForKids}]
let done = {};     // title -> true once filled

// ---------------------------------------------------------------- data
function normalise(raw) {
  // Accepts: an array of simple entries, {videos:[...]} with or without .snippet/.status.
  const list = Array.isArray(raw) ? raw : Array.isArray(raw && raw.videos) ? raw.videos : null;
  if (!list) throw new Error("JSON must be an array of videos (or an object with a \"videos\" array).");
  const catNames = { "1": "Film & Animation", "2": "Autos & Vehicles", "10": "Music", "15": "Pets & Animals", "17": "Sports",
    "19": "Travel & Events", "20": "Gaming", "22": "People & Blogs", "23": "Comedy", "24": "Entertainment",
    "25": "News & Politics", "26": "Howto & Style", "27": "Education", "28": "Science & Technology", "29": "Nonprofits & Activism" };
  const seriesCat = raw && raw.series && (raw.series.categoryName || catNames[raw.series.categoryId]);
  return list.map((v) => {
    const s = v.snippet || v;
    const st = v.status || v;
    const title = (s.title || "").trim();
    if (!title) throw new Error("Every video needs a title.");
    let tags = s.tags || [];
    if (typeof tags === "string") tags = tags.split(",");
    const mfk = st.madeForKids ?? st.selfDeclaredMadeForKids;
    return {
      title,
      description: s.description || "",
      tags: tags.map((t) => String(t).trim()).filter(Boolean),
      category: v.category || s.categoryName || catNames[s.categoryId] || seriesCat || "",
      madeForKids: mfk === undefined ? null : !!mfk,
    };
  });
}

function addVideos(raw) {
  const incoming = normalise(raw);
  const byTitle = new Map(videos.map((v) => [v.title, v]));
  incoming.forEach((v) => byTitle.set(v.title, v));   // same title = update it
  videos = [...byTitle.values()];
  save();
  render();
  return incoming.length;
}

function save() {
  chrome.storage.local.set({ videos, done, opts: readOpts(), selected: $("video").value });
}

function readOpts() {
  return { tags: $("optTags").checked, cat: $("optCat").checked, kids: $("optKids").checked };
}

// ---------------------------------------------------------------- UI
function render(selectTitle) {
  const sel = $("video");
  const keep = selectTitle ?? sel.value;
  sel.innerHTML = "";
  if (!videos.length) {
    sel.innerHTML = "<option value=''>No videos yet: load a JSON file below</option>";
    $("data").open = true;
  }
  videos.forEach((v, i) => {
    const o = document.createElement("option");
    o.value = v.title;
    o.textContent = `${done[v.title] ? "✓ " : ""}${i + 1}. ${v.title}`;
    sel.appendChild(o);
  });
  if (keep && videos.some((v) => v.title === keep)) sel.value = keep;
  $("count").textContent = videos.length ? `${Object.keys(done).filter((t) => videos.some((v) => v.title === t)).length}/${videos.length} filled` : "";
  $("fill").disabled = !videos.length;
  preview();
}

function preview() {
  const v = videos.find((x) => x.title === $("video").value);
  const p = $("preview");
  p.textContent = "";
  if (!v) return;
  p.textContent = v.description.slice(0, 400) + (v.description.length > 400 ? "…" : "");
  const m = document.createElement("div");
  m.className = "meta";
  m.textContent = `${v.tags.length} tags · ${v.category || "no category"} · made for kids: ${v.madeForKids === null ? "unset" : v.madeForKids ? "yes" : "no"}`;
  p.appendChild(m);
}

function status(msg, cls = "") {
  const s = $("status");
  s.textContent = msg;
  s.className = cls;
}

// ---------------------------------------------------------------- the filler (runs inside the YouTube Studio tab)
async function fillStudio(v, opts) {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const visible = (el) => el && el.getClientRects().length > 0;
  const log = [];

  // Prefer the open upload dialog; fall back to the video's Details page.
  const root = [...document.querySelectorAll("ytcp-uploads-dialog")].find(visible) || document;
  const q = (sel) => [...root.querySelectorAll(sel)].find(visible) || null;
  const waitFor = async (sel, ms = 3000) => {
    for (let t = 0; t < ms; t += 100) { const el = q(sel); if (el) return el; await sleep(100); }
    return null;
  };

  function setEditable(box, text) {
    box.focus();
    const sel = window.getSelection();
    const range = document.createRange();
    range.selectNodeContents(box);
    sel.removeAllRanges();
    sel.addRange(range);
    // insertText keeps YouTube's own listeners (character counter, save state) in sync.
    // Lines go in one at a time with real line breaks, so blank lines stay blank.
    let ok = document.execCommand("delete", false);
    text.split("\n").forEach((line, i) => {
      if (i) ok = document.execCommand("insertLineBreak", false) && ok;
      if (line) ok = document.execCommand("insertText", false, line) && ok;
    });
    if (!ok || box.innerText.replace(/\n+$/, "") !== text.replace(/\n+$/, "")) {
      box.innerText = text;
    }
    box.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertText", data: text }));
    box.blur();
  }

  const title = await waitFor("#title-textarea #textbox, ytcp-social-suggestions-textbox#title-textarea #textbox");
  if (!title) return { ok: false, log: ["Couldn't find the Details form. Open the upload dialog's Details step, or a video's Details page, then try again."] };
  setEditable(title, v.title);
  log.push("title ✓");

  const desc = q("#description-textarea #textbox, ytcp-social-suggestions-textbox#description-textarea #textbox");
  if (desc) { setEditable(desc, v.description); log.push("description ✓"); } else log.push("description ✗ (field not found)");

  if (opts.kids && v.madeForKids !== null) {
    const name = v.madeForKids ? "VIDEO_MADE_FOR_KIDS_MFK" : "VIDEO_MADE_FOR_KIDS_NOT_MFK";
    const radio = q(`tp-yt-paper-radio-button[name="${name}"]`);
    if (radio) { radio.click(); log.push(`made for kids: ${v.madeForKids ? "yes" : "no"} ✓`); }
    else log.push("made for kids ✗ (radio not found)");
  }

  if ((opts.tags && v.tags.length) || (opts.cat && v.category)) {
    // Tags and category live under "Show more".
    if (!q("#tags-container input, ytcp-form-input-container#tags-container input")) {
      const more = q("#toggle-button") || [...root.querySelectorAll("ytcp-button, button")].find((b) => visible(b) && /show more/i.test(b.textContent));
      if (more) { more.click(); await sleep(600); }
    }
  }

  if (opts.tags && v.tags.length) {
    const input = await waitFor("#tags-container input#text-input, ytcp-form-input-container#tags-container input, #tags-container input");
    if (input) {
      // Clear existing chips first so re-filling doesn't duplicate tags.
      const chipBar = input.closest("ytcp-chip-bar") || root;
      [...chipBar.querySelectorAll("ytcp-chip #delete-icon, ytcp-chip [id='delete-icon']")].forEach((x) => x.click());
      await sleep(150);
      input.focus();
      input.value = v.tags.join(",") + ",";
      input.dispatchEvent(new Event("input", { bubbles: true }));
      input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", code: "Enter", keyCode: 13, bubbles: true }));
      await sleep(200);
      input.blur();
      log.push(`tags (${v.tags.length}) ✓`);
    } else log.push("tags ✗ (field not found)");
  }

  if (opts.cat && v.category) {
    const dd = q("ytcp-form-select#category, #category ytcp-dropdown-trigger, #category");
    if (dd) {
      (dd.querySelector("ytcp-dropdown-trigger") || dd).click();
      await sleep(500);
      const want = v.category.toLowerCase().replace(/&/g, "and").replace(/\s+/g, " ").trim();
      const norm = (s) => s.toLowerCase().replace(/&/g, "and").replace(/\s+/g, " ").trim();
      const items = [...document.querySelectorAll("tp-yt-paper-item, ytcp-ve tp-yt-paper-item, [role=option]")].filter(visible);
      const item = items.find((i) => norm(i.textContent) === want) || items.find((i) => norm(i.textContent).includes(want));
      if (item) { item.click(); log.push(`category: ${v.category} ✓`); }
      else { document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); log.push(`category ✗ ("${v.category}" not in list)`); }
    } else log.push("category ✗ (dropdown not found)");
  }

  return { ok: true, log };
}

// ---------------------------------------------------------------- events
$("video").addEventListener("change", () => { preview(); save(); status(""); });
["optTags", "optCat", "optKids"].forEach((id) => $(id).addEventListener("change", save));

$("file").addEventListener("change", async (e) => {
  let n = 0;
  try {
    for (const f of e.target.files) n += addVideos(JSON.parse(await f.text()));
    status(`Loaded ${n} videos.`, "ok");
  } catch (err) {
    status(`Couldn't load that file: ${err.message}`, "err");
  }
  e.target.value = "";
});

$("add").addEventListener("click", () => {
  try {
    const n = addVideos(JSON.parse($("paste").value));
    $("paste").value = "";
    status(`Loaded ${n} videos.`, "ok");
  } catch (err) {
    status(`That JSON didn't load: ${err.message}`, "err");
  }
});

$("clear").addEventListener("click", () => {
  if (!confirm("Remove all loaded videos from the extension?")) return;
  videos = []; done = {};
  save(); render(); status("");
});

$("fill").addEventListener("click", async () => {
  const v = videos.find((x) => x.title === $("video").value);
  if (!v) return;
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab || !/^https:\/\/studio\.youtube\.com\//.test(tab.url || "")) {
    status("Open YouTube Studio (an upload's Details step or a video's Details page) in this tab first.", "err");
    return;
  }
  $("fill").disabled = true;
  status("Filling…");
  try {
    const [{ result }] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: fillStudio, args: [v, readOpts()] });
    if (result && result.ok) {
      done[v.title] = true;
      // Move to the next unfilled video for the next upload.
      const i = videos.indexOf(v);
      const next = videos.slice(i + 1).find((x) => !done[x.title]);
      render(next ? next.title : v.title);
      save();
      status(`Filled "${v.title}"\n${result.log.join(" · ")}\n\nCheck it over, then click Next/Save in Studio.`, "ok");
    } else {
      status((result && result.log.join("\n")) || "Nothing was filled.", "err");
    }
  } catch (err) {
    status(`Couldn't fill: ${err.message}`, "err");
  }
  $("fill").disabled = !videos.length;
});

// ---------------------------------------------------------------- start
chrome.storage.local.get(["videos", "done", "opts", "selected"], (s) => {
  videos = s.videos || [];
  done = s.done || {};
  const o = s.opts || {};
  $("optTags").checked = o.tags !== false;
  $("optCat").checked = o.cat !== false;
  $("optKids").checked = o.kids !== false;
  render(s.selected);
});
