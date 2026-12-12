// The app owns the queue. YouTube plays just the selected video.
export function createQueue(tracks, show) {
  const queue = tracks.filter((track, i) => track.id !== tracks[i - 1]?.id);
  let current = -1;
  let playing = false;

  function select(index) {
    if (!queue[index]) return;
    current = index;
    playing = false;
    show(queue[index], index, queue.length);
  }

  return {
    next: () => select(current + 1),
    previous: () => select(current - 1),
    playing: (id) => {
      if (id === queue[current]?.id) playing = true;
    },
    ended: () => {
      if (playing) select(current + 1);
    },
  };
}
