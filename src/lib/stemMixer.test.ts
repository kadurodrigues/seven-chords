import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { canSetVolume, StemMixer } from "./stemMixer";

type Listener = () => void;

class FakeGainNode {
  gain = { value: 1 };
  connect() {
    return this;
  }
}

class FakeAudioContext {
  destination = {};
  state = "running";
  createGain() {
    return new FakeGainNode();
  }
  createMediaElementSource(_el: unknown) {
    return { connect() {} };
  }
  resume() {
    return Promise.resolve();
  }
  close() {
    return Promise.resolve();
  }
}

class FakeAudio {
  static instances: FakeAudio[] = [];
  preload = "";
  volume = 1;
  muted = false;
  paused = true;
  ended = false;
  currentTime = 0;
  playbackRate = 1;
  preservesPitch = true;
  seeking = false;
  readyState = 4;
  duration = 0;
  private _src = "";
  private readonly listeners = new Map<string, Set<Listener>>();

  constructor() {
    FakeAudio.instances.push(this);
  }

  get src() {
    return this._src;
  }
  set src(value: string) {
    this._src = value;
    this.duration = 12;
    queueMicrotask(() => this.emit("loadedmetadata"));
  }

  setAttribute() {}
  addEventListener(type: string, fn: Listener) {
    const set = this.listeners.get(type) ?? new Set();
    set.add(fn);
    this.listeners.set(type, set);
  }
  removeEventListener(type: string, fn: Listener) {
    this.listeners.get(type)?.delete(fn);
  }
  play() {
    this.paused = false;
    this.emit("play");
    return Promise.resolve();
  }
  pause() {
    this.paused = true;
    this.emit("pause");
  }
  load() {}
  removeAttribute() {}
  dispatch(type: string) {
    this.emit(type);
  }
  private emit(type: string) {
    for (const fn of this.listeners.get(type) ?? []) fn();
  }
}

beforeEach(() => {
  FakeAudio.instances = [];
  vi.stubGlobal("Audio", FakeAudio);
  vi.stubGlobal("AudioContext", FakeAudioContext);
  vi.stubGlobal("URL", {
    createObjectURL: () => "blob:test",
    revokeObjectURL: () => undefined,
  });
  // Probed once with a throwaway element; done here so it isn't counted as a stem.
  canSetVolume();
  FakeAudio.instances = [];
});

afterEach(() => {
  vi.unstubAllGlobals();
});

/** Lets an aligned start (pause, seek, wait until loaded, play) finish. */
const started = () => new Promise((resolve) => setTimeout(resolve, 0));

describe("StemMixer", () => {
  it("keeps every stem playing when one is muted (no desync from pause)", async () => {
    const mixer = await StemMixer.create(
      {
        vocals: new Blob(["v"], { type: "audio/mpeg" }),
        guitar: new Blob(["g"], { type: "audio/mpeg" }),
      },
      { onEnd: () => undefined },
    );

    expect(mixer.stemIds).toEqual(["vocals", "guitar"]);
    expect(mixer.duration).toBe(12);

    mixer.play();
    await started();
    expect(mixer.isPlaying).toBe(true);
    expect(FakeAudio.instances.every((a) => !a.paused)).toBe(true);

    // Mute must not pause the element — clocks stay advancing together.
    mixer.setStemMuted("guitar", true);
    expect(mixer.isStemMuted("guitar")).toBe(true);
    expect(FakeAudio.instances.every((a) => !a.paused)).toBe(true);
    // Muted by the element's own mute (not Web Audio), the others untouched.
    expect(FakeAudio.instances.map((a) => a.muted)).toEqual([false, true]);

    mixer.setStemMuted("guitar", false);
    mixer.setStemSoloed("vocals", true);
    expect(mixer.isStemSoloed("vocals")).toBe(true);
    expect(FakeAudio.instances.every((a) => !a.paused)).toBe(true);

    mixer.bandWithout("guitar");
    expect(mixer.isStemMuted("guitar")).toBe(true);
    expect(mixer.isStemMuted("vocals")).toBe(false);
    expect(mixer.isStemSoloed("vocals")).toBe(false);

    mixer.bandWithout("vocals");
    expect(mixer.isStemMuted("vocals")).toBe(true);
    expect(mixer.isStemMuted("guitar")).toBe(false);
    expect(FakeAudio.instances.every((a) => !a.paused)).toBe(true);

    mixer.pause();
    expect(mixer.isPlaying).toBe(false);
    mixer.destroy();
  });

  const threeStems = () =>
    StemMixer.create(
      {
        vocals: new Blob(["v"], { type: "audio/mpeg" }),
        guitar: new Blob(["g"], { type: "audio/mpeg" }),
        piano: new Blob(["p"], { type: "audio/mpeg" }),
      },
      { onEnd: () => undefined },
    );

  it("never seeks a stem when mute or solo changes", async () => {
    const mixer = await threeStems();
    mixer.play();
    await started();
    const [lead, guitar, piano] = FakeAudio.instances;
    lead!.currentTime = 5;
    guitar!.currentTime = 5.02;
    piano!.currentTime = 6;

    mixer.setStemMuted("guitar", true);
    mixer.setStemSoloed("vocals", true);
    mixer.clearMutesAndSolos();
    expect([lead!.currentTime, guitar!.currentTime, piano!.currentTime]).toEqual([5, 5.02, 6]);
    mixer.destroy();
  });

  /** Well after play's settling time, so corrections are allowed. */
  const later = (ms = 0) => performance.now() + 10_000 + ms;

  it("leaves the stems alone while they settle after play", async () => {
    const mixer = await threeStems();
    mixer.play();
    await started();
    const [lead, , piano] = FakeAudio.instances;
    lead!.currentTime = 5;
    piano!.currentTime = 6;
    mixer.syncDrift(performance.now());
    expect(piano!.currentTime).toBe(6);
    expect(piano!.playbackRate).toBe(1);
    expect(mixer.syncStats.settling).toBe(true);
    mixer.destroy();
  });

  it("doesn't correct a stem that's still loading or seeking", async () => {
    const mixer = await threeStems();
    mixer.play();
    await started();
    const [lead, , piano] = FakeAudio.instances;
    lead!.currentTime = 5;
    piano!.currentTime = 6;
    (piano as unknown as { seeking: boolean }).seeking = true;
    mixer.syncDrift(later());
    expect(piano!.currentTime).toBe(6);
    mixer.destroy();
  });

  it("eases small drift with a slight speed change, without flip-flopping", async () => {
    const mixer = await threeStems();
    mixer.play();
    await started();
    const [lead, guitar, piano] = FakeAudio.instances;
    lead!.currentTime = 5;
    guitar!.currentTime = 5.03; // between the thresholds: left as it is
    piano!.currentTime = 5.1; // ahead: slowed down slightly

    mixer.syncDrift(later());
    expect(guitar!.playbackRate).toBe(1);
    expect(piano!.playbackRate).toBeCloseTo(0.98);
    expect(piano!.currentTime).toBe(5.1);

    // Jitter back and forth right after doesn't change its speed again.
    piano!.currentTime = 4.9;
    mixer.syncDrift(later(100));
    expect(piano!.playbackRate).toBeCloseTo(0.98);

    // Once it's clearly behind (smoothed over a few readings), it's sped up.
    for (let i = 1; i <= 10; i++) mixer.syncDrift(later(1100 * i));
    expect(piano!.playbackRate).toBeCloseTo(1.02);

    // Back in line: normal speed.
    piano!.currentTime = 5;
    for (let i = 11; i <= 30; i++) mixer.syncDrift(later(1100 * i));
    expect(piano!.playbackRate).toBe(1);
    expect(mixer.syncStats.regroups).toBe(0);
    mixer.destroy();
  });

  it("seeks every stem together when one is far off, at most every few seconds", async () => {
    const mixer = await threeStems();
    mixer.play();
    await started();
    const [lead, guitar, piano] = FakeAudio.instances;
    lead!.currentTime = 5;
    guitar!.currentTime = 5.05;
    piano!.currentTime = 6;

    const start = later();
    mixer.syncDrift(start);
    await started();
    expect([lead!.currentTime, guitar!.currentTime, piano!.currentTime]).toEqual([5, 5, 5]);
    expect(FakeAudio.instances.every((a) => a.playbackRate === 1)).toBe(true);
    expect(FakeAudio.instances.every((a) => !a.paused)).toBe(true);

    // Playing on from there, then off again soon after: no second regroup yet.
    lead!.currentTime = 7;
    guitar!.currentTime = 7;
    piano!.currentTime = 8;
    mixer.syncDrift(start + 2000);
    expect(piano!.currentTime).toBe(8);
    mixer.syncDrift(start + 6000);
    await started();
    expect(piano!.currentTime).toBe(7);
    expect(mixer.syncStats.regroups).toBe(2);
    mixer.destroy();
  });

  it("puts every stem back to normal speed when paused", async () => {
    const mixer = await threeStems();
    mixer.play();
    await started();
    FakeAudio.instances[2]!.playbackRate = 1.02;
    mixer.pause();
    expect(FakeAudio.instances.every((a) => a.playbackRate === 1)).toBe(true);
    mixer.destroy();
  });

  it("Play starts every stem at once, within the tap (iOS refuses a later start)", async () => {
    const mixer = await threeStems();
    FakeAudio.instances[2]!.readyState = 1; // still loading: started anyway
    mixer.play();
    expect(FakeAudio.instances.every((a) => !a.paused)).toBe(true);
    expect(mixer.isPlaying).toBe(true);
    mixer.destroy();
  });

  it("a refused start stops every stem", async () => {
    const changes: boolean[] = [];
    const mixer = await StemMixer.create(
      { vocals: new Blob(["v"]), guitar: new Blob(["g"]) },
      { onEnd: () => undefined, onStateChange: (p) => changes.push(p) },
    );
    FakeAudio.instances[1]!.play = function () {
      this.paused = false;
      return Promise.reject(new DOMException("Needs a tap", "NotAllowedError"));
    };
    mixer.play();
    await started();
    expect(mixer.isPlaying).toBe(false);
    expect(FakeAudio.instances.every((a) => a.paused)).toBe(true);
    expect(changes).toEqual([false]);
    mixer.destroy();
  });

  it("a seek while playing restarts every stem together, once all have loaded", async () => {
    const mixer = await threeStems();
    mixer.play();
    await started();
    const [, , piano] = FakeAudio.instances;
    piano!.readyState = 1; // will take a moment to load at the new spot
    mixer.seek(6);
    await started();
    expect(FakeAudio.instances.every((a) => a.paused)).toBe(true);
    expect(FakeAudio.instances.every((a) => a.currentTime === 6)).toBe(true);
    expect(mixer.currentTime).toBe(6);

    piano!.readyState = 4;
    piano!.dispatch("canplay");
    await started();
    expect(FakeAudio.instances.every((a) => !a.paused)).toBe(true);
    mixer.destroy();
  });

  it("pausing during an aligned restart leaves everything paused", async () => {
    const mixer = await threeStems();
    mixer.play();
    await started();
    FakeAudio.instances[1]!.readyState = 1;
    mixer.seek(4);
    mixer.pause();
    FakeAudio.instances[1]!.readyState = 4;
    FakeAudio.instances[1]!.dispatch("canplay");
    await started();
    expect(FakeAudio.instances.every((a) => a.paused)).toBe(true);
    expect(mixer.isPlaying).toBe(false);
    expect(mixer.currentTime).toBe(4);
    mixer.destroy();
  });

  it("sets each stem's level by its own volume, never pausing it", async () => {
    const mixer = await threeStems();
    mixer.play();
    await started();
    const [vocals, guitar] = FakeAudio.instances;
    mixer.setStemGain("guitar", 0.5);
    mixer.volume = 0.5;
    expect(guitar!.volume).toBeCloseTo(0.25);
    expect(vocals!.volume).toBeCloseTo(0.5);
    mixer.setStemSoloed("vocals", true);
    expect(FakeAudio.instances.map((a) => a.muted)).toEqual([false, true, true]);
    expect(FakeAudio.instances.every((a) => !a.paused)).toBe(true);
    mixer.destroy();
  });

  it("keeps its own time when the stems report none while playing (iPhone)", async () => {
    const mixer = await threeStems();
    mixer.seek(2);
    mixer.play();
    await started();
    // The stems play on but stay at the time they were started from.
    const t0 = mixer.currentTime;
    await new Promise((resolve) => setTimeout(resolve, 60));
    expect(t0).toBeGreaterThanOrEqual(2);
    expect(mixer.currentTime).toBeGreaterThan(t0 + 0.03);
    mixer.syncDrift();
    expect(mixer.syncStats.clock).toBe("own");

    // Paused: the time stays where it got to, and playing goes on from there.
    mixer.pause();
    const paused = mixer.currentTime;
    await new Promise((resolve) => setTimeout(resolve, 30));
    expect(mixer.currentTime).toBe(paused);
    mixer.destroy();
  });

  it("uses the stems' own time once it moves", async () => {
    const mixer = await threeStems();
    mixer.play();
    await started();
    FakeAudio.instances[0]!.currentTime = 3;
    expect(mixer.currentTime).toBe(3);
    mixer.syncDrift();
    expect(mixer.syncStats.clock).toBe("stems");
    mixer.destroy();
  });

  it("ends the song by its own clock when the stems report no time", async () => {
    let ended = 0;
    const mixer = await StemMixer.create(
      { vocals: new Blob(["v"]), guitar: new Blob(["g"]) },
      { onEnd: () => ended++ },
    );
    mixer.seek(11.99);
    mixer.play();
    await started();
    mixer.syncDrift(performance.now() + 1000);
    expect(ended).toBe(1);
    expect(mixer.isPlaying).toBe(false);
    expect(mixer.currentTime).toBe(0);
    mixer.destroy();
  });

  it("rejects an empty stem set", async () => {
    await expect(StemMixer.create({}, { onEnd: () => undefined })).rejects.toThrow(/No stems/);
  });
});
