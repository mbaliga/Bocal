/** A plain word for the mic level, so the tuner's meter needs no decibel scale. */
export function micLevelWord(dbfs: number): string {
  if (dbfs <= -55) return "Silent";
  if (dbfs <= -40) return "Quiet";
  if (dbfs <= -12) return "Good";
  return "Loud";
}
