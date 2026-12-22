import {
  AudioLines,
  Guitar,
  LoaderCircle,
  Pause,
  Play,
  Type,
  Undo2,
  Volume2,
  X,
  VolumeX,
  type LucideIcon,
} from "lucide-react";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type MouseEvent,
  type ReactNode,
} from "react";

import { AudioPlayer, type AudioLink } from "@/components/AudioPlayer";
import {
  ClickCard,
  useClickTrack,
  type ClickBeat,
  type ClickChange,
  type ClickSource,
} from "@/components/ClickTrack";
import { FloatingWindow } from "@/components/FloatingWindow";
import { HeaderTitle } from "@/components/AppHeader";
import { ChordRail, ChordStrip } from "@/components/ChordRail";
import { NashvilleRail } from "@/components/NashvilleRail";
import { IntroBadge, SingerBadge } from "@/components/IntroBadge";
import { StemMixerPlayer } from "@/components/StemMixerPlayer";
import { YouTubePlayer } from "@/components/YouTubePlayer";
import { SongSheet } from "@/components/SongSheet";
import { useAudioFollow } from "@/hooks/useAudioFollow";
import { SCROLL_SPEEDS, useAutoScroll } from "@/hooks/useAutoScroll";
import { useOnline } from "@/hooks/useOnline";
import { useStoredState } from "@/hooks/useStoredState";
import { useWakeLock } from "@/hooks/useWakeLock";
import { CapoPicker, KeyPicker, SpeedPicker } from "@/components/PlayPickers";
import { Popover } from "@/components/Popover";
import { guessKey, lyricsOnly, parseChordPro, songChords, transposeSong } from "@/lib/chordpro";
import { transposeChord } from "@/lib/chords";
import { loadSongAudio, saveSongAudio } from "@/lib/audio";
import { detectFileTempo } from "@/lib/tempo";
import {
  MAX_SYNC_POINTS,
  readSyncPoints,
  sortSyncPoints,
  timeForLine,
  type SyncPoint,
} from "@/lib/audioSync";
import type { SongRow } from "@/lib/database.types";
import { capoLabel, capoShape } from "@/lib/capo";
import { ordinalFret } from "@/lib/frets";
import { nearest } from "@/lib/keys";
import type { PlaySettings } from "@/lib/songs";
import { audioStemPaths, hasAudioStems, readAudioStems } from "@/lib/stems";
import { partAt, partOffsets, readYouTubeParts } from "@/lib/youtube";
import { DEFAULT_BPM, beatsPerBar, medleyGrids, readTimeSignature, steadyGrid } from "@/lib/click";
import type { ClickSettings } from "@/lib/songs";

const FONT_SIZES = [14, 16, 18, 20, 22, 24, 27, 30, 34];

interface SongViewProps {
  song: Pick<SongRow, "title" | "artist" | "key" | "capo" | "transpose" | "content"> &
    Partial<
      Pick<
        SongRow,
        | "youtube_parts"
        | "chart_capo"
        | "audio_path"
        | "audio_transpose"
        | "audio_sync"
        | "audio_stems"
        | "bpm"
        | "time_signature"
        | "click_beat"
      >
    >;
  /** Saves a new key (transpose) or capo for the song. */
  onPlaySettingsChange: (settings: PlaySettings) => void;
  /** At the end of the bottom toolbar: the ⋯ menu, which takes over the view's switches. */
  actions?: (controls: SongViewControls) => ReactNode;
  /** Shown below the song, e.g. a link to the next song in a setlist. */
  footer?: ReactNode;
  /** In a setlist: a pedal press past the end of the song goes to the next one. */
  onNext?: () => void;
  /** In a setlist: a pedal press back from the top goes to the previous song. */
  onPrevious?: () => void;
  /** Saves new marks syncing the page to the audio; only for the song's owner. */
  onSyncSave?: (points: SyncPoint[]) => Promise<unknown>;
  /** Saves the click's tempo and beat; only for the song's owner. */
  onClickSave?: (settings: ClickSettings) => void;
  /** In a setlist: who sings this song at this gig, shown in the header. */
  singer?: string;
  /** In a setlist: the instrument that starts it alone at this gig. */
  intro?: string;
}

/** Marking lines to sync the page to the audio, until it's saved or cancelled. */
interface Marking {
  /** Where in the audio marking started: marks from there on are replaced. */
  from: number;
  /** The song's marks before that point, which stay. */
  kept: SyncPoint[];
  /** Marks made now, in the order they were made, so Undo takes the last one off. */
  added: SyncPoint[];
  saving: boolean;
  error: string;
}

/** Something the song's ⋯ menu switches on and off. */
export interface Toggle {
  on: boolean;
  toggle: () => void;
}

/** What the song's ⋯ menu controls about how the song is shown and heard. */
export interface SongViewControls {
  /** On phones, text size lives here so the bottom toolbar stays on one row. */
  textSize?: {
    smaller: () => void;
    larger: () => void;
    canSmaller: boolean;
    canLarger: boolean;
  };
  /** Lyrics only: no chords, chord diagrams, key or capo. Remembered on the device. */
  lyricMode: Toggle;
  /** The chord diagrams; none in lyric mode or for a song without chords. */
  chordDiagrams?: Toggle;
  /** The key's Nashville numbers (1 = D in D); none in lyric mode or without a key. */
  numbers?: Toggle;
  /** The audio player, when the song has audio. */
  audio?: Toggle;
  /** Experimental Demucs stem mixer, when stems are attached. */
  stems?: Toggle;
  /** The band on the line being played, when the song has sync marks. Remembered on the device. */
  lineHighlight?: Toggle;
  /** The YouTube player, when the song has a video; disabled offline. */
  youtube?: Toggle & { disabled: boolean };
  /**
   * The capo, kept in the menu rather than the toolbar (a pianist has no use for it):
   * its setting, and opening its picker beside `anchor`. None in lyric mode.
   */
  capo?: { value: number; label: string; open: (anchor: HTMLElement) => void };
  /**
   * Marking where lines fall in the recording, for the song's owner: opens the audio
   * (or YouTube) window with the marking controls at its foot.
   */
  sync?: Toggle;
  /** The click track: on its own, or following the audio or YouTube. */
  click: Toggle;
}

export function SongView({
  song,
  onPlaySettingsChange,
  actions,
  footer,
  onNext,
  onPrevious,
  onSyncSave,
  onClickSave,
  singer,
  intro,
}: SongViewProps) {
  const { transpose, capo } = song;
  // Missing until the chart_capo migration has run.
  const chartCapo = song.chart_capo ?? 0;
  const [picker, setPicker] = useState<{
    kind: "key" | "capo" | "speed";
    anchor: HTMLElement;
  } | null>(null);
  const closePicker = useCallback(() => setPicker(null), []);
  const openPicker = (kind: "key" | "capo" | "speed", anchor: HTMLElement) =>
    setPicker((current) => (current?.kind === kind ? null : { kind, anchor }));
  const [fontStep, setFontStep] = useStoredState("fontStep", 4);
  // Chord diagrams start hidden, so the lyrics have the room; the ⋯ menu shows them.
  // (A new key: devices that showed them under the old default start hidden too.)
  const [showChords, setShowChords] = useStoredState("chordDiagrams", false);
  const [showNumbers, setShowNumbers] = useStoredState("nashvilleNumbers", false);
  const [lyricsOnlyOn, setLyricsOnly] = useStoredState("lyricMode", false);
  const [speed, setSpeed] = useStoredState("scrollSpeed", 3);
  const [playing, setPlaying] = useState(false);
  // The song's YouTube videos: one, or a medley's several played in turn.
  const youtubeParts = useMemo(() => readYouTubeParts(song.youtube_parts), [song.youtube_parts]);
  const video = youtubeParts[0]?.video ?? null;
  const [listening, setListening] = useState(false);
  const [youtubeSeek, setYoutubeSeek] = useState<number | null>(null);
  const audioPath = song.audio_path ?? "";
  const stems = useMemo(() => readAudioStems(song.audio_stems), [song.audio_stems]);
  const stemPaths = useMemo(() => audioStemPaths(stems), [stems]);
  const hasStems = hasAudioStems(stems);
  const [hearing, setHearing] = useState(false);
  const [mixing, setMixing] = useState(false);
  const online = useOnline();
  const [audioLink, setAudioLink] = useState<AudioLink | null>(null);
  const [youtubeLink, setYoutubeLink] = useState<AudioLink | null>(null);
  const [mixLink, setMixLink] = useState<AudioLink | null>(null);
  const [followAudio, setFollowAudio] = useStoredState("followAudio", true);
  const [highlightLine, setHighlightLine] = useStoredState("highlightLine", true);
  const [marking, setMarking] = useState<Marking | null>(null);
  /** The marking controls are showing in the audio or YouTube window. */
  const [syncing, setSyncing] = useState(false);
  const syncPoints = useMemo(() => readSyncPoints(song.audio_sync), [song.audio_sync]);
  const sheet = useRef<HTMLDivElement>(null);
  const highlight = useRef<HTMLDivElement>(null);

  // Active recording driving the toolbar and auto-scroll: the Mixer while it's open,
  // YouTube while its window is open, the song's audio file when it has one (or sync
  // marks), otherwise a YouTube video kept loaded for songs synced to YouTube alone.
  // The Mixer's parts are split from the recording, so they share its sync marks.
  const media =
    (mixing && mixLink && mixLink.status !== "error" ? mixLink : null) ||
    (listening && youtubeLink) ||
    (audioLink && audioLink.status !== "error" ? audioLink : null) ||
    (!audioPath && youtubeLink) ||
    null;

  // A song's recording (and experimental stems) are saved on the device the first
  // time the song is opened online, so they play at a gig with no connection.
  // `loadSongAudio` deduplicates in-flight downloads when a player is mounting.
  useEffect(() => {
    if (online) void saveSongAudio([audioPath, ...stemPaths]);
  }, [audioPath, stemPaths, online]);

  useWakeLock();
  useAutoScroll(
    playing,
    speed,
    useCallback(() => setPlaying(false), [setPlaying]),
  );
  useAudioFollow(media, {
    scroll: followAudio && !marking,
    // While marking, the marks themselves show on the lines instead.
    highlight: highlightLine && !marking,
    points: syncPoints,
    sheet,
    marker: highlight,
  });
  const toggleMedia = media?.toggle;
  usePedalKeys(
    useCallback(
      () => (toggleMedia ? toggleMedia() : setPlaying((p) => !p)),
      [toggleMedia, setPlaying],
    ),
    onNext,
    onPrevious,
  );

  // With a recording active, the page goes at its pace instead of a set speed.
  const linkAudio = useCallback(
    (link: AudioLink | null) => {
      setAudioLink(link);
      if (link && link.status !== "error") setPlaying(false);
    },
    [setPlaying],
  );
  const linkMix = useCallback(
    (link: AudioLink | null) => {
      setMixLink(link);
      if (link && link.status !== "error") setPlaying(false);
    },
    [setPlaying],
  );
  const linkYouTube = useCallback(
    (link: AudioLink | null) => {
      setYoutubeLink(link);
      if (link) setPlaying(false);
    },
    [setPlaying],
  );

  const openAudio = () => {
    setHearing((open) => {
      const next = !open;
      if (next) {
        if (youtubeLink?.playing) youtubeLink.toggle();
        setMixing(false);
      }
      if (!next) {
        setMarking(null);
        setSyncing(false);
      }
      return next;
    });
  };
  const closeAudio = () => {
    // A song with marks keeps its audio loaded for the toolbar: closing still stops it.
    if (audioLink?.playing) audioLink.toggle();
    setHearing(false);
    setMarking(null);
    setSyncing(false);
  };
  const openStems = () => {
    setMixing((open) => {
      const next = !open;
      if (next) {
        if (youtubeLink?.playing) youtubeLink.toggle();
        if (audioLink?.playing) audioLink.toggle();
        setHearing(false);
      }
      return next;
    });
  };
  const closeStems = () => setMixing(false);
  const openYouTube = () => {
    setYoutubeSeek(null);
    setListening((open) => {
      const next = !open;
      if (next) {
        if (audioLink?.playing) audioLink.toggle();
        setMixing(false);
      }
      if (!next && !audioPath) {
        setMarking(null);
        setSyncing(false);
      }
      return next;
    });
  };
  const closeYouTube = () => {
    // A song with marks keeps YouTube loaded for the toolbar: closing still stops it.
    if (youtubeLink?.playing) youtubeLink.toggle();
    setListening(false);
    setYoutubeSeek(null);
    if (!audioPath) {
      setMarking(null);
      setSyncing(false);
    }
  };
  // Marks go on the song's audio file when it has one, else on its YouTube video.
  const toggleSync = () => {
    if (syncing) {
      setSyncing(false);
      setMarking(null);
      return;
    }
    setSyncing(true);
    if (audioPath) {
      if (!hearing) openAudio();
    } else if (!listening) openYouTube();
  };

  const startMarking = () => {
    if (!media?.player) return;
    const from = media.player.currentTime;
    setMarking({
      from,
      kept: syncPoints.filter((p) => p.t < from - 0.05),
      added: [],
      saving: false,
      error: "",
    });
  };
  const markLine = (line: number) => {
    if (!media?.player) return;
    const t = media.player.currentTime;
    setMarking((m) => m && { ...m, added: [...m.added, { t, line }], error: "" });
  };
  const marked = useMemo(
    () => (marking ? sortSyncPoints([...marking.kept, ...marking.added]) : syncPoints),
    [marking, syncPoints],
  );
  const markTimes = useMemo(() => {
    const times = new Map<number, string>();
    for (const p of marked) {
      const before = times.get(p.line);
      times.set(p.line, before ? `${before} · ${clock(p.t)}` : clock(p.t));
    }
    return times;
  }, [marked]);
  const saveMarking = async () => {
    if (!marking || !onSyncSave) return;
    setMarking({ ...marking, saving: true, error: "" });
    try {
      await onSyncSave(marked.slice(0, MAX_SYNC_POINTS));
      setMarking(null);
    } catch (e) {
      setMarking({
        ...marking,
        saving: false,
        error: online
          ? `Couldn't save the marks${e instanceof Error && e.message ? `: ${e.message}` : ""}.`
          : "Saving the marks needs a connection.",
      });
    }
  };

  // The click track. Changes show at once; your own song's are saved after a pause.
  const [clickOpen, setClickOpen] = useState(false);
  const [clickPatch, setClickPatch] = useState<ClickSettings>({});
  const clickSong = {
    bpm: song.bpm ?? null,
    time_signature: song.time_signature ?? "4/4",
    click_beat: song.click_beat ?? null,
    youtube_parts: song.youtube_parts ?? [],
    ...clickPatch,
  };
  const clickParts = useMemo(
    () => readYouTubeParts(clickSong.youtube_parts),
    [clickSong.youtube_parts],
  );
  const signature = readTimeSignature(clickSong.time_signature);
  // A medley's videos each keep their own beat; parts and saved rows must line up.
  const clickOnVideo =
    media !== null &&
    media === youtubeLink &&
    clickParts.length > 0 &&
    clickParts.length === clickSong.youtube_parts.length;
  const clickSource: ClickSource | null = media
    ? {
        player: media.player,
        playing: media.playing,
        label: media === youtubeLink ? "video" : "audio",
      }
    : null;
  const clickBeatAt = (time: number | null): ClickBeat & { part: number } => {
    if (clickOnVideo) {
      const offsets = partOffsets(clickParts);
      const i = time === null ? 0 : partAt(clickParts, offsets, time);
      const part = clickParts[i]!;
      return {
        bpm: part.bpm ?? clickSong.bpm,
        signature,
        beatOne: offsets[i]! + (part.beatOne ?? part.start),
        part: i,
        ...(clickParts.length > 1 && { where: `video ${i + 1}` }),
      };
    }
    return {
      bpm: clickSong.bpm,
      signature,
      beatOne: media ? (clickSong.click_beat ?? 0) : null,
      part: 0,
    };
  };
  const clickGrids = (free: boolean) => {
    const bpm = clickSong.bpm ?? DEFAULT_BPM;
    const perBar = beatsPerBar(signature);
    if (free) return steadyGrid(bpm, 0, perBar);
    if (clickOnVideo) return medleyGrids(clickParts, bpm, perBar);
    return steadyGrid(bpm, clickSong.click_beat ?? 0, perBar);
  };
  const click = useClickTrack({ open: clickOpen, source: clickSource, grids: clickGrids });
  const unsavedClick = useRef<ClickSettings>({});
  const clickSaveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const saveClickRef = useRef(onClickSave);
  saveClickRef.current = onClickSave;
  const flushClick = useCallback(() => {
    if (clickSaveTimer.current) clearTimeout(clickSaveTimer.current);
    clickSaveTimer.current = null;
    const settings = unsavedClick.current;
    unsavedClick.current = {};
    if (Object.keys(settings).length > 0) saveClickRef.current?.(settings);
  }, []);
  useEffect(() => flushClick, [flushClick]);
  const changeClick = (change: ClickChange, time: number | null) => {
    const patch: ClickSettings = {};
    if (change.signature) patch.time_signature = change.signature;
    const at = clickBeatAt(time);
    if (clickOnVideo) {
      const medley = clickParts.length > 1;
      const offsets = partOffsets(clickParts);
      const rows = clickSong.youtube_parts.map((row, i) =>
        i !== at.part
          ? row
          : {
              ...row,
              ...(medley && change.bpm !== undefined && { bpm: change.bpm }),
              ...(change.beatOne != null && {
                beat_one: Math.max(0, Math.round((change.beatOne - offsets[i]!) * 1000) / 1000),
              }),
            },
      );
      if (!medley && change.bpm !== undefined) patch.bpm = change.bpm;
      if ((medley && change.bpm !== undefined) || change.beatOne != null)
        patch.youtube_parts = rows;
    } else {
      if (change.bpm !== undefined) patch.bpm = change.bpm;
      if (change.beatOne != null && media)
        patch.click_beat = Math.round(change.beatOne * 1000) / 1000;
    }
    setClickPatch((p) => ({ ...p, ...patch }));
    if (!onClickSave) return;
    unsavedClick.current = { ...unsavedClick.current, ...patch };
    if (clickSaveTimer.current) clearTimeout(clickSaveTimer.current);
    clickSaveTimer.current = setTimeout(flushClick, 800);
  };
  const closeClick = () => {
    flushClick();
    setClickOpen(false);
  };
  // Under the audio or YouTube window when one is open, else in a window of its own.
  const clickHost = hearing ? "audio" : listening && video ? "youtube" : "window";
  const clickCard = (inWindow: boolean) => (
    <ClickCard
      valueAt={clickBeatAt}
      onChange={changeClick}
      source={clickSource}
      click={click}
      canSave={Boolean(onClickSave)}
      onClose={inWindow ? undefined : closeClick}
      {...(audioPath &&
        media !== null &&
        media !== youtubeLink && {
          detect: (perBar: number) =>
            // Lined up where it's being listened to: a live band drifts.
            loadSongAudio(audioPath).then((file) =>
              detectFileTempo(file, perBar, media.player?.currentTime ?? 0),
            ),
        })}
    />
  );

  const written = useMemo(() => parseChordPro(song.content), [song.content]);
  // The chords are typed as shapes for the chart's capo. Moving the capo moves the
  // shapes the other way, so the song still sounds the same; a key change moves both.
  const parsed = useMemo(
    () => transposeSong(written, transpose + chartCapo - capo),
    [written, transpose, chartCapo, capo],
  );
  const shown = useMemo(() => (lyricsOnlyOn ? lyricsOnly(parsed) : parsed), [lyricsOnlyOn, parsed]);
  const chords = useMemo(() => songChords(shown), [shown]);
  const shapesKey = guessKey(written);
  const originalKey = song.key || (shapesKey && transposeChord(shapesKey, chartCapo));
  // The key the song sounds in, whatever the capo.
  const key = originalKey && transposeChord(originalKey, transpose);
  // The key of the chords on the chart: with a capo on, the shapes being fingered.
  const chartKey = (key && (capo > 0 ? capoShape(key, capo) : key)) || "";

  // Maps each visible line back to the sync points that trigger it. In lyric mode, a
  // mark placed on a chord-only intro row attaches to the next visible line.
  const syncedLineTargets = useMemo(() => {
    const map = new Map<number, SyncPoint[]>();
    if (syncPoints.length === 0) return map;
    const visibleSources = shown.lines.map((_, i) => shown.sources?.[i] ?? i);
    for (const point of syncPoints) {
      const target = visibleSources.find((s) => s >= point.line);
      if (target === undefined) continue;
      const list = map.get(target) ?? [];
      list.push({ t: point.t, line: target });
      map.set(target, list);
    }
    return map;
  }, [shown, syncPoints]);

  const syncedLines = useMemo(() => new Set(syncedLineTargets.keys()), [syncedLineTargets]);
  const canPlayLines =
    !marking &&
    syncedLines.size > 0 &&
    (Boolean(media) || (!audioPath && Boolean(video) && online));

  const playFromLine = useCallback(
    (line: number) => {
      const candidates = syncedLineTargets.get(line);
      if (!candidates) return;
      const t = timeForLine(
        line,
        candidates,
        media?.player?.currentTime ?? 0,
        media?.playing ?? false,
      );
      if (t === null) return;
      if (media) {
        media.playFrom(t);
      } else if (!audioPath && video && online) {
        setYoutubeSeek(t);
        setListening(true);
      }
    },
    [syncedLineTargets, media, audioPath, video, online],
  );

  const smallerText = useCallback(() => setFontStep((s) => Math.max(0, s - 1)), [setFontStep]);
  const largerText = useCallback(
    () => setFontStep((s) => Math.min(FONT_SIZES.length - 1, s + 1)),
    [setFontStep],
  );

  const hasSyncedMedia = Boolean(audioPath || video) && syncPoints.length > 0;
  const controls: SongViewControls = {
    textSize: {
      smaller: smallerText,
      larger: largerText,
      canSmaller: fontStep > 0,
      canLarger: fontStep < FONT_SIZES.length - 1,
    },
    lyricMode: { on: lyricsOnlyOn, toggle: () => setLyricsOnly((on) => !on) },
    ...(!lyricsOnlyOn &&
      chords.length > 0 && {
        chordDiagrams: { on: showChords, toggle: () => setShowChords((on) => !on) },
      }),
    ...(!lyricsOnlyOn &&
      chartKey && {
        numbers: { on: showNumbers, toggle: () => setShowNumbers((on) => !on) },
      }),
    ...(audioPath && { audio: { on: hearing, toggle: openAudio } }),
    ...(hasStems && { stems: { on: mixing, toggle: openStems } }),
    ...(hasSyncedMedia && {
      lineHighlight: { on: highlightLine, toggle: () => setHighlightLine((on) => !on) },
    }),
    ...(video && {
      youtube: {
        on: listening,
        toggle: openYouTube,
        disabled: !online && !listening,
      },
    }),
    ...(!lyricsOnlyOn && {
      capo: {
        value: capo,
        label: capoLabel(key || "", capo),
        open: (anchor: HTMLElement) => openPicker("capo", anchor),
      },
    }),
    ...(onSyncSave && (audioPath || video) && { sync: { on: syncing, toggle: toggleSync } }),
    click: {
      on: clickOpen,
      toggle: () => {
        if (clickOpen) return closeClick();
        // The menu tap starts the click's audio, so its first click isn't late.
        click.unlock();
        setClickOpen(true);
      },
    },
  };

  return (
    <div className="pb-28">
      <HeaderTitle
        title={song.title}
        subtitle={song.artist}
        extra={<SingerBadge singer={singer} short />}
      />
      {/* Where the title used to be: reminders about the song, when there are any. */}
      <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-2 px-5 pt-4 pb-5 empty:pb-0">
        {lyricsOnlyOn && (
          <button
            type="button"
            onClick={controls.lyricMode.toggle}
            className="flex h-9 items-center gap-2 rounded-full bg-stone-100 px-3.5 text-sm font-semibold hover:bg-stone-200 dark:bg-stone-900 dark:hover:bg-stone-800"
            title="Show the chords again"
          >
            <Type className="size-4 text-stone-500" aria-hidden />
            Lyric mode
            <span className="text-amber-700 dark:text-amber-400">Show chords</span>
          </button>
        )}
        {/* The capo's control is in the ⋯ menu; while one is on, it's shown here. */}
        {!lyricsOnlyOn && capo > 0 && (
          <button
            type="button"
            onClick={(e) => openPicker("capo", e.currentTarget)}
            aria-expanded={picker?.kind === "capo"}
            aria-haspopup="dialog"
            className="flex h-9 items-center gap-2 rounded-full bg-stone-100 px-3.5 text-sm font-semibold hover:bg-stone-200 dark:bg-stone-900 dark:hover:bg-stone-800"
            title="Change capo"
          >
            <Guitar className="size-4 text-stone-500" aria-hidden />
            Capo {capo}
            {/* The shapes to finger, e.g. "Em shape": what a guitarist reads first. */}
            <span className="text-amber-700 dark:text-amber-400">
              {(key && capoShape(key, capo) && `${capoShape(key, capo)} shape`) ||
                `${ordinalFret(capo)} fret`}
            </span>
          </button>
        )}
        <IntroBadge intro={intro} />
      </div>

      {showChords && !lyricsOnlyOn && chords.length > 0 && <ChordStrip chords={chords} />}

      <div className="mx-auto flex max-w-6xl items-start gap-3 pr-3">
        <main
          className="min-w-0 flex-1 pl-5 [overflow-anchor:none]"
          style={{ fontSize: FONT_SIZES[fontStep] ?? FONT_SIZES[4] }}
        >
          {/* isolate: the highlight sits behind the lines without going behind the page. */}
          <div ref={sheet} className="relative isolate [overflow-anchor:none]">
            {/* The line being played in the audio; useAudioFollow moves it. */}
            <div
              ref={highlight}
              aria-hidden
              className="pointer-events-none absolute -inset-x-2.5 top-0 -z-10 rounded-lg bg-amber-500/15 opacity-0 transition-[transform,height,opacity] duration-300 ease-out [overflow-anchor:none] motion-reduce:transition-none dark:bg-amber-400/15"
            />
            <SongSheet
              song={shown}
              {...(marking
                ? { onLineTap: markLine, marks: markTimes }
                : canPlayLines
                  ? { syncedLines, onLinePlay: playFromLine }
                  : undefined)}
            />
          </div>
          {footer}
        </main>

        {showNumbers && !lyricsOnlyOn && chartKey && (
          <NashvilleRail chartKey={chartKey} capo={capo} />
        )}
        {showChords && !lyricsOnlyOn && chords.length > 0 && <ChordRail chords={chords} />}
      </div>

      <nav
        data-song-toolbar
        className="fixed inset-x-0 bottom-0 z-20 border-t border-stone-200 bg-white/95 backdrop-blur dark:border-stone-800 dark:bg-stone-950/95"
      >
        <div className="mx-auto flex max-w-4xl flex-wrap items-center justify-center gap-1.5 px-2 pt-2.5 pb-[max(0.625rem,env(safe-area-inset-bottom))] sm:gap-2 sm:px-3">
          {!lyricsOnlyOn && (
            <>
              <Pill label="Key">
                {/* Shows the key being played; tapping it opens the key picker. */}
                <PickerButton
                  open={picker?.kind === "key"}
                  onClick={(e) => openPicker("key", e.currentTarget)}
                  label={key ? `Key ${key}, change key` : "Change key"}
                  className="px-2.5 sm:px-3"
                >
                  {key ? (
                    <>
                      <span className="hidden text-sm font-normal text-stone-600 sm:inline dark:text-stone-300">
                        Key:
                      </span>
                      <span className="text-chord">{key}</span>
                    </>
                  ) : (
                    <>
                      <span className="text-sm font-normal text-stone-600 sm:hidden dark:text-stone-300">
                        Key
                      </span>
                      <span className="hidden text-sm font-normal text-stone-600 sm:inline dark:text-stone-300">
                        Transpose
                      </span>
                    </>
                  )}
                  {transpose !== 0 && (
                    <span className="text-xs text-stone-600 tabular-nums dark:text-stone-300">
                      {transpose > 0 ? `+${transpose}` : transpose}
                    </span>
                  )}
                </PickerButton>
              </Pill>
            </>
          )}

          <Pill label="Text size" className="hidden sm:flex">
            <TextButton
              label="Smaller text"
              onClick={smallerText}
              disabled={fontStep === 0}
              className="text-sm"
            />
            <TextButton
              label="Larger text"
              onClick={largerText}
              disabled={fontStep === FONT_SIZES.length - 1}
              className="text-xl"
            />
          </Pill>

          {media ? (
            // The recording sets the pace: play it here, and choose whether the page follows.
            <Pill label="Audio">
              <IconButton
                icon={media.status === "loading" ? LoaderCircle : media.playing ? Pause : Play}
                spin={media.status === "loading"}
                label={media.playing ? "Pause audio" : "Play audio"}
                onClick={media.toggle}
                active={media.playing}
              />
              <button
                type="button"
                onClick={() => setFollowAudio((on) => !on)}
                aria-pressed={followAudio}
                title={
                  followAudio
                    ? "The page scrolls with the audio; tap to stop"
                    : "Scroll the page with the audio"
                }
                className="flex h-10 items-center justify-center gap-1.5 rounded-full pr-2 pl-1.5 text-sm font-semibold whitespace-nowrap hover:bg-stone-200 sm:pr-2.5 dark:hover:bg-stone-800"
              >
                <AudioLines
                  className={`size-4 ${followAudio ? "text-amber-600 dark:text-amber-400" : "text-stone-400"}`}
                  aria-hidden
                />
                <span
                  className={followAudio ? "" : "font-normal text-stone-500 dark:text-stone-400"}
                >
                  {/* Phones have room for one word: always "Follow", struck through when off. */}
                  <span className={`sm:hidden ${followAudio ? "" : "line-through"}`}>Follow</span>
                  <span className="hidden sm:inline">
                    {followAudio ? "Following audio" : "Not following"}
                  </span>
                </span>
              </button>
              {/* Silent, the page still keeps the recording's time: play along without it. */}
              <IconButton
                icon={media.muted ? VolumeX : Volume2}
                label={media.muted ? "Turn the audio's sound on" : "Play without sound"}
                onClick={media.toggleMute}
              />
            </Pill>
          ) : (
            <Pill label="Auto-scroll">
              <IconButton
                icon={playing ? Pause : Play}
                label={playing ? "Pause scrolling" : "Start scrolling"}
                onClick={() => setPlaying((p) => !p)}
                active={playing}
              />
              <PickerButton
                open={picker?.kind === "speed"}
                onClick={(e) => openPicker("speed", e.currentTarget)}
                label={`Scroll speed ${speed}, change speed`}
                // The play button's own padding already spaces it from the text.
                className="pr-3 pl-1.5 sm:pr-3.5"
              >
                <span className="hidden text-sm font-normal text-stone-600 sm:inline dark:text-stone-300">
                  Speed:
                </span>
                <span className="tabular-nums">{speed}</span>
              </PickerButton>
            </Pill>
          )}

          {/* Always on screen, unlike the top of the song, so it's in reach mid-song. */}
          {actions && <Pill label="More">{actions(controls)}</Pill>}
        </div>
      </nav>

      {/* A song with marks follows its audio from the toolbar, window or not. */}
      {audioPath && (hearing || syncPoints.length > 0) && (
        <AudioPlayer
          windowOpen={hearing}
          key={audioPath}
          path={audioPath}
          title={song.title}
          originalKey={originalKey || ""}
          chordSemitones={nearest(transpose)}
          defaultSemitones={song.audio_transpose ?? 0}
          onClose={closeAudio}
          onLink={linkAudio}
          footer={stacked(
            clickOpen && clickHost === "audio" && clickCard(false),
            onSyncSave && syncing && (
              <SyncControls
                marks={syncPoints.length}
                marking={marking}
                ready={Boolean(audioLink?.player)}
                onStart={startMarking}
                onUndo={() =>
                  setMarking((m) => m && { ...m, added: m.added.slice(0, -1), error: "" })
                }
                onCancel={() => setMarking(null)}
                onDone={() => setSyncing(false)}
                onSave={saveMarking}
              />
            ),
          )}
        />
      )}
      {hasStems && mixing && (
        <StemMixerPlayer
          key={stemPaths.join("|")}
          stems={stems}
          title={song.title}
          onClose={closeStems}
          onLink={linkMix}
        />
      )}
      {/* A song synced to YouTube keeps the player loaded for the toolbar, window or not. */}
      {video && (listening || (!audioPath && syncPoints.length > 0)) && (
        <YouTubePlayer
          key={JSON.stringify(youtubeParts)}
          parts={youtubeParts}
          title={song.title}
          windowOpen={listening}
          initialSeek={youtubeSeek}
          onClose={closeYouTube}
          onLink={linkYouTube}
          footer={stacked(
            clickOpen && clickHost === "youtube" && clickCard(false),
            onSyncSave && syncing && !audioPath && (
              <SyncControls
                marks={syncPoints.length}
                marking={marking}
                ready={Boolean(youtubeLink?.player)}
                onStart={startMarking}
                onUndo={() =>
                  setMarking((m) => m && { ...m, added: m.added.slice(0, -1), error: "" })
                }
                onCancel={() => setMarking(null)}
                onDone={() => setSyncing(false)}
                onSave={saveMarking}
              />
            ),
          )}
        />
      )}
      {clickOpen && clickHost === "window" && (
        <FloatingWindow
          storageKey="clickWindow"
          label="Click track"
          title="Click"
          width={340}
          onClose={closeClick}
          closeLabel="Close the click"
        >
          {() => <div className="px-3 pb-3">{clickCard(true)}</div>}
        </FloatingWindow>
      )}

      {picker?.kind === "key" && (
        <Popover anchor={picker.anchor} placement="above" label="Change key" onClose={closePicker}>
          <KeyPicker
            originalKey={originalKey}
            transpose={transpose}
            onChange={(next) => onPlaySettingsChange({ transpose: next })}
          />
        </Popover>
      )}
      {picker?.kind === "capo" && (
        <Popover anchor={picker.anchor} placement="above" label="Capo" onClose={closePicker}>
          <CapoPicker
            capo={capo}
            soundingKey={key}
            onChange={(next) => onPlaySettingsChange({ capo: next })}
          />
        </Popover>
      )}
      {picker?.kind === "speed" && (
        <Popover
          anchor={picker.anchor}
          placement="above"
          label="Scroll speed"
          onClose={closePicker}
        >
          <SpeedPicker speed={speed} speeds={SCROLL_SPEEDS.length} onChange={setSpeed} />
        </Popover>
      )}
    </div>
  );
}

/**
 * The card under the audio or YouTube window, for the song's owner: how the page is
 * synced to the recording, and marking lines to sync it.
 */
function SyncControls({
  marks,
  marking,
  ready,
  onStart,
  onUndo,
  onCancel,
  onSave,
  onDone,
}: {
  marks: number;
  marking: Marking | null;
  ready: boolean;
  onStart: () => void;
  onUndo: () => void;
  onCancel: () => void;
  onSave: () => void;
  /** Hides these controls again. */
  onDone: () => void;
}) {
  const muted = "text-stone-500 dark:text-stone-400";
  const textButton =
    "flex h-9 shrink-0 items-center gap-1.5 rounded-full px-3 text-sm font-semibold text-stone-600 hover:bg-stone-100 disabled:opacity-40 dark:text-stone-300 dark:hover:bg-stone-800";
  const mainButton =
    "flex h-9 shrink-0 items-center gap-1.5 rounded-full bg-amber-500 px-4 text-sm font-semibold text-stone-950 hover:bg-amber-400 disabled:opacity-50";

  if (!marking)
    return (
      <div>
        <div className="flex items-start gap-2">
          <div className="min-w-0 flex-1 pt-1 pl-1 text-sm leading-snug">
            <p className="font-semibold">
              {marks > 0
                ? `Synced at ${marks} ${marks === 1 ? "line" : "lines"}`
                : "Not synced yet"}
            </p>
            <p className={muted}>
              {marks > 0 ? "The page follows the recording" : "The page scrolls evenly"}
            </p>
          </div>
          {/* Like the window's own ✕ above: hides this card, the player stays. */}
          <button
            type="button"
            onClick={onDone}
            aria-label="Hide marking"
            title="Hide marking"
            className="-mt-1 -mr-1 flex size-9 shrink-0 items-center justify-center rounded-full text-stone-400 hover:bg-stone-100 hover:text-stone-700 dark:hover:bg-stone-800 dark:hover:text-stone-200"
          >
            <X className="size-5" aria-hidden />
          </button>
        </div>
        {/* Where Save is while marking, so the button stays put. */}
        <div className="mt-2 flex justify-end">
          <button type="button" onClick={onStart} disabled={!ready} className={mainButton}>
            <AudioLines className="size-4" aria-hidden /> {marks > 0 ? "Re-mark" : "Mark lines"}
          </button>
        </div>
      </div>
    );

  const count = marking.added.length;
  return (
    <div>
      <p className="text-sm">
        <span className="font-semibold">Tap each line as the audio reaches it.</span>{" "}
        <span className={muted}>
          {marking.from > 0.5
            ? `Marks from ${clock(marking.from)} on are replaced.`
            : "Marks made before are replaced."}{" "}
          {count > 0 && `${count} marked.`}
        </span>
      </p>
      {marking.error && (
        <p className="mt-1 text-sm text-red-600 dark:text-red-400" role="alert">
          {marking.error}
        </p>
      )}
      <div className="mt-2 flex items-center justify-end gap-1">
        <button
          type="button"
          onClick={onUndo}
          disabled={count === 0 || marking.saving}
          className={textButton}
        >
          <Undo2 className="size-4" aria-hidden /> Undo
        </button>
        <button type="button" onClick={onCancel} disabled={marking.saving} className={textButton}>
          Cancel
        </button>
        <button type="button" onClick={onSave} disabled={marking.saving} className={mainButton}>
          {marking.saving ? "Saving…" : "Save"}
        </button>
      </div>
    </div>
  );
}

/** Cards under a player window, one above the other with a rule between. */
function stacked(...cards: (ReactNode | false | undefined)[]): ReactNode {
  const shown = cards.filter((c): c is ReactNode => Boolean(c));
  if (shown.length === 0) return null;
  return shown.map((card, i) => (
    <div
      key={i}
      className={i > 0 ? "mt-3 border-t border-stone-200 pt-3 dark:border-stone-800" : undefined}
    >
      {card}
    </div>
  ));
}

function clock(seconds: number): string {
  const whole = Math.floor(seconds);
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, "0")}`;
}

/**
 * Bluetooth page-turner pedals send arrow or page keys: down/next scroll most of a
 * screen, up/previous scroll back, and space starts or pauses auto-scroll. In a
 * setlist, pressing on at the bottom of a song moves to the next song, and pressing
 * back at the top moves to the previous one.
 */
function usePedalKeys(togglePlaying: () => void, onNext?: () => void, onPrevious?: () => void) {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.target instanceof HTMLElement && event.target.closest("input, textarea")) return;
      const page = window.innerHeight * 0.75;
      const atBottom =
        window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 2;
      const atTop = window.scrollY <= 0;
      const forward = () =>
        atBottom && onNext ? onNext() : window.scrollBy({ top: page, behavior: "smooth" });
      const back = () =>
        atTop && onPrevious ? onPrevious() : window.scrollBy({ top: -page, behavior: "smooth" });
      const actions: Record<string, () => void> = {
        ArrowDown: forward,
        PageDown: forward,
        ArrowRight: forward,
        ArrowUp: back,
        PageUp: back,
        ArrowLeft: back,
        " ": togglePlaying,
      };
      const action = actions[event.key];
      if (!action) return;
      event.preventDefault();
      action();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [togglePlaying, onNext, onPrevious]);
}

/** A set of related toolbar controls, drawn as one rounded pill. */
function Pill({
  label,
  className = "flex",
  children,
}: {
  label: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div
      role="group"
      aria-label={label}
      // At least as wide as it's tall, so a one-letter key like "A" is a circle, not an oval.
      className={`h-12 min-w-12 items-center justify-center rounded-full bg-stone-100 px-1 dark:bg-stone-900 ${className}`}
    >
      {children}
    </div>
  );
}

function IconButton({
  icon: Icon,
  label,
  onClick,
  active = false,
  spin = false,
}: {
  icon: LucideIcon;
  label: string;
  onClick: () => void;
  active?: boolean;
  spin?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      title={label}
      className={`flex size-10 items-center justify-center rounded-full transition-colors ${
        active
          ? "bg-amber-500 text-stone-950"
          : "text-stone-700 hover:bg-stone-200 active:bg-stone-300 dark:text-stone-300 dark:hover:bg-stone-800 dark:active:bg-stone-700"
      }`}
    >
      <Icon className={`size-6 ${spin ? "animate-spin" : ""}`} aria-hidden />
    </button>
  );
}

/** A toolbar button showing a setting, like "Key G", that opens its picker. */
function PickerButton({
  open,
  onClick,
  label,
  className = "px-3",
  children,
}: {
  open: boolean;
  onClick: (event: MouseEvent<HTMLButtonElement>) => void;
  label: string;
  /** Horizontal padding, e.g. less on the side next to another button. */
  className?: string;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-expanded={open}
      aria-haspopup="dialog"
      aria-label={label}
      title={label}
      className={`flex h-10 items-center justify-center rounded-full font-semibold whitespace-nowrap transition-colors ${className} ${
        open ? "bg-stone-200 dark:bg-stone-800" : "hover:bg-stone-200 dark:hover:bg-stone-800"
      }`}
    >
      {/* Centred in the button like the icons beside it; label and value share a baseline. */}
      <span className="flex items-baseline gap-1.5">{children}</span>
    </button>
  );
}

/** A letter "A" drawn small or large: the text size buttons. */
function TextButton({
  label,
  onClick,
  disabled,
  className,
}: {
  label: string;
  onClick: () => void;
  disabled: boolean;
  className: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      title={label}
      className={`flex size-10 items-center justify-center rounded-full font-semibold text-stone-700 hover:bg-stone-200 disabled:opacity-30 dark:text-stone-300 dark:hover:bg-stone-800 ${className}`}
    >
      A
    </button>
  );
}
