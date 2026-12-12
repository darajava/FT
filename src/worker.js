import { DurableObject } from "cloudflare:workers";
import { songs as seed } from "../app/seed.js";
import { batchSize, identity, latest } from "../app/shared.js";
import { processBatch } from "./pipeline.js";

const text = (value, limit) => typeof value === "string" && value.trim() && value.length <= limit;
function valid(item) {
  return (
    item &&
    typeof item.id === "string" &&
    /^[\w-]{11}$/.test(item.id) &&
    text(item.postedBy, 100) &&
    text(item.postedOn, 24) &&
    Date.parse(item.postedOn) <= Date.now() &&
    new Date(item.postedOn).toISOString() === item.postedOn &&
    Array.isArray(item.context) &&
    item.context.length <= 5 &&
    item.context.every((c) => text(c?.author, 100) && text(c?.text, 500))
  );
}

export class Archive extends DurableObject {
  busy = false;

  library() {
    const kv = this.ctx.storage.kv;
    const day = new Date().toISOString().slice(0, 10);
    const songs = Array.from(kv.list({ prefix: "song/" }), ([, song]) => song);
    const cutoff = latest([...seed, ...songs]);
    const skipped = Array.from(kv.list({ prefix: "skip/" }), ([k]) => k.slice(5)).filter(
      (k) => k.slice(0, 24) > cutoff,
    );
    return {
      songs,
      themes: kv.get("themes") || {},
      cutoff,
      skipped,
      day,
      dailyLimit: day === "2026-12-12" ? 300 : 200,
      configured: Boolean(this.env.OPENAI_API_KEY),
    };
  }

  async append(items) {
    if (this.busy) return { status: 409, error: "Another import is running. Please retry shortly." };
    const { songs, themes, cutoff, skipped, configured, day, dailyLimit } = this.library();
    const seen = new Set(skipped);
    const fresh = items.filter((item) => {
      const id = identity(item);
      if (item.postedOn <= cutoff || seen.has(id)) return false;
      seen.add(id);
      return true;
    });
    if (!fresh.length) return { result: { added: 0, unavailable: 0, cutoff } };
    if (!configured) return { status: 503, error: "Set OPENAI_API_KEY on the import service first." };

    // Cap spending on this intentionally public endpoint, including failed attempts.
    const kv = this.ctx.storage.kv;
    const usage = kv.get("usage");
    const count = (usage?.day === day ? usage.count : 0) + fresh.length;
    if (count > dailyLimit) {
      return { status: 429, error: `This batch exceeds the ${dailyLimit}-link daily limit. Resume after midnight UTC.` };
    }
    kv.put("usage", { day, count });
    this.busy = true;
    try {
      const batch = await processBatch(this.env.OPENAI_API_KEY, fresh, [...seed, ...songs]);
      const next = latest([...songs, ...seed, ...batch.songs]);
      this.ctx.storage.transactionSync(() => {
        for (const song of batch.songs) kv.put("song/" + identity(song), song);
        kv.put("themes", { ...themes, ...batch.themes });
        // Only remember rejected videos newer than the last song.
        for (const id of seen) {
          if (id.slice(0, 24) > next) kv.put("skip/" + id, true);
          else kv.delete("skip/" + id);
        }
      });
      return { result: { added: batch.songs.length, unavailable: batch.unavailable, cutoff: next } };
    } catch (error) {
      return {
        status: 502,
        error: /^(OpenAI|YouTube) /.test(error.message)
          ? error.message
          : "Could not process this batch. Please retry.",
      };
    } finally {
      this.busy = false;
    }
  }
}

export default {
  async fetch(request, env, ctx) {
    const path = new URL(request.url).pathname;
    const headers = {
      "Cache-Control": "no-store",
      "Access-Control-Allow-Origin": "https://fridaytunes.xyz",
      "Access-Control-Allow-Headers": "Content-Type",
      "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    };
    const json = (body, status = 200) => Response.json(body, { status, headers });
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers });
    const archive = ctx.exports.Archive.getByName("friday-tunes");
    if (path === "/api/library" && request.method === "GET") return json({ result: await archive.library() });
    if (path !== "/api/import" || request.method !== "POST") return json({ error: "Not found" }, 404);
    if (
      !request.headers.get("content-type")?.startsWith("application/json") ||
      Number(request.headers.get("content-length")) > 150000
    )
      return json({ error: "Expected a small JSON batch." }, 400);
    const { items } = (await request.json().catch(() => null)) || {};
    if (!Array.isArray(items) || !items.length || items.length > batchSize || !items.every(valid)) {
      return json({ error: "Invalid links, dates or comments. Check for future dates." }, 400);
    }
    const { status, ...body } = await archive.append(items);
    return json(body, status);
  },
};
