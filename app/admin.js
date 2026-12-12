import { api } from "./api.js";
import { parseExport, batches } from "./parse.js";
import { timeZone, latest, identity } from "./shared.js";
import { songs } from "./seed.js";

const form = document.querySelector("form");
const chat = document.querySelector("#chat");
const file = document.querySelector("#file");
const submit = form.querySelector("[type=submit]");
const status = document.querySelector("#status");
const progress = document.querySelector("progress");
const view = document.querySelector("#view");
let library;
let items = [];
let timer;

function showDate() {
  const date = new Date(library.cutoff).toLocaleString("en-IE", {
    dateStyle: "long",
    timeStyle: "medium",
    timeZone,
  });
  document.querySelector("#cutoff").textContent = "Last song · " + date;
}

function preview() {
  submit.disabled = true;
  progress.hidden = view.hidden = true;
  status.textContent = "";
  items = [];
  if (!library) return;
  if (!library.configured)
    status.textContent = library.error || "Set OPENAI_API_KEY on the import service to enable imports.";
  if (!chat.value.trim()) return;
  try {
    items = parseExport(chat.value, library.cutoff, library.skipped);
    const count = items.length;
    const message = count
      ? count + " new YouTube " + (count === 1 ? "link" : "links") + " to check."
      : "Up to date. No new links to check.";
    status.textContent = message + " " + status.textContent;
    submit.disabled = !count || !library.configured;
  } catch (error) {
    status.textContent = error.message;
  }
}

chat.oninput = () => {
  clearTimeout(timer);
  submit.disabled = true;
  timer = setTimeout(preview, 150);
};
file.onchange = async () => {
  if (file.files.length) {
    chat.value = await file.files[0].text();
    preview();
  }
};
form.onreset = () => setTimeout(preview);

form.onsubmit = async (event) => {
  event.preventDefault();
  clearTimeout(timer);
  if (!items.length || submit.disabled) return;
  for (const control of form.elements) control.disabled = true;
  let added = 0,
    unavailable = 0;
  progress.max = items.length;
  progress.value = 0;
  progress.hidden = false;
  try {
    for (const batch of batches(items)) {
      status.textContent = `Checking links · ${progress.value} of ${items.length} complete. Keep this page open.`;
      const result = await api("import", batch);
      added += result.added;
      unavailable += result.unavailable;
      library.cutoff = result.cutoff;
      library.skipped = [...library.skipped, ...batch.map(identity)].filter(
        (id) => id.slice(0, 24) > result.cutoff,
      );
      showDate();
      progress.value += batch.length;
    }
    status.textContent = `Added ${added} of ${items.length} · ${unavailable} unavailable · ${items.length - added - unavailable} skipped.`;
    chat.value = file.value = "";
    items = [];
  } catch (error) {
    items = items.slice(progress.value);
    status.textContent = `${error.message} ${added} songs saved. ${items.length} links remaining.`;
  } finally {
    view.hidden = !added;
    for (const control of form.elements) control.disabled = false;
    submit.disabled = !items.length;
  }
};

try {
  library = await api("library");
} catch (error) {
  library = { cutoff: latest(songs), error: error.message };
}
showDate();
preview();
