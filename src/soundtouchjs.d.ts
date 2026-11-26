// The parts of soundtouchjs (which ships no types) that lib/shiftedPlayer uses.
declare module "soundtouchjs" {
  export class SoundTouch {
    /** Pitch change in semitones, keeping the tempo. */
    pitchSemitones: number;
  }

  export class WebAudioBufferSource {
    constructor(buffer: AudioBuffer);
  }

  export class SimpleFilter {
    constructor(source: WebAudioBufferSource, pipe: SoundTouch, onEnd?: () => void);
    /** The next frame of the source to process; setting it clears what's buffered. */
    sourcePosition: number;
    /** How many frames it has handed out in all (read only, in effect). */
    readonly position: number;
  }

  /** A ScriptProcessorNode that pulls processed audio from the filter as it plays. */
  export function getWebAudioNode(
    context: BaseAudioContext,
    filter: SimpleFilter,
    onSourcePosition?: (sourcePosition: number) => void,
    bufferSize?: number,
  ): ScriptProcessorNode;
}
