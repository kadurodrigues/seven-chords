// Experimental Demucs rehearsal stems attached to a song: the six parts from
// htdemucs_6s. All six together add back up to the full recording, so piano and
// other matter even for players who never solo them. Paths point into the
// song-audio bucket; an empty / missing key means that stem isn't uploaded yet.

export const AUDIO_STEM_IDS = ["vocals", "drums", "bass", "guitar", "piano", "other"] as const;

export type AudioStemId = (typeof AUDIO_STEM_IDS)[number];

/** Storage paths for whichever stems the song has. */
export type AudioStems = Partial<Record<AudioStemId, string>>;

export const AUDIO_STEM_LABELS: Record<AudioStemId, string> = {
  vocals: "Vocals",
  drums: "Drums",
  bass: "Bass",
  guitar: "Guitar",
  piano: "Piano",
  other: "Other",
};

/** Reads stem paths from the database column, ignoring anything malformed. */
export function readAudioStems(value: unknown): AudioStems {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return {};
  const out: AudioStems = {};
  for (const id of AUDIO_STEM_IDS) {
    const path = (value as Record<string, unknown>)[id];
    if (typeof path === "string" && path.length > 0 && path.length <= 300) out[id] = path;
  }
  return out;
}

/** Every storage path the stems object points at. */
export function audioStemPaths(stems: AudioStems): string[] {
  return AUDIO_STEM_IDS.map((id) => stems[id]).filter((path): path is string => Boolean(path));
}

/** Whether the song has at least one stem to open the mixer with. */
export function hasAudioStems(stems: AudioStems): boolean {
  return audioStemPaths(stems).length > 0;
}
