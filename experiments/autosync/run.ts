// Experiment: can sync marks be placed automatically? For each song named on the
// command line, this transcribes its vocals part (or recording) with WhisperX on
// Replicate, lines the timed words up with the lyrics (align.ts), and scores the
// result against the marks you placed by hand. See README.md.
//
//   REPLICATE_API_TOKEN=… npx -y tsx@4 experiments/autosync/run.ts "Sublime" "Another song"
//
// Signs in to Seven Chords as you (email and password asked for here, or
// SEVEN_CHORDS_EMAIL / SEVEN_CHORDS_PASSWORD) to read your songs and make a
// one-hour link to the audio for Replicate. Nothing is written to the app.

import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { createInterface } from "node:readline";

import { createClient } from "@supabase/supabase-js";

import { parseChordPro } from "../../src/lib/chordpro";
import { align, score, type LyricLine, type Mark, type TimedWord } from "./align";

const HERE = import.meta.dirname;
const OUT = join(HERE, "out");
const MODEL = process.env.AUTOSYNC_MODEL ?? "victor-upmeet/whisperx";
const LANGUAGE = process.env.AUTOSYNC_LANGUAGE ?? "pt";

function env(name: string): string {
  const fromFile = readFileSync(join(HERE, "../../.env"), "utf8")
    .split("\n")
    .find((l) => l.startsWith(`${name}=`))
    ?.slice(name.length + 1)
    .trim();
  const value = process.env[name] ?? fromFile;
  if (!value) throw new Error(`Missing ${name}.`);
  return value;
}

function ask(question: string, hidden = false): Promise<string> {
  const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: true });
  if (hidden) {
    const write = (rl as unknown as { _writeToOutput: (s: string) => void })._writeToOutput;
    (rl as unknown as { _writeToOutput: (s: string) => void })._writeToOutput = (s) =>
      write.call(rl, s.startsWith(question) ? s : s.replace(/[^\r\n]/g, ""));
  }
  return new Promise((resolve) =>
    rl.question(question, (answer) => {
      rl.close();
      if (hidden) process.stdout.write("\n");
      resolve(answer.trim());
    }),
  );
}

async function replicate(path: string, init: RequestInit = {}) {
  const response = await fetch(`https://api.replicate.com/v1${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${env("REPLICATE_API_TOKEN")}`,
      "Content-Type": "application/json",
      ...init.headers,
    },
  });
  if (!response.ok)
    throw new Error(`Replicate ${path}: ${response.status} ${await response.text()}`);
  return (await response.json()) as Record<string, unknown>;
}

/** The model's latest version and the names of its inputs. */
async function modelInfo() {
  const model = await replicate(`/models/${MODEL}`);
  const version = model.latest_version as {
    id: string;
    openapi_schema: { components: { schemas: { Input: { properties: Record<string, unknown> } } } };
  };
  return {
    version: version.id,
    inputs: Object.keys(version.openapi_schema.components.schemas.Input.properties),
  };
}

/** Every timed word in a WhisperX-style output, in order. */
function timedWords(output: unknown): TimedWord[] {
  const found: TimedWord[] = [];
  const visit = (node: unknown) => {
    if (Array.isArray(node)) return node.forEach(visit);
    if (!node || typeof node !== "object") return;
    const o = node as Record<string, unknown>;
    if (typeof o.word === "string" && typeof o.start === "number")
      found.push({
        word: o.word,
        start: o.start,
        end: typeof o.end === "number" ? o.end : o.start,
      });
    else for (const value of Object.values(o)) visit(value);
  };
  // Word lists live under segments[].words (or word_segments): read only one of them.
  const o = (output ?? {}) as Record<string, unknown>;
  visit(o.segments ?? o.word_segments ?? output);
  return found.sort((a, b) => a.start - b.start);
}

async function transcribe(
  audioUrl: string,
  cacheKey: string,
  prompt: string,
): Promise<TimedWord[]> {
  const cache = join(OUT, `${cacheKey}.json`);
  if (existsSync(cache)) {
    console.log("  using cached transcription");
    return timedWords(JSON.parse(readFileSync(cache, "utf8")));
  }
  const { version, inputs } = await modelInfo();
  const input: Record<string, unknown> = {};
  const audioKey = ["audio_file", "audio", "file"].find((k) => inputs.includes(k));
  if (!audioKey) throw new Error(`${MODEL} has no audio input I recognise: ${inputs.join(", ")}`);
  input[audioKey] = audioUrl;
  if (inputs.includes("language")) input.language = LANGUAGE;
  if (inputs.includes("align_output")) input.align_output = true;
  // The lyrics as a hint: Whisper reads it as text that came before, which nudges
  // it towards the right words (its window is short, so the start of the song).
  if (inputs.includes("initial_prompt")) input.initial_prompt = prompt.slice(0, 800);
  console.log(`  transcribing with ${MODEL} (${Object.keys(input).join(", ")})…`);

  let prediction = await replicate("/predictions", {
    method: "POST",
    body: JSON.stringify({ version, input }),
  });
  while (prediction.status === "starting" || prediction.status === "processing") {
    await new Promise((r) => setTimeout(r, 3000));
    prediction = await replicate(`/predictions/${prediction.id as string}`);
  }
  if (prediction.status !== "succeeded")
    throw new Error(`Transcription ${String(prediction.status)}: ${String(prediction.error)}`);
  writeFileSync(cache, JSON.stringify(prediction.output, null, 2));
  return timedWords(prediction.output);
}

const fmt = (t: number) => `${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, "0")}`;

async function main() {
  const titles = process.argv.slice(2);
  if (!titles.length) throw new Error('Name the songs to try, e.g. run.ts "Sublime"');
  mkdirSync(OUT, { recursive: true });

  const supabase = createClient(env("VITE_SUPABASE_URL"), env("VITE_SUPABASE_PUBLISHABLE_KEY"), {
    auth: { persistSession: false },
  });
  const email = process.env.SEVEN_CHORDS_EMAIL ?? (await ask("Seven Chords email: "));
  const password = process.env.SEVEN_CHORDS_PASSWORD ?? (await ask("Password: ", true));
  const { error: signInError } = await supabase.auth.signInWithPassword({ email, password });
  if (signInError) throw new Error(`Couldn't sign in: ${signInError.message}`);

  const report: string[] = [
    "# Auto-sync experiment",
    "",
    `Model: ${MODEL}, language: ${LANGUAGE}`,
    "",
  ];
  for (const title of titles) {
    console.log(`\n${title}`);
    const { data: song, error } = await supabase
      .from("songs")
      .select("id, title, content, audio_path, audio_stems, audio_sync")
      .ilike("title", title)
      .limit(1)
      .maybeSingle();
    if (error || !song) {
      console.log(`  not found${error ? `: ${error.message}` : ""}`);
      continue;
    }
    const stems = (song.audio_stems ?? {}) as Record<string, string>;
    const path = stems.vocals || song.audio_path;
    if (!path) {
      console.log("  no recording or vocals part");
      continue;
    }
    const { data: signed, error: signError } = await supabase.storage
      .from("song-audio")
      .createSignedUrl(path, 60 * 60);
    if (signError || !signed) throw new Error(`Couldn't link the audio: ${signError?.message}`);

    const parsed = parseChordPro(song.content);
    const lyricLines: LyricLine[] = parsed.lines
      .flatMap((line, index) =>
        line.type === "lyrics"
          ? [
              {
                line: index,
                text: line.segments
                  .map((s) => s.text)
                  .join("")
                  .trim(),
              },
            ]
          : [],
      )
      .filter((l) => l.text);
    const cacheKey = createHash("sha1")
      .update(`${MODEL}|${LANGUAGE}|${path}`)
      .digest("hex")
      .slice(0, 12);
    const transcript = await transcribe(
      signed.signedUrl,
      `${song.id}-${cacheKey}`,
      lyricLines.map((l) => l.text).join("\n"),
    );
    console.log(
      `  ${transcript.length} timed words from the ${stems.vocals ? "vocals part" : "recording"}`,
    );

    const auto = align(lyricLines, transcript);
    const manual = (song.audio_sync ?? []) as Mark[];
    const result = score(auto, manual, new Set(lyricLines.map((l) => l.line)));
    writeFileSync(join(OUT, `${song.id}.marks.json`), JSON.stringify(auto, null, 2));

    const pct = (n: number) => (result.marks ? `${Math.round((100 * n) / result.marks)}%` : "–");
    const summary = [
      `## ${song.title}`,
      "",
      `Source: ${stems.vocals ? "vocals part" : "full recording"}; ${transcript.length} timed words; ${auto.length} automatic marks; ${manual.length} hand marks (${result.instrumental} on instrumental rows).`,
      "",
      `| Hand marks on lyrics | within 0.5 s | within 1 s | within 2 s | median error | automatic marks off by >2 s |`,
      `|---|---|---|---|---|---|`,
      `| ${result.marks} | ${pct(result.within05)} | ${pct(result.within1)} | ${pct(result.within2)} | ${result.medianError === null ? "–" : `${result.medianError.toFixed(2)} s`} | ${result.extra} |`,
      "",
      "| Line | Lyrics | Hand | Automatic |",
      "|---|---|---|---|",
      ...lyricLines.map((l) => {
        const hand = manual
          .filter((m) => m.line === l.line)
          .map((m) => fmt(m.t))
          .join(", ");
        const mine = auto
          .filter((m) => m.line === l.line)
          .map((m) => fmt(m.t))
          .join(", ");
        return `| ${l.line} | ${l.text.replace(/\|/g, "/")} | ${hand || "–"} | ${mine || "–"} |`;
      }),
      "",
    ];
    report.push(...summary);
    console.log(summary.slice(4, 7).join("\n"));
  }
  writeFileSync(join(OUT, "report.md"), report.join("\n"));
  console.log(`\nFull report: ${join(OUT, "report.md")}`);
}

main().catch((e: unknown) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
