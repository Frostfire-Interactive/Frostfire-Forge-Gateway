/** What a cast bar says is cast: a spell's id ("frost_bolt") in words, a recipe's name as it was written. */
export function castName(cast: string): string {
  return cast.split("_").map((word) => word.charAt(0).toUpperCase() + word.slice(1)).join(" ");
}
