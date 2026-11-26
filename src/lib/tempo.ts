// Finds a recording's tempo and beat, on the device, for the click to follow it.
//
// The recording is reduced to how much its spectrum grows moment to moment (the
// onsets: drum hits, strums). A steady tempo makes that repeat: rough tempos come
// from how the onsets line up with themselves a beat later, and the one kept is the
// one that, refined, best folds 20-second stretches of the song onto a single beat
// (a stretch at a time, so a live band's drift doesn't blur it). Near where the song
// is being listened to, the tempo is refined again and the beats placed; beat 1 is
// the beat of the bar with the most low end (usually the kick drum). Half or double the
// tempo, or the 1 on another beat, are the usual misses: the card corrects those.

const FPS = 100;
const MIN_BPM = 50;
const MAX_BPM = 220;
const BINS = 48;
/** How much better than chance (1) the beats must gather to count as a steady beat. */
const MIN_FIT = 1.25;
/** Halve a tempo when its in-between beats are weaker than this against its beats… */
const OFFBEAT_HALF = 0.66;
/** …unless half would be slower than this. */
const SLOWEST_HALF = 60;

export interface DetectedTempo {
  bpm: number;
  /** The first beat 1, in seconds. */
  beatOne: number;
}

interface Envelopes {
  /** Frames per second: the hop is a whole number of samples, so near FPS. */
  fps: number;
  /** Seconds between a hit and the frame it shows in. */
  delay: number;
  /** Rises anywhere in the spectrum: every kind of hit. */
  onsets: Float32Array;
  /** Rises in the low end: mostly the kick drum. */
  lows: Float32Array;
}

const FFT_SIZE = 1024;

/** In-place radix-2 FFT of `re` + i·`im`. */
function fft(re: Float64Array, im: Float64Array) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      [re[i], re[j]] = [re[j]!, re[i]!];
      [im[i], im[j]] = [im[j]!, im[i]!];
    }
  }
  for (let size = 2; size <= n; size <<= 1) {
    const step = (-2 * Math.PI) / size;
    for (let start = 0; start < n; start += size) {
      for (let k = 0; k < size / 2; k++) {
        const wr = Math.cos(step * k);
        const wi = Math.sin(step * k);
        const a = start + k;
        const b = a + size / 2;
        const tr = re[b]! * wr - im[b]! * wi;
        const ti = re[b]! * wi + im[b]! * wr;
        re[b] = re[a]! - tr;
        im[b] = im[a]! - ti;
        re[a]! += tr;
        im[a]! += ti;
      }
    }
  }
}

/**
 * How much the sound's spectrum grows from one moment to the next (spectral flux,
 * on loudness rather than power, as beat trackers measure onsets): all of it, and
 * below 150 Hz alone.
 */
function envelopes(samples: Float32Array, rate: number): Envelopes {
  const hop = Math.max(1, Math.round(rate / FPS));
  const frames = Math.max(0, Math.floor((samples.length - FFT_SIZE) / hop));
  const bins = FFT_SIZE / 2;
  const lowBins = Math.max(2, Math.round((150 * FFT_SIZE) / rate));
  const window = new Float64Array(FFT_SIZE).map(
    (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / FFT_SIZE),
  );
  const re = new Float64Array(FFT_SIZE);
  const im = new Float64Array(FFT_SIZE);
  let before = new Float64Array(bins);
  let now = new Float64Array(bins);
  const all = new Float32Array(frames);
  const low = new Float32Array(frames);
  for (let f = 0; f < frames; f++) {
    const offset = f * hop;
    for (let i = 0; i < FFT_SIZE; i++) {
      re[i] = samples[offset + i]! * window[i]!;
      im[i] = 0;
    }
    fft(re, im);
    let flux = 0;
    let lowFlux = 0;
    for (let k = 1; k < bins; k++) {
      now[k] = Math.log1p(100 * Math.hypot(re[k]!, im[k]!));
      const rise = f > 0 ? Math.max(0, now[k]! - before[k]!) : 0;
      flux += rise;
      if (k <= lowBins) lowFlux += rise;
    }
    all[f] = flux;
    low[f] = lowFlux;
    [before, now] = [now, before];
  }
  return {
    fps: rate / hop,
    // A hit shows once it's well into the analysis window, a little after it's heard.
    delay: (0.7 * FFT_SIZE) / rate,
    onsets: peaks(all, rate / hop),
    lows: peaks(low, rate / hop),
  };
}

/**
 * Only what stands out from the moment around it: a dense mix rises a little all the
 * time, and that would bury the hits.
 */
function peaks(envelope: Float32Array, fps: number): Float32Array {
  const reach = Math.round(fps * 0.1);
  const out = new Float32Array(envelope.length);
  let sum = 0;
  for (let i = 0; i < Math.min(reach, envelope.length); i++) sum += envelope[i]!;
  for (let i = 0; i < envelope.length; i++) {
    if (i + reach < envelope.length) sum += envelope[i + reach]!;
    if (i - reach - 1 >= 0) sum -= envelope[i - reach - 1]!;
    const count = Math.min(envelope.length, i + reach + 1) - Math.max(0, i - reach);
    out[i] = Math.max(0, envelope[i]! - sum / count);
  }
  return out;
}

/** Most songs sit between 70 and 160: weighs up half or double a tempo. */
function usual(bpm: number): number {
  return Math.exp(-0.5 * (Math.log2(bpm / 115) / 0.7) ** 2);
}

/**
 * Rough tempos to try: the beat lengths at which the onsets best repeat. Several,
 * as a beat, a bar's third or two beats can all repeat well.
 */
function roughTempos(onsets: Float32Array, fps: number): number[] {
  const mean = onsets.reduce((s, v) => s + v, 0) / onsets.length;
  const centred = onsets.map((v) => v - mean);
  const shortest = Math.floor((60 * fps) / MAX_BPM);
  const longest = Math.ceil((60 * fps) / MIN_BPM);
  const scores: number[] = [];
  for (let lag = shortest; lag <= longest + 1; lag++) {
    let sum = 0;
    for (let i = 0; i + lag < centred.length; i++) sum += centred[i]! * centred[i + lag]!;
    scores.push(sum / (centred.length - lag));
  }
  const tops: { bpm: number; score: number }[] = [];
  for (let i = 1; i < scores.length - 1; i++) {
    const here = scores[i]!;
    if (here > 0 && here >= scores[i - 1]! && here >= scores[i + 1]!)
      tops.push({ bpm: (60 * fps) / (shortest + i), score: here });
  }
  return tops
    .sort((a, b) => b.score - a.score)
    .slice(0, 5)
    .map((t) => t.bpm);
}

/** The whole song folded onto one beat: how strongly its onsets gather, and where. */
function fold(onsets: Float32Array, fps: number, bpm: number): { score: number; phase: number } {
  const period = (60 * fps) / bpm;
  const bins = new Float64Array(BINS);
  let total = 0;
  for (let i = 0; i < onsets.length; i++) {
    const v = onsets[i]!;
    if (v === 0) continue;
    bins[Math.floor(((i % period) / period) * BINS) % BINS]! += v;
    total += v;
  }
  // How gathered the onsets are: 1/BINS when spread evenly, more the more gathered.
  // Each bin with half its neighbours, so a beat on a bin's edge counts the same.
  let squares = 0;
  let top = 0;
  for (let b = 0; b < BINS; b++) {
    const spread = 0.5 * bins[b]! + 0.25 * (bins[(b + BINS - 1) % BINS]! + bins[(b + 1) % BINS]!);
    squares += spread ** 2;
    if (bins[b]! > bins[top]!) top = b;
  }
  // Where the beat is: the strongest bin, refined between its neighbours.
  const left = bins[(top + BINS - 1) % BINS]!;
  const right = bins[(top + 1) % BINS]!;
  const shift = (right - left) / (2 * (2 * bins[top]! - left - right) || 1);
  return {
    score: total ? squares / total ** 2 : 0,
    phase: (((((top + 0.5 + shift) / BINS) * period) % period) + period) % period,
  };
}

/** Stretches the song is measured in: short enough that a live band's drift doesn't smear them. */
const WINDOW_SECONDS = 20;

/** Each stretch of the song folded onto the beat on its own: how well it fits, on average. */
function windowsFit(onsets: Float32Array, fps: number, bpm: number): number {
  const size = Math.round(WINDOW_SECONDS * fps);
  let sum = 0;
  let count = 0;
  for (let start = 0; start + size <= onsets.length; start += size) {
    const { score } = fold(onsets.subarray(start, start + size), fps, bpm);
    if (score > 0) {
      sum += score;
      count++;
    }
  }
  return count ? (sum / count) * BINS : 0;
}

/** The onsets summed over a few frames around each beat from `first`, by beat in a cycle. */
function beatStrengths(
  envelope: Float32Array,
  first: number,
  period: number,
  cycle: number,
  from: number,
  to: number,
): number[] {
  const strength = new Array<number>(cycle).fill(0);
  let k = Math.ceil((from - first) / period);
  for (; first + k * period < to; k++) {
    const at = Math.round(first + k * period);
    const slot = ((k % cycle) + cycle) % cycle;
    for (let i = Math.max(0, at - 2); i <= Math.min(envelope.length - 1, at + 2); i++)
      strength[slot]! += envelope[i]!;
  }
  return strength;
}

/**
 * A recording's tempo, and a beat 1 near `around` (seconds), where the click is
 * lined up: a live band drifts, so it's lined up where it's being listened to.
 */
export function detectTempo(
  samples: Float32Array,
  rate: number,
  perBar = 4,
  around = 0,
): DetectedTempo | null {
  if (samples.length < rate * 8) return null;
  const { fps, delay, onsets, lows } = envelopes(samples, rate);

  // The song's tempo: of the rough ones, refined, the one its stretches fit best.
  let best: { bpm: number; fit: number; score: number } | null = null;
  for (const rough of roughTempos(onsets, fps)) {
    let found = { bpm: rough, fit: windowsFit(onsets, fps, rough) };
    for (let bpm = rough * 0.97; bpm <= rough * 1.03; bpm += 0.05) {
      const fit = windowsFit(onsets, fps, bpm);
      if (fit > found.fit) found = { bpm, fit };
    }
    const score = found.fit * usual(found.bpm);
    if (!best || score > best.score) best = { ...found, score };
  }
  // Too flat to be a beat: nothing steady to follow.
  if (!best || best.fit < MIN_FIT) return null;
  let bpm = best.bpm;
  // Recordings are made to a whole tempo, usually: take it when it fits about as well.
  if (windowsFit(onsets, fps, Math.round(bpm)) >= best.fit * 0.99) bpm = Math.round(bpm);
  // Every other beat clearly weaker, through the song (busy eighths between the
  // drums of a ballad): those are eighth notes, and the tempo is half, as charts
  // and MultiTracks give it. Calibrated on real recordings: two ballads (67, 70)
  // came out at 0.50 and 0.61, a song at 125 at 0.68.
  if (bpm / 2 >= SLOWEST_HALF && offbeatRatio(onsets, fps, bpm) < OFFBEAT_HALF) bpm /= 2;

  // A live band drifts: near where it's being listened to, its own tempo there.
  const frame = Math.min(onsets.length - 1, Math.max(0, Math.round((around - delay) * fps)));
  const span = Math.round(WINDOW_SECONDS * fps);
  const start = Math.max(0, Math.min(onsets.length - span, frame - span / 2));
  const local = onsets.subarray(start, start + span);
  // The song's own tempo there, unless a slightly different one clearly fits better
  // (a band that has sped up or slowed down); a song played to a click keeps its own.
  const steady = { bpm, ...fold(local, fps, bpm) };
  let here = steady;
  for (let b = bpm * 0.98; b <= bpm * 1.02; b += 0.05) {
    const folded = fold(local, fps, b);
    if (folded.score > here.score) here = { bpm: b, ...folded };
  }
  if (here.score < steady.score * 1.05) here = steady;
  else {
    const whole = Math.round(here.bpm);
    const wholeFold = fold(local, fps, whole);
    if (wholeFold.score >= here.score * 0.98) here = { bpm: whole, ...wholeFold };
  }

  const period = (60 * fps) / here.bpm;
  const beat = start + here.phase;

  // Of the beats in a bar, beat 1 is the one with the most low end.
  const weight = beatStrengths(lows, beat, period, perBar, start, start + span);
  let one = 0;
  for (let j = 1; j < perBar; j++) if (weight[j]! > weight[one]!) one = j;
  let beatOne = beat + one * period;
  const bar = period * perBar;
  beatOne += Math.round((frame - beatOne) / bar) * bar;
  if (beatOne < 0) beatOne += bar;
  return {
    bpm: Math.round(here.bpm * 10) / 10,
    beatOne: Math.round((beatOne / fps + delay) * 1000) / 1000,
  };
}

/** How strong the in-between beats are against the beats, through the song (1: alike). */
function offbeatRatio(onsets: Float32Array, fps: number, bpm: number): number {
  const size = Math.round(WINDOW_SECONDS * fps);
  const period = (60 * fps) / bpm;
  const ratios: number[] = [];
  for (let start = 0; start + size <= onsets.length; start += size) {
    const { phase } = fold(onsets.subarray(start, start + size), fps, bpm);
    const [even, odd] = beatStrengths(onsets, start + phase, period, 2, start, start + size) as [
      number,
      number,
    ];
    if (Math.max(even, odd) > 0) ratios.push(Math.min(even, odd) / Math.max(even, odd));
  }
  ratios.sort((a, b) => a - b);
  return ratios[Math.floor(ratios.length / 2)] ?? 1;
}

/**
 * The tempo of a recording file, read on the device, with a beat 1 near `around`.
 * Decoded at a low sample rate, which keeps the drums and is quick; analysed in a
 * worker, so the page and the click keep going meanwhile.
 */
export async function detectFileTempo(
  file: Blob,
  perBar: number,
  around: number,
): Promise<DetectedTempo | null> {
  const rate = 22050;
  const context = new OfflineAudioContext(1, 1, rate);
  const audio = await context.decodeAudioData(await file.arrayBuffer());
  const samples = new Float32Array(audio.length);
  for (let c = 0; c < audio.numberOfChannels; c++) {
    const channel = audio.getChannelData(c);
    for (let i = 0; i < samples.length; i++) samples[i]! += channel[i]! / audio.numberOfChannels;
  }
  const job = { samples, rate: audio.sampleRate, perBar, around };
  try {
    const worker = new Worker(new URL("./tempo.worker.ts", import.meta.url), { type: "module" });
    return await new Promise<DetectedTempo | null>((resolve, reject) => {
      worker.onmessage = (event: MessageEvent<DetectedTempo | null>) => resolve(event.data);
      worker.onerror = reject;
      worker.postMessage(job, [samples.buffer]);
    }).finally(() => worker.terminate());
  } catch {
    // No worker (or it failed to start): on the page, after letting it draw.
    if (samples.buffer.byteLength === 0) throw new Error("The analysis stopped.");
    await new Promise((resolve) => setTimeout(resolve, 0));
    return detectTempo(samples, audio.sampleRate, perBar, around);
  }
}
