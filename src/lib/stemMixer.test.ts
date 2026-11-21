import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { StemMixer } from "./stemMixer";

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
});

afterEach(() => {
  vi.unstubAllGlobals();
});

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
    expect(mixer.isPlaying).toBe(true);
    expect(FakeAudio.instances.every((a) => !a.paused)).toBe(true);

    // Mute must not pause the element — clocks stay advancing together.
    mixer.setStemMuted("guitar", true);
    expect(mixer.isStemMuted("guitar")).toBe(true);
    expect(FakeAudio.instances.every((a) => !a.paused)).toBe(true);
    expect(FakeAudio.instances.every((a) => a.muted === false)).toBe(true);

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

  it("eases a slightly drifted stem back by its speed, without seeking", async () => {
    const mixer = await threeStems();
    mixer.play();
    const [lead, guitar, piano] = FakeAudio.instances;
    lead!.currentTime = 5;
    guitar!.currentTime = 5.02; // within tolerance: plays as recorded
    piano!.currentTime = 5.1; // ahead: slowed down

    mixer.syncDrift();
    expect(guitar!.playbackRate).toBe(1);
    expect(piano!.playbackRate).toBeCloseTo(0.96);
    expect(piano!.currentTime).toBe(5.1);

    piano!.currentTime = 4.95; // behind: sped up
    mixer.syncDrift();
    expect(piano!.playbackRate).toBeCloseTo(1.04);

    piano!.currentTime = 5.01; // back in line: normal speed
    mixer.syncDrift();
    expect(piano!.playbackRate).toBe(1);
    mixer.destroy();
  });

  it("seeks every stem together when one is far off", async () => {
    const mixer = await threeStems();
    mixer.play();
    const [lead, guitar, piano] = FakeAudio.instances;
    lead!.currentTime = 5;
    guitar!.currentTime = 5.05;
    piano!.currentTime = 6;
    guitar!.playbackRate = 0.96;

    mixer.syncDrift();
    expect([lead!.currentTime, guitar!.currentTime, piano!.currentTime]).toEqual([5, 5, 5]);
    expect(FakeAudio.instances.every((a) => a.playbackRate === 1)).toBe(true);
    expect(FakeAudio.instances.every((a) => !a.paused)).toBe(true);
    mixer.destroy();
  });

  it("puts every stem back to normal speed when paused", async () => {
    const mixer = await threeStems();
    mixer.play();
    FakeAudio.instances[2]!.playbackRate = 1.04;
    mixer.pause();
    expect(FakeAudio.instances.every((a) => a.playbackRate === 1)).toBe(true);
    mixer.destroy();
  });

  it("rejects an empty stem set", async () => {
    await expect(StemMixer.create({}, { onEnd: () => undefined })).rejects.toThrow(/No stems/);
  });
});
