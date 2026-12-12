export const batchSize = 10;
export const timeZone = "Europe/Dublin";
const calendar = new Intl.DateTimeFormat("sv-SE", { timeZone, dateStyle: "short", timeStyle: "medium" });

export function dublinTime(iso) {
  return calendar.format(new Date(iso)).replace(" ", "T");
}

export function weekKey(iso) {
  const d = new Date(dublinTime(iso).slice(0, 10) + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + 4 - (d.getUTCDay() || 7));
  const year = d.getUTCFullYear();
  const week = 1 + Math.floor((d - Date.UTC(year, 0, 1)) / 604800000);
  return `week${week}-${year}`;
}

export const latest = (songs) =>
  songs.reduce((date, song) => (song.postedOn > date ? song.postedOn : date), "");
export const identity = (item) => item.postedOn + "/" + item.id;
