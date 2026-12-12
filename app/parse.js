import { batchSize, dublinTime, identity } from "./shared.js";

// Irish iOS and Android exports use local wall time, even across daylight saving.
const header =
  /^\[?(\d\d?)\/(\d\d?)\/(\d{4}|\d\d),?\s+(\d\d?):(\d\d)(?::(\d\d))?\s*([ap]m)?\]?\s+(?:-\s+)?(.*)$/i;
const youtube =
  /https?:\/\/(?:(?:www|m|music)\.)?(?:youtu\.be\/|youtube\.com\/(?:watch\?(?:[^\s#]*?&)?v=|(?:shorts|embed|live)\/))([\w-]{11})(?![\w-])/gi;

function timestamp(match) {
  const [, day, month, year, hour, minute, second = "00", period] = match;
  const h = period ? (Number(hour) % 12) + (/pm/i.test(period) ? 12 : 0) : Number(hour);
  const local = Date.UTC(
    year.length === 2 ? 2000 + Number(year) : Number(year),
    month - 1,
    day,
    h,
    minute,
    second,
  );
  if (
    new Date(local).getUTCDate() !== Number(day) ||
    month < 1 ||
    month > 12 ||
    h > 23 ||
    minute > 59 ||
    second > 59
  ) {
    throw new Error("Check the date format. Use a day/month/year WhatsApp export.");
  }
  const offset = Date.parse(dublinTime(local) + "Z") - local;
  return new Date(local - offset).toISOString();
}

export function parseExport(text, cutoff, skipped = []) {
  const seen = new Set(skipped);
  const messages = [];
  let current;
  for (const line of text.replace(/[\u200e\u200f\ufeff]/g, "").split(/\r?\n/)) {
    const match = line.match(header);
    if (!match) {
      if (current) current.text += "\n" + line;
      continue;
    }
    const parts = match[8].match(/^(.{1,100}?):\s*(.*)$/);
    current = null;
    if (parts) {
      current = { stamp: match.slice(0, 8), author: parts[1].trim(), text: parts[2] };
      messages.push(current);
    }
  }
  if (!messages.length)
    throw new Error("No WhatsApp messages found. Paste a text export with day/month/year dates.");

  const items = [];
  for (const [i, message] of messages.entries()) {
    for (const [, id] of message.text.matchAll(youtube)) {
      const postedOn = timestamp(message.stamp);
      const item = { id, postedOn, postedBy: message.author, context: [] };
      const key = identity(item);
      if (postedOn <= cutoff || seen.has(key)) continue;
      seen.add(key);
      for (const entry of messages.slice(i, i + 5)) {
        if (entry !== message && /https?:\/\//i.test(entry.text)) break;
        const body = entry.text
          .replace(/https?:\/\/\S+/gi, "")
          .trim()
          .slice(0, 500);
        if (body) item.context.push({ author: entry.author, text: body });
      }
      items.push(item);
    }
  }
  return items.sort((a, b) => a.postedOn.localeCompare(b.postedOn));
}

// Never advance the cutoff halfway through posts with identical timestamps.
export function* batches(items) {
  for (let start = 0; start < items.length;) {
    let end = Math.min(start + batchSize, items.length);
    while (end > start && items[end]?.postedOn === items[end - 1].postedOn) end--;
    if (start === end)
      throw new Error("Too many links at one timestamp. Split that message into separate times.");
    yield items.slice(start, end);
    start = end;
  }
}
