import { expect, it } from "vitest";
import { createQueue } from "../app/player.js";

function start(ids) {
  const played = [];
  const queue = createQueue(ids.map((id) => ({ id })), (song) => played.push(song.id));
  queue.next();
  return { queue, played };
}

it("keeps Next and Previous in sync after a video finishes", () => {
  const { queue, played } = start(["A", "B", "C"]);
  queue.playing("A");
  queue.ended();
  queue.playing("B");
  queue.next();
  queue.previous();
  expect(played).toEqual(["A", "B", "C", "B"]);
});

it("ignores stale events after a manual skip and stops at the end of the week", () => {
  const { queue, played } = start(["A", "B", "C"]);
  queue.playing("A");
  queue.next();
  queue.playing("A");
  queue.ended();
  expect(played).toEqual(["A", "B"]);
  queue.playing("B");
  queue.ended();
  queue.playing("C");
  queue.ended();
  expect(played).toEqual(["A", "B", "C"]);
});

it("skips back-to-back shares of the same video without wrapping around", () => {
  const { queue, played } = start(["A", "A", "B"]);
  queue.previous();
  queue.next();
  queue.next();
  expect(played).toEqual(["A", "B"]);
});

it("leaves a single track stopped when it ends", () => {
  const { queue, played } = start(["A"]);
  queue.playing("A");
  queue.ended();
  expect(played).toEqual(["A"]);
});
