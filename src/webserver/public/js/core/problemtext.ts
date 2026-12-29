/** A line of the server's log taken apart, so what happened can be read before why and where. */
export interface ProblemText {
  /** The part of the server it came from, where the line names one: "[Auctions] ...". */
  source: string;
  /** What happened, in a few words. */
  title: string;
  /** Why, a sentence to a line. Of "Busiest: a, b" the label is "Busiest". */
  details: Array<{ label: string; text: string }>;
  /** The calls it came through, if the line has them. */
  stack: string[];
}

/** Paths from the project's own folder on: the way to that folder is the same in every line. */
const shortPaths = (text: string): string => text.replace(/(?:file:\/{2,3})?(?:\b[A-Za-z]:|(?<=[\s'"(]|^))[\\/](?:[^\s'"():*?<>|\\/]+(?: [^\s'"():*?<>|\\/]+)*[\\/])*?(?=src[\\/])/g, "");

/** Where the first few words end: the first colon, semicolon or full stop with a space after it, outside of brackets. */
function titleEnd(text: string): number {
  let depth = 0;
  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (char === "(") depth++;
    else if (char === ")") depth = Math.max(0, depth - 1);
    else if (depth === 0 && i > 0 && (char === ":" || char === ";" || char === ".") && text[i + 1] === " ") return i;
  }
  return -1;
}

const named = (source: string): string => {
  const words = source.replaceAll("_", " ").trim();
  return words === words.toUpperCase() ? words.charAt(0) + words.slice(1).toLowerCase() : words;
};

export function readProblem(message: string): ProblemText {
  const [first = "", ...rest] = shortPaths(message).split("\n").map((line) => line.trim()).filter(Boolean);
  const from = /^\[([^\]]{1,40})\]\s*/.exec(first);
  const text = from ? first.slice(from[0].length) : first;
  const end = titleEnd(text);
  let title = end < 0 ? text : text.slice(0, end);
  let why = end < 0 ? "" : text.slice(end + 1).trim();
  // A path in brackets is no part of what happened. It is told below, unless it is there already.
  title = title.replace(/\s*\(([^()]*[\\/][^()]*)\)/g, (_, path: string) => {
    if (!why.includes(path)) why = why ? `${why} ${path}` : path;
    return "";
  });
  why = why.replace(/^(?:Error: )+/, "");

  const isCall = (line: string) => line.startsWith("at ");
  // (the log's stack begins with the error's own words again)
  const more = rest.filter((line) => !isCall(line) && !why.includes(line.replace(/^(?:Error: )+/, "")));
  const details = [...why.split(/(?<=[.;]) (?=[A-Z0-9])/), ...more].filter(Boolean).map((sentence) => {
    const label = /^([A-Z][a-z]+(?: [a-z]+)?): (?=.)/.exec(sentence);
    return label ? { label: label[1], text: sentence.slice(label[0].length) } : { label: "", text: sentence };
  });
  return { source: from ? named(from[1]) : "", title: title.trim(), details, stack: rest.filter(isCall).map((line) => line.slice(3)) };
}
