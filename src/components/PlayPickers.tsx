import { RotateCcw } from "lucide-react";
import type { ReactNode } from "react";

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

/** The capo picker: no capo or frets 1 to 10, with what the capo does. */
export function CapoPicker({
  capo,
  soundingKey,
  onChange,
}: {
  capo: number;
  soundingKey: string;
  onChange: (capo: number) => void;
}) {
  return (
    <div>
      <div className="grid grid-cols-6 gap-1.5" role="radiogroup" aria-label="Capo">
        {Array.from({ length: 11 }, (_, fret) => (
          <button
            key={fret}
            type="button"
            role="radio"
            aria-checked={capo === fret}
            onClick={() => onChange(fret)}
            className={`${cell} ${capo === fret ? chosen : idle} ${fret === 0 ? "col-span-2" : ""}`}
          >
            {fret === 0 ? "No capo" : fret}
          </button>
        ))}
      </div>
      <p className="mt-3 px-1 text-sm text-stone-500 dark:text-stone-400">
        The chords change to the shapes you play with the capo on
        {soundingKey ? `; the song still sounds in ${soundingKey}.` : "."}
      </p>
      <ResetButton disabled={capo === 0} onClick={() => onChange(0)}>
        Remove capo
      </ResetButton>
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
