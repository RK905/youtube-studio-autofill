// YouTube Studio Autofill — popup
const $ = (id) => document.getElementById(id);
let videos = [];   // [{title, description, tags, category, madeForKids, publishAt}]
let done = {};     // title -> true once filled

// ---------------------------------------------------------------- data
// Release times are kept as local wall-clock time, "YYYY-MM-DDTHH:MM" (what datetime-local inputs use).
function toLocal(d) {
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

function parsePublishAt(value, title) {
  if (value === undefined || value === null || value === "") return "";
  const m = /^(\d{4}-\d{2}-\d{2})[T ](\d{2}:\d{2})(?::\d{2}(?:\.\d+)?)?(Z|[+-]\d{2}:?\d{2})?$/i.exec(String(value).trim());
  const zone = m && m[3] ? m[3].toUpperCase().replace(/^([+-]\d{2})(\d{2})$/, "$1:$2") : "";
  const d = m ? new Date(`${m[1]}T${m[2]}${zone}`) : null;
  // The second check catches dates that roll over, like 30 February.
  if (!d || isNaN(d) || new Date(`${m[1]}T00:00Z`).toISOString().slice(0, 10) !== m[1]) {
    throw new Error(`"${title}" has a publishAt I can't read: ${value}. Use e.g. 2027-01-15T17:00.`);
  }
  return toLocal(d);
}

// "12pm, 2:30 pm, 16:00" -> ["12:00", "14:30", "16:00"], sorted, no repeats.
function parseTimes(text) {
  const times = text.split(/[,;\n]+/).map((t) => t.trim()).filter(Boolean).map((t) => {
    const m = /^(\d{1,2})(?::(\d{2}))?\s*(?:([ap])\.?m\.?)?$/i.exec(t);
    let h = m ? Number(m[1]) : NaN;
    const min = m && m[2] ? Number(m[2]) : 0;
    const half = m && m[3] ? m[3].toLowerCase() : "";
    // A bare "2" could be 2 AM or 2 PM, so ask for one or the other.
    if (!m || min > 59 || (half ? h < 1 || h > 12 : h > 23 || !m[2])) throw new Error(`I can't read the time "${t}". Use e.g. 12pm, 2:30pm or 14:30.`);
    if (half) h = (h % 12) + (half === "p" ? 12 : 0);
    return `${String(h).padStart(2, "0")}:${String(min).padStart(2, "0")}`;
  });
  if (!times.length) throw new Error("Add at least one posting time, e.g. 12pm, 2pm, 4pm.");
  return [...new Set(times)].sort();
}

// Fill every time slot on a posting day, in list order, then move on `everyDays` days. Slots already past are skipped.
function planSchedule(list, startDate, times, everyDays, now = new Date()) {
  const day = new Date(`${startDate}T12:00`);
  let i = 0;
  while (i < list.length) {
    for (const t of times) {
      const slot = `${toLocal(day).slice(0, 10)}T${t}`;
      if (i < list.length && new Date(slot) > now) list[i++].publishAt = slot;
    }
    day.setDate(day.getDate() + everyDays);
  }
}

const showWhen = (s) => new Date(s).toLocaleString([], { weekday: "short", year: "numeric", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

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
      publishAt: parsePublishAt(v.publishAt ?? st.publishAt, title),
    };
  });
}

function addVideos(raw) {
  const incoming = normalise(raw);
  const byTitle = new Map(videos.map((v) => [v.title, v]));
  incoming.forEach((v) => {   // same title = update it, keeping its release time if the file has none
    const old = byTitle.get(v.title);
    if (!v.publishAt && old && old.publishAt) v.publishAt = old.publishAt;
    byTitle.set(v.title, v);
  });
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
  setBusy(false);
  preview();
}

function setBusy(busy) {
  const v = videos.find((x) => x.title === $("video").value);
  $("fill").disabled = busy || !v;
  $("when").disabled = busy || !v;
  $("schedule").disabled = busy || !v || !v.publishAt;
}

function preview() {
  const v = videos.find((x) => x.title === $("video").value);
  const p = $("preview");
  p.textContent = "";
  $("when").value = (v && v.publishAt) || "";
  setBusy(false);
  if (!v) return;
  p.textContent = v.description.slice(0, 400) + (v.description.length > 400 ? "…" : "");
  const m = document.createElement("div");
  m.className = "meta";
  m.textContent = `${v.tags.length} tags · ${v.category || "no category"} · made for kids: ${v.madeForKids === null ? "unset" : v.madeForKids ? "yes" : "no"}${v.publishAt ? ` · release: ${showWhen(v.publishAt)}` : ""}`;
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

// ---------------------------------------------------------------- the scheduler (runs inside the YouTube Studio tab)
// Sets date and time under Visibility > Schedule, then reads them back. Never clicks Studio's own Schedule/Save button.
async function scheduleStudio(v) {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const visible = (el) => el && el.getClientRects().length > 0;
  const find = (sel, from = document) => [...from.querySelectorAll(sel)].find(visible) || null;
  const waitFor = async (get, ms = 4000) => {
    for (let t = 0; t < ms; t += 100) { const x = get(); if (x) return x; await sleep(100); }
    return null;
  };
  const fail = (msg) => ({ ok: false, log: [msg] });
  const when = new Date(v.publishAt);   // no offset in the string, so this is the browser's local time, like Studio's picker
  if (!(when > new Date())) return fail("That release time is in the past. Pick a later one.");

  const dialog = find("ytcp-uploads-dialog");
  const root = dialog || document;

  // Don't put one video's date on another.
  const titleBox = root.querySelector("#title-textarea #textbox");
  const flat = (s) => s.replace(/\s+/g, " ").trim();
  if (!titleBox) return fail("Couldn't find the video. Open the upload dialog or a video's Details page, then try again.");
  if (flat(titleBox.innerText || titleBox.textContent) !== flat(v.title)) {
    return fail(`The video open in Studio is "${flat(titleBox.innerText || titleBox.textContent)}", not "${v.title}". Fill its details first, or pick the matching video.`);
  }

  // Get to the visibility options.
  const expander = () => find("#second-container-expand-button", root) || find("ytcp-video-visibility-edit-popup #second-container-expand-button");
  const dateTrigger = () => find("#datepicker-trigger", root) || find("ytcp-video-visibility-edit-popup #datepicker-trigger");
  const ready = () => dateTrigger() || expander();
  if (!ready()) {
    if (dialog) {
      // Details > Video elements > Checks > Visibility
      for (let i = 0; i < 4 && !ready(); i++) {
        const next = find("#next-button", dialog);
        if (!next) break;
        next.click();
        await waitFor(ready, 1500);
      }
    } else {
      const box = find("ytcp-video-metadata-visibility");
      if (box) (find("#select-button, ytcp-dropdown-trigger, [role=button], button", box) || box).click();
      await waitFor(ready);
    }
  }
  if (!ready()) return fail("Couldn't reach the Visibility options. Answer the \"made for kids\" question if it's empty, open Visibility yourself, then try again.");
  if (!dateTrigger()) { expander().click(); await waitFor(dateTrigger); }
  if (!dateTrigger()) return fail("Studio didn't show the Schedule options. A video that is already public can't be scheduled.");
  const timeInput = () => {
    const scope = dateTrigger() && dateTrigger().closest("ytcp-video-visibility-select, ytcp-visibility-scheduler, ytcp-datetime-picker");
    return find("#time-of-day-container input", scope || root);
  };

  // Studio shows dates and times in its own display language.
  const lang = (() => { try { return Intl.getCanonicalLocales(document.documentElement.lang)[0] || "en-US"; } catch { return "en-US"; } })();
  const fmt = (l, o) => new Intl.DateTimeFormat(l, o).format(when).replace(/[\u202f\u00a0]/g, " ");
  const dates = [...new Set([
    fmt(lang, { dateStyle: "medium" }),
    fmt(lang, { year: "numeric", month: "short", day: "numeric" }),
    fmt("en-US", { dateStyle: "medium" }),
    fmt("en-GB", { dateStyle: "medium" }),
  ])];
  const pad = (n) => String(n).padStart(2, "0");
  const t24 = `${pad(when.getHours())}:${pad(when.getMinutes())}`;
  const t12 = fmt("en-US", { hour: "numeric", minute: "2-digit", hour12: true });
  const tLang = fmt(lang, { hour: "numeric", minute: "2-digit" });

  const normDate = (s) => s.normalize("NFKC").toLowerCase().replace(/[\s.,/-]+/g, " ").trim();
  const normTime = (s) => s.normalize("NFKC").toLowerCase().replace(/[\s.]+/g, "").replace(/^0(?=\d)/, "");
  const shownDate = () => { const t = dateTrigger(); return t ? flat(t.innerText || t.textContent) : ""; };
  const shownTime = () => { const t = timeInput(); return t ? flat(t.value) : ""; };
  const dateOk = () => dates.some((d) => normDate(d) === normDate(shownDate()));
  const timeOk = () => [t24, t12, tLang].some((t) => normTime(t) === normTime(shownTime()));

  const commit = (input, text) => {
    input.focus();
    input.select();
    document.execCommand("insertText", false, text);
    if (input.value !== text) {
      input.value = text;
      input.dispatchEvent(new Event("input", { bubbles: true, composed: true }));
    }
    input.dispatchEvent(new Event("change", { bubbles: true, composed: true }));
    const form = input.closest("form");
    if (form) form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true, composed: true }));
    else input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", code: "Enter", keyCode: 13, bubbles: true, composed: true }));
    input.blur();
  };

  const dateInput = () => find("ytcp-date-picker input");
  for (const text of dates) {
    if (dateOk()) break;
    if (!dateInput()) dateTrigger().click();
    const input = await waitFor(dateInput);
    if (!input) break;
    commit(input, text);
    await waitFor(dateOk, 1200);
  }

  // Type the time in the style Studio already shows; if it doesn't take, pick it from the drop-down list.
  const now = shownTime();
  const times = /[ap]\.?\s?m/i.test(now) ? [t12, tLang, t24] : /^[\d:.\s]+$/.test(now) ? [t24, tLang, t12] : [tLang, t24, t12];
  for (const text of [...new Set(times)]) {
    if (timeOk() || !timeInput()) break;
    commit(timeInput(), text);
    await waitFor(timeOk, 1200);
  }
  if (!timeOk() && timeInput()) {
    timeInput().click();
    const item = await waitFor(() => [...document.querySelectorAll("tp-yt-paper-item, [role=option]")]
      .find((i) => visible(i) && times.some((t) => normTime(t) === normTime(i.textContent))), 1500);
    if (item) { item.click(); await waitFor(timeOk, 1200); }
  }

  await sleep(300);   // let Studio settle, then trust only what it shows
  const log = [
    dateOk() ? `date: ${shownDate()} ✓` : `date ✗ (Studio shows "${shownDate() || "nothing"}")`,
    timeOk() ? `time: ${shownTime()} ✓` : `time ✗ (Studio shows "${shownTime() || "nothing"}")`,
  ];
  return { ok: dateOk() && timeOk(), log };
}

// ---------------------------------------------------------------- events
async function runInStudio(func, args) {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab || !/^https:\/\/studio\.youtube\.com\//.test(tab.url || "")) {
    return { ok: false, log: ["Open YouTube Studio (an upload's Details step or a video's Details page) in this tab first."] };
  }
  const [{ result }] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, func, args });
  return result;
}

// Move to the next unfilled video for the next upload.
function selectNext(v) {
  const next = videos.slice(videos.indexOf(v) + 1).find((x) => !done[x.title]);
  render(next ? next.title : v.title);
  save();
}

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
  setBusy(true);
  status("Filling…");
  try {
    const result = await runInStudio(fillStudio, [v, readOpts()]);
    if (result && result.ok) {
      done[v.title] = true;
      // A video with a release time stays selected, ready for "Set schedule".
      if (v.publishAt) { render(v.title); save(); } else selectNext(v);
      status(`Filled "${v.title}"\n${result.log.join(" · ")}\n\nCheck it over, then click ${v.publishAt ? "Set schedule here" : "Next/Save in Studio"}.`, "ok");
    } else {
      status((result && result.log.join("\n")) || "Nothing was filled.", "err");
    }
  } catch (err) {
    status(`Couldn't fill: ${err.message}`, "err");
  }
  setBusy(false);
});

$("schedule").addEventListener("click", async () => {
  const v = videos.find((x) => x.title === $("video").value);
  if (!v || !v.publishAt) return;
  setBusy(true);
  status("Setting the schedule…");
  try {
    const result = await runInStudio(scheduleStudio, [v]);
    if (result && result.ok) {
      done[v.title] = true;
      selectNext(v);
      status(`Schedule set for "${v.title}"\n${result.log.join(" · ")}\n\nCheck it, then click Schedule in Studio (or Done, then Save, on a Details page).`, "ok");
    } else {
      status((result && result.log.join("\n")) || "The schedule wasn't set.", "err");
    }
  } catch (err) {
    status(`Couldn't set the schedule: ${err.message}`, "err");
  }
  setBusy(false);
});

$("when").addEventListener("change", () => {
  const v = videos.find((x) => x.title === $("video").value);
  if (!v) return;
  v.publishAt = $("when").value;
  save(); preview(); status("");
});

$("plan").addEventListener("click", () => {
  const start = $("planStart").value;
  const every = Number($("planEvery").value);
  const todo = videos.filter((v) => !done[v.title]);
  let times;
  try { times = parseTimes($("planTimes").value); } catch (err) { return status(err.message, "err"); }
  if (!start || start < toLocal(new Date()).slice(0, 10)) return status("Pick a first day that's today or later.", "err");
  if (!Number.isInteger(every) || every < 1) return status("\"Post every … days\" must be a whole number, 1 or more.", "err");
  if (!todo.length) return status("Every loaded video is already filled, so there's nothing to plan.", "err");
  if (todo.some((v) => v.publishAt) && !confirm("Some of these videos already have a release time. Replace them?")) return;
  planSchedule(todo, start, times, every);
  save(); render();
  status(`Planned ${todo.length} releases, ${times.length} per posting day: ${showWhen(todo[0].publishAt)} to ${showWhen(todo[todo.length - 1].publishAt)}.`, "ok");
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
