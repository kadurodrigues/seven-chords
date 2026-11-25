import { Check, ChevronDown, RotateCcw } from "lucide-react";
import { useState, type ReactNode } from "react";

import { MAX_CAPO, capoOptions, suggestedCapo, type CapoOption } from "@/lib/capo";
import { ordinalFret } from "@/lib/frets";
import { keyOptions, nearest } from "@/lib/keys";

const cell =
  "flex h-11 items-center justify-center rounded-xl text-sm font-semibold transition-colors";
const idle =
  "bg-stone-100 text-stone-600 hover:bg-stone-200 dark:bg-stone-800 dark:text-stone-300 dark:hover:bg-stone-700";
const chosen = "bg-stone-900 text-white dark:bg-amber-500 dark:text-stone-950";

/** The key picker: half steps, every key in a grid, and a way back to the original. */
export function KeyPicker({
  originalKey,
  transpose,
  onChange,
}: {
  originalKey: string;
  transpose: number;
  onChange: (transpose: number) => void;
}) {
  const keys = keyOptions(originalKey);
  return (
    <div>
      <div className="mb-2 grid grid-cols-2 gap-2">
        <button
          type="button"
          className={`${cell} ${idle}`}
          onClick={() => onChange(nearest(transpose - 1))}
        >
          −½ step
        </button>
        <button
          type="button"
          className={`${cell} ${idle}`}
          onClick={() => onChange(nearest(transpose + 1))}
        >
          +½ step
        </button>
      </div>

      {keys.length > 0 ? (
        <div className="grid grid-cols-6 gap-1.5" role="radiogroup" aria-label="Key">
          {keys.map((key) => {
            const active = key.transpose === nearest(transpose);
            return (
              <button
                key={key.name}
                type="button"
                role="radio"
                aria-checked={active}
                onClick={() => onChange(key.transpose)}
                className={`${cell} relative ${active ? chosen : idle}`}
              >
                {key.name}
                {/* Marks the key the song was written in. */}
                {key.transpose === 0 && (
                  <span
                    aria-label="original key"
                    className={`absolute bottom-1 size-1 rounded-full ${active ? "bg-current" : "bg-amber-500"}`}
                  />
                )}
              </button>
            );
          })}
        </div>
      ) : (
        <p className="px-1 py-2 text-sm text-stone-500">
          Add the song's key in the editor to pick a key by name.
        </p>
      )}

      <ResetButton disabled={transpose === 0} onClick={() => onChange(0)}>
        Back to {keys[0]?.name ?? "the original key"}
      </ResetButton>
    </div>
  );
}

/**
 * The capo picker, as ways to play the song: each fret with the shapes it's fingered
 * in, open-chord shapes first (the lowest one suggested), the rest folded away.
 * Without a known key, just the frets.
 */
export function CapoPicker({
  capo,
  soundingKey,
  onChange,
}: {
  capo: number;
  soundingKey: string;
  onChange: (capo: number) => void;
}) {
  const options = capoOptions(soundingKey);
  const suggested = suggestedCapo(options);
  const easy = options.filter((o) => o.easy);
  const noCapo = options[0];
  const others = options.filter((o) => !o.easy && o.capo > 0);
  // Open when the capo is already on one of them.
  const [showOthers, setShowOthers] = useState(() => others.some((o) => o.capo === capo));

  if (options.length === 0)
    return (
      <div>
        <p className="mb-2 px-1 text-sm font-semibold text-stone-600 dark:text-stone-300">
          {capo > 0 ? `Capo on the ${ordinalFret(capo)} fret` : "No capo"}
        </p>
        <div className="grid grid-cols-6 gap-1.5" role="radiogroup" aria-label="Capo fret">
          {Array.from({ length: MAX_CAPO }, (_, fret) => (
            <button
              key={fret}
              type="button"
              role="radio"
              aria-checked={capo === fret}
              onClick={() => onChange(fret)}
              className={`${cell} ${capo === fret ? chosen : idle} ${fret === 0 ? "col-span-2" : ""}`}
            >
              {fret === 0 ? "No capo" : ordinalFret(fret)}
            </button>
          ))}
        </div>
        <p className="mt-3 px-1 text-sm text-stone-500 dark:text-stone-400">
          Add the song's key in the editor to see the shapes for each fret.
        </p>
      </div>
    );

  const row = (option: CapoOption) => {
    const active = option.capo === capo;
    return (
      <button
        key={option.capo}
        type="button"
        role="radio"
        aria-checked={active}
        onClick={() => onChange(option.capo)}
        className={`flex min-h-11 w-full items-center gap-2 rounded-xl px-3 text-left transition-colors ${
          active ? chosen : "hover:bg-stone-100 dark:hover:bg-stone-800"
        }`}
      >
        <span className="flex-1">
          <span className={`font-bold ${active ? "" : "text-chord"}`}>{option.shape}</span>{" "}
          <span className={active ? "" : "text-stone-500 dark:text-stone-400"}>shape</span>
          {option === suggested && (
            <span
              className={`ml-2 rounded-full px-1.5 py-0.5 text-xs font-semibold ${
                active
                  ? "bg-white/20"
                  : "bg-amber-100 text-amber-900 dark:bg-amber-500/15 dark:text-amber-300"
              }`}
            >
              Easiest
            </span>
          )}
        </span>
        <span
          className={`text-sm font-semibold tabular-nums ${active ? "" : "text-stone-600 dark:text-stone-300"}`}
        >
          {option.capo === 0 ? "No capo" : `Capo ${option.capo}`}
        </span>
        <Check className={`size-4 shrink-0 ${active ? "" : "invisible"}`} aria-hidden />
      </button>
    );
  };

  return (
    <div className="w-72 max-w-full">
      <p className="mb-1 px-1 text-sm font-semibold text-stone-600 dark:text-stone-300">
        {soundingKey}: how to play it
      </p>
      <div role="radiogroup" aria-label="Capo and shapes">
        {easy.map(row)}
        {noCapo && !noCapo.easy && (
          <>
            <div className="mx-2 my-1 h-px bg-stone-200 dark:bg-stone-800" />
            {row(noCapo)}
          </>
        )}
        {others.length > 0 && (
          <>
            <button
              type="button"
              onClick={() => setShowOthers((open) => !open)}
              aria-expanded={showOthers}
              className="mt-1 flex min-h-9 w-full items-center gap-1 rounded-xl px-3 text-sm font-semibold text-stone-500 hover:bg-stone-100 dark:text-stone-400 dark:hover:bg-stone-800"
            >
              <ChevronDown
                className={`size-4 transition-transform ${showOthers ? "rotate-180" : ""}`}
                aria-hidden
              />
              Other frets
            </button>
            {showOthers && <div className="max-h-56 overflow-y-auto">{others.map(row)}</div>}
          </>
        )}
      </div>
      <p className="mt-2 px-1 text-sm text-stone-500 dark:text-stone-400">
        It still sounds in {soundingKey}; the chords show the shapes to play.
      </p>
    </div>
  );
}

function ResetButton({
  disabled,
  onClick,
  children,
}: {
  disabled: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className="mt-3 flex h-11 w-full items-center justify-center gap-2 rounded-xl border border-stone-200 text-sm font-semibold text-stone-600 hover:bg-stone-50 disabled:opacity-40 disabled:hover:bg-transparent dark:border-stone-700 dark:text-stone-300 dark:hover:bg-stone-800"
    >
      <RotateCcw className="size-4" aria-hidden />
      {children}
    </button>
  );
}

/** The auto-scroll speed picker: slower and faster, and every speed in a grid. */
export function SpeedPicker({
  speed,
  speeds,
  onChange,
}: {
  speed: number;
  /** How many speeds there are, numbered from 1. */
  speeds: number;
  onChange: (speed: number) => void;
}) {
  return (
    <div>
      <div className="mb-2 grid grid-cols-2 gap-2">
        <button
          type="button"
          className={`${cell} ${idle} disabled:opacity-40`}
          disabled={speed <= 1}
          onClick={() => onChange(speed - 1)}
        >
          Slower
        </button>
        <button
          type="button"
          className={`${cell} ${idle} disabled:opacity-40`}
          disabled={speed >= speeds}
          onClick={() => onChange(speed + 1)}
        >
          Faster
        </button>
      </div>
      <div className="grid grid-cols-5 gap-1.5" role="radiogroup" aria-label="Scroll speed">
        {Array.from({ length: speeds }, (_, i) => i + 1).map((n) => (
          <button
            key={n}
            type="button"
            role="radio"
            aria-checked={speed === n}
            onClick={() => onChange(n)}
            className={`${cell} tabular-nums ${speed === n ? chosen : idle}`}
          >
            {n}
          </button>
        ))}
      </div>
    </div>
  );
}
