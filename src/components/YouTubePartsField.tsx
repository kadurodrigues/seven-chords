import { ArrowDown, ArrowUp, ListMusic, MonitorPlay, Plus, X } from "lucide-react";

import {
  MAX_PARTS,
  emptyPart,
  medleySummary,
  type CheckedParts,
  type PartDraft,
} from "@/lib/medley";
import { formatClock, parseYouTube, thumbnailUrl, watchUrl } from "@/lib/youtube";

const pill =
  "flex h-11 items-center gap-2 rounded-full border border-stone-300 px-4 focus-within:border-amber-500 dark:border-stone-700";
const pillInput =
  "min-w-0 flex-1 bg-transparent outline-none placeholder:text-stone-400 dark:placeholder:text-stone-600";
const smallIconButton =
  "flex size-9 shrink-0 items-center justify-center rounded-full text-stone-500 hover:bg-stone-100 hover:text-stone-800 disabled:opacity-30 disabled:hover:bg-transparent dark:hover:bg-stone-800 dark:hover:text-stone-100";

/**
 * The song's YouTube video, in the editor. One link, as most songs have, with
 * optional start and end times; or, for a medley, several videos played one after
 * another, each with a name, its times and its place in the order.
 */
export function YouTubePartsField({
  parts,
  checked,
  onChange,
  addBlocked,
}: {
  parts: PartDraft[];
  /** The parts checked (checkParts): what's wrong with each, and what would be saved. */
  checked: CheckedParts;
  onChange: (parts: PartDraft[]) => void;
  /** Why no other video can be added, e.g. while the song has an audio file. */
  addBlocked?: string;
}) {
  const medley = parts.length > 1;
  const update = (id: string, change: Partial<PartDraft>) =>
    onChange(parts.map((p) => (p.id === id ? { ...p, ...change } : p)));
  const move = (index: number, by: -1 | 1) => {
    const next = [...parts];
    const [moved] = next.splice(index, 1);
    next.splice(index + by, 0, moved!);
    onChange(next);
  };

  return (
    <div className="w-full">
      {medley && (
        <p className="mb-2 flex items-center gap-2 text-sm font-semibold text-stone-500 dark:text-stone-400">
          <ListMusic className="size-4" aria-hidden />
          Medley
          {checked.rows.length > 1 && (
            <span className="font-normal">· {medleySummary(checked.rows)}</span>
          )}
        </p>
      )}

      {medley ? (
        <ol className="space-y-3">
          {parts.map((part, index) => (
            <li
              key={part.id}
              className="rounded-2xl border border-stone-200 p-3 dark:border-stone-800"
            >
              <div className="mb-2 flex items-center gap-1">
                <span className="mr-1 flex size-7 shrink-0 items-center justify-center rounded-full bg-amber-100 text-sm font-bold text-amber-900 tabular-nums dark:bg-amber-500/15 dark:text-amber-300">
                  {index + 1}
                </span>
                <input
                  className="min-w-0 flex-1 bg-transparent font-semibold outline-none placeholder:font-normal placeholder:text-stone-400 dark:placeholder:text-stone-600"
                  value={part.name}
                  onChange={(e) => update(part.id, { name: e.target.value })}
                  placeholder="Song name (optional)"
                  aria-label={`Video ${index + 1}: song name`}
                  maxLength={100}
                />
                <button
                  type="button"
                  onClick={() => move(index, -1)}
                  disabled={index === 0}
                  className={smallIconButton}
                  aria-label={`Move video ${index + 1} up`}
                  title="Move up"
                >
                  <ArrowUp className="size-4" aria-hidden />
                </button>
                <button
                  type="button"
                  onClick={() => move(index, 1)}
                  disabled={index === parts.length - 1}
                  className={smallIconButton}
                  aria-label={`Move video ${index + 1} down`}
                  title="Move down"
                >
                  <ArrowDown className="size-4" aria-hidden />
                </button>
                <button
                  type="button"
                  onClick={() => onChange(parts.filter((p) => p.id !== part.id))}
                  className={smallIconButton}
                  aria-label={`Remove video ${index + 1}`}
                  title="Remove"
                >
                  <X className="size-4" aria-hidden />
                </button>
              </div>
              <PartFields
                part={part}
                label={`Video ${index + 1}`}
                last={index === parts.length - 1}
                tempo
                problem={checked.problems[part.id]}
                onChange={(change) => update(part.id, change)}
              />
            </li>
          ))}
        </ol>
      ) : (
        parts[0] && (
          <PartFields
            part={parts[0]}
            label="YouTube"
            last
            problem={checked.problems[parts[0].id]}
            onChange={(change) => update(parts[0]!.id, change)}
          />
        )
      )}

      {parts.length < MAX_PARTS && (parts.length > 1 || parts[0]?.url.trim()) && (
        <div className="mt-2">
          <button
            type="button"
            onClick={() => onChange([...parts, emptyPart()])}
            disabled={Boolean(addBlocked)}
            className="flex min-h-9 items-center gap-1.5 rounded-full px-3 text-sm font-semibold text-stone-600 hover:bg-stone-100 disabled:opacity-50 disabled:hover:bg-transparent dark:text-stone-300 dark:hover:bg-stone-800"
          >
            <Plus className="size-4" aria-hidden />
            {medley ? "Add another video" : "Add another video for a medley"}
          </button>
          {addBlocked && (
            <p className="px-3 text-sm text-stone-500 dark:text-stone-400">{addBlocked}</p>
          )}
        </div>
      )}
    </div>
  );
}

/** One video's link and times, with a thumbnail to check it's the right one. */
function PartFields({
  part,
  label,
  last,
  tempo = false,
  problem,
  onChange,
}: {
  part: PartDraft;
  label: string;
  /** The last part may play to the end of its video. */
  last: boolean;
  /** A medley's part: its own tempo for the click, when it differs from the song's. */
  tempo?: boolean;
  problem?: string;
  onChange: (change: Partial<PartDraft>) => void;
}) {
  const video = parseYouTube(part.url);
  const errorId = `${part.id}-problem`;
  return (
    <div>
      <div className="flex flex-wrap items-center gap-2">
        <label className={`${pill} min-w-56 flex-1`}>
          <MonitorPlay className="size-5 shrink-0 text-stone-500" aria-hidden />
          <span className="sr-only">{label}: YouTube link</span>
          <input
            className={pillInput}
            value={part.url}
            onChange={(e) => onChange({ url: e.target.value })}
            placeholder="YouTube link (optional)"
            inputMode="url"
            maxLength={300}
            aria-invalid={Boolean(problem)}
            aria-describedby={problem ? errorId : undefined}
          />
        </label>
        {video && (
          <>
            <TimeField
              label="Start"
              value={part.start}
              // A link with ?t= starts there unless a start is typed.
              placeholder={formatClock(video.start)}
              onChange={(start) => onChange({ start })}
              describedBy={problem ? errorId : undefined}
              name={label}
            />
            <TimeField
              label="End"
              value={part.end}
              placeholder={last ? "end" : "m:ss"}
              onChange={(end) => onChange({ end })}
              describedBy={problem ? errorId : undefined}
              name={label}
            />
            {tempo && (
              <label className={`${pill} w-28 shrink-0 px-3.5`}>
                <input
                  className={`${pillInput} tabular-nums`}
                  value={part.bpm}
                  onChange={(e) => onChange({ bpm: e.target.value })}
                  placeholder="Song's"
                  inputMode="decimal"
                  aria-label={`${label}: tempo in beats per minute, if not the song's`}
                  aria-describedby={problem ? errorId : undefined}
                  maxLength={5}
                />
                <span className="text-sm text-stone-500 dark:text-stone-400">BPM</span>
              </label>
            )}
          </>
        )}
      </div>
      {problem && (
        <p id={errorId} className="mt-2 px-4 text-sm text-red-600 dark:text-red-400">
          {problem}
        </p>
      )}
      {video && (
        <a
          href={watchUrl(video)}
          target="_blank"
          rel="noreferrer"
          className="mt-3 ml-1 inline-flex items-center gap-3 rounded-xl text-sm text-stone-500 hover:text-stone-800 dark:text-stone-400 dark:hover:text-stone-100"
        >
          <img
            src={thumbnailUrl(video)}
            alt=""
            onError={(e) => (e.currentTarget.style.visibility = "hidden")}
            className="h-14 w-24 rounded-lg bg-stone-200 object-cover dark:bg-stone-800"
          />
          Check it on YouTube
        </a>
      )}
    </div>
  );
}

function TimeField({
  label,
  value,
  placeholder,
  onChange,
  describedBy,
  name,
}: {
  label: "Start" | "End";
  value: string;
  placeholder: string;
  onChange: (value: string) => void;
  describedBy?: string;
  /** Which video, for screen readers. */
  name: string;
}) {
  return (
    <label className={`${pill} w-32 shrink-0 px-3.5`}>
      <span className="text-sm text-stone-500 dark:text-stone-400">{label}</span>
      <input
        className={`${pillInput} tabular-nums`}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        aria-label={`${name}: ${label.toLowerCase()} time`}
        aria-describedby={describedBy}
        maxLength={8}
      />
    </label>
  );
}
