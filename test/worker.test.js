import { exports } from "cloudflare:workers";
import { abortAllDurableObjects, reset, runInDurableObject } from "cloudflare:test";
import { expect, it, vi, afterEach } from "vitest";
import { parseExport, batches } from "../app/parse.js";
import { latest, weekKey } from "../app/shared.js";
import { songs, themes } from "../app/seed.js";

const cutoff = "2026-04-17T10:28:51.000Z";
const item = {
  id: "ABCDEFGHIJK",
  postedOn: "2026-04-17T11:00:00.000Z",
  postedBy: "Jo",
  context: [
    { author: "Ben", text: "Great bass line" },
    { author: "Jo", text: "unrelated" },
  ],
};
const request = (path, init) => exports.default.fetch("https://example.com/api/" + path, init);
const read = async () => (await (await request("library")).json()).result;
const send = (items) =>
  request("import", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ items }),
  });
const output = (results) =>
  Response.json({
    status: "completed",
    output: [
      { type: "reasoning" },
      { content: [{ type: "output_text", text: JSON.stringify({ results }) }] },
    ],
  });
const track = { is_song: true, band: "Group", title: "Test", genre: "Pop", reaction: 0 };
afterEach(async () => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  await reset();
});

it("keeps all original songs and resolves their weekly themes", async () => {
  expect(songs).toHaveLength(748);
  expect(latest([...songs].reverse())).toBe(cutoff);
  expect(songs.every((s) => themes[weekKey(s.postedOn)] && !s.context)).toBe(true);
  expect(await read()).toMatchObject({ cutoff, songs: [], configured: true });
});

it("reads iOS multiline messages in Dublin time, including same-day posts after the cutoff", () => {
  const text = `[17/04/2026, 11:28:51] Jo: https://youtu.be/01234567890
‎[17/04/2026, 12:00:00] Jo: https://youtu.be/ABCDEFGHIJK?si=123
[17/04/2026, 12:01:00] Ben: Great bass line
[17/04/2026, 12:02:00] Jo:
unrelated
[17/04/2026, 12:03:00] Jo: https://example.com/
[17/04/2026, 12:04:00] Jo: Another topic`;
  expect(parseExport(text, cutoff)).toEqual([item]);
  expect(parseExport(text, item.postedOn)).toEqual([]);
});

it("parses Android times, sorts links and deduplicates variants", () => {
  const items = parseExport(
    `3/12/26, 2:30 pm - A: https://music.youtube.com/watch?list=z&v=12345678901
1/6/26, 11:02 - B: https://youtube.com/shorts/ABCDEFGHIJK https://youtu.be/ABCDEFGHIJK https://m.youtube.com/watch?v=01234567890`,
    cutoff,
  );
  expect(items.map((i) => i.id)).toEqual(["ABCDEFGHIJK", "01234567890", "12345678901"]);
  expect(items.at(-1).postedOn).toBe("2026-12-03T14:30:00.000Z");
  expect(() => parseExport("oops", cutoff)).toThrow(/WhatsApp/);
});

it("keeps timestamp ties in the same batch", () => {
  const items = Array.from({ length: 11 }, (_, i) => ({ postedOn: Math.min(i, 9) }));
  expect([...batches(items)].map((batch) => batch.length)).toEqual([9, 2]);
});

it("skips old or duplicate posts, filters non-music, persists only selected reactions and updates the whole week", async () => {
  const calls = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url, init) => {
      if (url.startsWith("https://www.youtube.com/oembed"))
        return Response.json({ title: "Test", author_name: "Channel" });
      calls.push(JSON.parse(init.body));
      return calls.length === 1
        ? output([track, { ...track, is_song: false }])
        : output([{ theme: "New theme 🎵" }]);
    }),
  );
  const items = [
    { ...item, postedOn: cutoff },
    item,
    item,
    { ...item, id: "22222222222", postedOn: "2026-04-18T11:00:00.000Z" },
  ];
  expect(await (await send(items)).json()).toEqual({
    result: { added: 1, unavailable: 0, cutoff: item.postedOn },
  });
  await abortAllDurableObjects();
  const library = await read();
  expect(library.songs).toHaveLength(1);
  expect(library.songs[0].reply).toEqual({ poster: "Ben", reply: "Great bass line" });
  expect(JSON.stringify(library)).not.toContain("unrelated");
  expect(library.themes).toEqual({ "week16-2026": "New theme 🎵" });
  expect(await (await send(items)).json()).toMatchObject({ result: { added: 0 } });
  expect(fetch).toHaveBeenCalledTimes(4);
  expect(calls).toHaveLength(2);
  for (const call of calls)
    expect(call).toMatchObject({ model: "gpt-6.3-astra", reasoning: { effort: "low" }, store: false });
  expect(JSON.parse(calls[1].input)[0]).toHaveLength(5);
});

it("leaves the batch retryable if theme generation fails", async () => {
  vi.stubGlobal(
    "fetch",
    vi
      .fn()
      .mockResolvedValueOnce(Response.json({ title: "Song" }))
      .mockResolvedValueOnce(output([track]))
      .mockResolvedValueOnce(new Response(null, { status: 429 })),
  );
  expect((await send([item])).status).toBe(502);
  expect(await read()).toMatchObject({ songs: [], cutoff, skipped: [] });
});

it("does not reprocess unavailable links or advance the song cutoff for them", async () => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValueOnce(new Response(null, { status: 404 })));
  expect(await (await send([item])).json()).toEqual({ result: { added: 0, unavailable: 1, cutoff } });
  const state = await read();
  expect(
    parseExport("[17/04/2026, 12:00:00] Jo: https://youtu.be/ABCDEFGHIJK", cutoff, state.skipped),
  ).toEqual([]);
  await send([item]);
  expect(fetch).toHaveBeenCalledTimes(1);
});

it("blocks overlapping writes until the current batch finishes", async () => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValueOnce(new Response(null, { status: 503 })));
  await runInDurableObject(exports.Archive.getByName("friday-tunes"), async (archive) => {
    const first = archive.append([item]);
    const concurrent = await archive.append([item]);
    expect(concurrent.status).toBe(409);
    expect((await first).status).toBe(502);
    expect(archive.busy).toBe(false);
  });
  expect(await read()).toMatchObject({ songs: [], cutoff, skipped: [] });
});

it.each([
  ["2026-12-11", 200],
  ["2026-12-12", 300],
  ["2026-12-13", 200],
])("enforces the %s limit of %i attempts and resets at midnight UTC", async (day, limit) => {
  vi.setSystemTime(new Date(day + "T23:59:59Z"));
  expect(await read()).toMatchObject({ day, dailyLimit: limit });
  const setUsage = (day, count) =>
    runInDurableObject(exports.Archive.getByName("friday-tunes"), (_, state) => {
      state.storage.kv.put("usage", { day, count });
    });
  vi.stubGlobal("fetch", vi.fn(async () => new Response(null, { status: 404 })));
  await setUsage(day, limit - 1);
  const next = { ...item, id: "22222222222" };
  expect((await send([item, next])).status).toBe(429);
  expect((await send([item])).status).toBe(200);
  expect((await send([next])).status).toBe(429);
  expect(fetch).toHaveBeenCalledTimes(1);
  vi.setSystemTime(new Date(Date.now() + 1000));
  expect((await send([next])).status).toBe(200);
  expect(fetch).toHaveBeenCalledTimes(2);
});

it("rejects malformed or future submissions before external requests", async () => {
  vi.stubGlobal("fetch", vi.fn());
  for (const bad of [{ id: "bad" }, { context: [null] }, { postedOn: "2099-01-01T10:00:00.000Z" }]) {
    expect((await send([{ ...item, ...bad }])).status).toBe(400);
  }
  expect(fetch).not.toHaveBeenCalled();
});
