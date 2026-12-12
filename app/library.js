import { songs as original, themes } from "./seed.js";
import { weekKey, timeZone, dublinTime } from "./shared.js";
import { api, staticOnly } from "./api.js";
import { createQueue } from "./player.js";

const $ = (selector) => document.querySelector(selector);
const escape = (text) =>
  String(text)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
const query = $("#query");
const library = $("#library");
const month = $("#month");
const dialog = $("dialog");
const songs = [...original];
let filtered = [];
let queue, player, toastTimer;
const dateFormat = (options) => new Intl.DateTimeFormat("en-IE", { timeZone, ...options });
const short = dateFormat({ day: "numeric", month: "short" });
const full = dateFormat({ day: "numeric", month: "short", year: "numeric" });
const longMonth = dateFormat({ month: "long", year: "numeric" });
const play =
  '<svg viewBox="0 0 24 24" class="play"><path d="M6 4Q6 2 8 3L21 11Q22 12 21 13L8 21Q6 22 6 20Z"/></svg>';
const copy =
  '<svg viewBox="0 0 24 24"><path d="M10 13.5a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-2 2m2.5 4.5a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l2-2"/></svg>';
const chat = '<svg viewBox="0 0 24 24"><path d="M5 18a9 9 0 1 1 4 2l-6 1z"/></svg>';

const displayName = (name) => /^(sproat|sprout)$/i.test(name) ? "Scottish Kilted Gaylord Dave" : name;

function prepare(song) {
  const aliases = displayName(song.postedBy) !== song.postedBy ? "Sproat Sprout" : "";
  song.postedBy = displayName(song.postedBy);
  if (song.reply?.poster) song.reply.poster = displayName(song.reply.poster);
  const title = song.title.toLowerCase().startsWith(song.band.toLowerCase() + " ")
    ? song.title.slice(song.band.length).replace(/^\s*[-–—:]?\s*/, "")
    : song.title;
  song.name = title.replace(/\s*\((?:official (?:music )?)?video\)$/i, "") || song.title;
  song.date = new Date(song.postedOn);
  song.week = weekKey(song.postedOn);
  song.search = [song.title, song.band, song.genre, song.postedBy, aliases].join(" ").toLowerCase();
}

function card(song, index) {
  const title = escape(song.name);
  const who = escape(song.postedBy);
  const color = ["#ffa688", "#aed9bd", "#b7c8ff", "#ffc959", "#e9bbeb", "#9edce2"][
    song.postedBy.charCodeAt(1) % 6 || 0
  ];
  return `<article>
    <button class="cover" data-play="${index}" aria-label="Play ${title}">
      <img loading="lazy" src="https://i.ytimg.com/vi/${song.id}/hqdefault.jpg" alt="">
      <span>${play}</span>
    </button>
    <div class="title">
      <button data-play="${index}" title="${title}">${title}</button>
      <button class="copy" data-copy="${index}" title="Copy YouTube link" aria-label="Copy link to ${title}">${copy}</button>
    </div>
    <div class="artist">${escape(song.band)} <span>·</span> ${escape(song.genre)}</div>
    <div class="by"><button data-person="${who}"><b style="background:${color}">${escape(song.postedBy[0])}</b>${who}</button>
      <span>·</span> <time>${short.format(song.date)}</time>
    </div>
    ${song.reply?.poster ? `<div class="quote">${chat}<div><strong>${escape(song.reply.poster)}</strong> ${escape(song.reply.reply)}</div></div>` : ""}
  </article>`;
}

function weekHeader(group, index, featured) {
  const first = group[0];
  const week = first.week.split("-")[0].slice(4);
  const start = new Date(dublinTime(first.postedOn).slice(0, 10) + "T12:00Z");
  start.setUTCDate(start.getUTCDate() - ((start.getUTCDay() || 7) - 1));
  const end = new Date(start.getTime() + 6 * 86400000);
  const dates = start.getUTCMonth() === end.getUTCMonth() ? start.getUTCDate() : short.format(start);
  const theme = themes[first.week] || "Friday Tunes";
  const tag = featured ? "h1" : "h2";
  return `<div class="${featured ? "banner" : "week-title"}">
    <div class="kicker">Week ${week} <i></i> ${dates}–${full.format(end)}</div>
    <${tag}>${escape(theme)}</${tag}>
    <div class="listen">
      <button class="${featured ? "primary" : "secondary"}" data-play="${index}" data-length="${group.length}">${play} Play week</button>
      <span>${group.length} ${group.length === 1 ? "tune" : "tunes"}</span>
    </div>
  </div>`;
}

function render() {
  const terms = query.value
    .toLowerCase()
    .split("|")
    .map((s) => s.trim())
    .filter(Boolean);
  filtered = songs.filter((song) => !terms.length || terms.some((term) => song.search.includes(term)));
  const weeks = Object.groupBy(filtered, (song) => song.week);
  let html = terms.length
    ? `<div class="results">${filtered.length ? filtered.length + " results" : "No tunes found"} <button id="clear">Clear search ✕</button></div>`
    : "";
  const months = new Map();
  let index = 0;
  for (const [key, group] of Object.entries(weeks)) {
    const label = longMonth.format(group[0].date);
    if (!months.has(label)) months.set(label, key);
    html += `<section class="week" id="${key}">
      ${weekHeader(group, index, !index && !terms.length)}
      <div class="grid">${group.map((song, i) => card(song, index + i)).join("")}</div>
    </section>`;
    index += group.length;
  }
  library.innerHTML = html;
  month.replaceChildren(
    new Option("Jump to month", ""),
    ...Array.from(months, ([label, key]) => new Option(label, key)),
  );
  month.disabled = !months.size;
}

function stats() {
  const weeks = new Set(songs.map((s) => s.week)).size;
  const rankings = [
    ["postedBy", "Top contributors"],
    ["band", "Most shared artists"],
    ["genre", "Top genres"],
  ];
  $("#stats").innerHTML =
    `<div class="banner"><div class="kicker">All time</div><h1>${songs.length} tunes</h1>
    <span>${weeks} weeks of music since ${longMonth.format(songs.at(-1).date)}</span></div>
    <div class="rankings">${rankings
      .map(([key, title]) => {
        const groups = Object.groupBy(
          songs.filter((s) => s[key] !== "N/A"),
          (s) => s[key].toLowerCase(),
        );
        const counts = Object.values(groups)
          .map((list) => [list[0][key], list])
          .sort((a, b) => b[1].length - a[1].length);
        return `<section><h2>${title}</h2>${counts
          .slice(0, 10)
          .map(
            ([label, list]) =>
              `<button data-person="${escape(label)}">${escape(label)}<strong>${list.length}</strong><i style="width:${(100 * list.length) / counts[0][1].length}%"></i></button>`,
          )
          .join("")}</section>`;
      })
      .join("")}</div>`;
}

function switchTab() {
  const active = location.hash === "#stats";
  library.hidden = active;
  $("#stats").hidden = !active;
  $("#stats-tab").classList.toggle("active", active);
  $("#library-tab").classList.toggle("active", !active);
  if (active) stats();
  window.scrollTo(0, 0);
}

function search(value) {
  query.value = value;
  const url = new URL(location.href);
  if (value) url.searchParams.set("q", value);
  else url.searchParams.delete("q");
  url.hash = "";
  history.replaceState(null, "", url);
  switchTab();
  render();
}

function connectPlayer() {
  const frame = $("#video iframe");
  if (!frame || !dialog.open) return;
  player = new YT.Player(frame, {
    events: {
      onStateChange({ target, data }) {
        if (target !== player || !dialog.open) return;
        if (data === YT.PlayerState.PLAYING) {
          queue.playing(new URL(target.getVideoUrl()).searchParams.get("v"));
        } else if (data === YT.PlayerState.ENDED) {
          queue.ended();
        }
      },
    },
  });
}

function playTrack(song, index, length) {
  const position = length > 1 ? `${index + 1} / ${length} · ` : "";
  $("#playing").textContent = position + song.name + " · " + song.band;
  $("#youtube").href = "https://youtu.be/" + song.id;
  $("#prev").disabled = index === 0;
  $("#next").disabled = index === length - 1;
  if (player?.loadVideoById) {
    player.loadVideoById(song.id);
    return;
  }

  // Start the first video immediately, even while the iframe API is loading.
  player?.destroy();
  $("#video").innerHTML =
    `<iframe title="YouTube player" allow="autoplay; encrypted-media; picture-in-picture" allowfullscreen src="https://www.youtube-nocookie.com/embed/${song.id}?autoplay=1&rel=0&enablejsapi=1&origin=${encodeURIComponent(location.origin)}"></iframe>`;
  if (!dialog.open) dialog.showModal();
  if (window.YT?.Player) connectPlayer();
  else if (!window.onYouTubeIframeAPIReady) {
    window.onYouTubeIframeAPIReady = connectPlayer;
    const script = document.createElement("script");
    script.src = "https://www.youtube.com/iframe_api";
    document.head.append(script);
  }
}
$("#prev").onclick = () => queue.previous();
$("#next").onclick = () => queue.next();
$("#close").onclick = () => dialog.close();
dialog.onclick = (e) => {
  if (e.target === dialog) dialog.close();
};
dialog.onclose = () => {
  player?.destroy();
  player = queue = null;
  $("#video").replaceChildren();
};

$("main").onclick = async (e) => {
  const button = e.target.closest("button");
  if (!button) return;
  const data = button.dataset;
  if (button.id === "clear") search("");
  if (data.person) search(data.person);
  if (data.play) {
    const start = Number(data.play);
    const tracks = filtered.slice(start, start + Number(data.length || 1));
    queue = createQueue(tracks, playTrack);
    queue.next();
  }
  if (data.copy) {
    const url = "https://youtu.be/" + filtered[data.copy].id;
    try {
      await navigator.clipboard.writeText(url);
      $("#toast").textContent = "Link copied";
      $("#toast").hidden = false;
      clearTimeout(toastTimer);
      toastTimer = setTimeout(() => ($("#toast").hidden = true), 1800);
    } catch {
      window.prompt("Copy this link", url);
    }
  }
};
month.onchange = () => {
  if (month.value) {
    if (library.hidden) {
      history.replaceState(null, "", location.search || "/");
      switchTab();
    }
    document.getElementById(month.value).scrollIntoView();
    month.value = "";
  }
};
query.oninput = () => search(query.value);
document.onkeydown = (e) => {
  if (e.key === "/" && e.target !== query && !dialog.open) {
    e.preventDefault();
    query.focus();
  }
};
window.onhashchange = switchTab;
query.value = new URLSearchParams(location.search).get("q") || "";
songs.forEach(prepare);
songs.sort((a, b) => b.date - a.date);
render();
switchTab();
try {
  const updates = staticOnly ? null : await api("library");
  if (updates?.songs.length) {
    updates.songs.forEach(prepare);
    songs.push(...updates.songs);
    songs.sort((a, b) => b.date - a.date);
    Object.assign(themes, updates.themes);
    render();
    if (!$("#stats").hidden) stats();
  }
} catch {
  $("#offline").hidden = false;
}
