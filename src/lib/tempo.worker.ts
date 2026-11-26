// Finds a recording's tempo off the page's thread: a long song takes a few seconds,
// which would otherwise freeze the screen and the click.

import { detectTempo } from "./tempo";

interface Job {
  samples: Float32Array;
  rate: number;
  perBar: number;
  around: number;
}

const scope = self as unknown as Worker;
scope.addEventListener("message", (event: MessageEvent<Job>) => {
  const { samples, rate, perBar, around } = event.data;
  scope.postMessage(detectTempo(samples, rate, perBar, around));
});
