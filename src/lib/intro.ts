/** The instrument that starts a song alone; empty when the whole band starts. */
export type Intro = "" | "acoustic" | "electric" | "keys" | "bass" | "drums" | "vocals";

/** In the order the editor offers them. `short` fits a list row. */
export const INTROS: { id: Exclude<Intro, "">; name: string; short: string }[] = [
  { id: "acoustic", name: "Acoustic guitar", short: "Acoustic" },
  { id: "electric", name: "Electric guitar", short: "Electric" },
  { id: "keys", name: "Keys", short: "Keys" },
  { id: "bass", name: "Bass", short: "Bass" },
  { id: "drums", name: "Drums", short: "Drums" },
  { id: "vocals", name: "Vocals", short: "Vocals" },
];

export function introFor(id: string | undefined) {
  return INTROS.find((intro) => intro.id === id);
}
