/** A fret as guitarists say it: 1st, 2nd, 3rd, 4th… */
export function ordinalFret(n: number): string {
  const suffix = n === 1 ? "st" : n === 2 ? "nd" : n === 3 ? "rd" : "th";
  return `${n}${suffix}`;
}
