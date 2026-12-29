import { describe, expect, test } from "bun:test";
import { readProblem } from "../webserver/public/js/core/problemtext";

// How the control panel takes a line of the server's log apart (problemtext.ts).
describe("a problem of the server's log", () => {
  test("a path in its heading is left to the cause, and paths begin at the project's src", () => {
    const path = "D:\\Projects\\Frostfire Forge\\src\\language-service\\python.exe";
    expect(readProblem(`Translator could not start (${path}): Error: ENOENT: no such file, uv_spawn '${path}'. Set up its Python environment.`)).toEqual({
      source: "", title: "Translator could not start",
      details: [
        { label: "", text: "ENOENT: no such file, uv_spawn 'src\\language-service\\python.exe'." },
        { label: "", text: "Set up its Python environment." },
      ],
      stack: [],
    });
    expect(readProblem("Could not open it (/srv/engine/src/a.json)").details).toEqual([{ label: "", text: "src/a.json" }]);
  });

  test("the part of the server it is of, and the calls, stand apart", () => {
    expect(readProblem("[CONTROL_PANEL] It could not be read: Error: gone\n    Error: gone\n    at read (file:///D:/x/src/a.ts:8:1)\n    at <anonymous> (/srv/src/b.ts:2:3)")).toEqual({
      source: "Control panel", title: "It could not be read", details: [{ label: "", text: "gone" }],
      stack: ["read (src/a.ts:8:1)", "<anonymous> (src/b.ts:2:3)"],
    });
    expect(readProblem("[Auctions] x failed: TypeError: y").details).toEqual([{ label: "", text: "TypeError: y" }]);
  });

  test("sentences are a line each, their labels told apart", () => {
    expect(readProblem("Event loop blocked 1 time(s) for up to 2009 ms; 257 samples in 30 s. Busiest: a (b/c.ts:66) 35%. Started by: d 4%. Heap 775 MB, RSS 1163 MB.")).toEqual({
      source: "", title: "Event loop blocked 1 time(s) for up to 2009 ms",
      details: [
        { label: "", text: "257 samples in 30 s." }, { label: "Busiest", text: "a (b/c.ts:66) 35%." },
        { label: "Started by", text: "d 4%." }, { label: "", text: "Heap 775 MB, RSS 1163 MB." },
      ],
      stack: [],
    });
  });

  test("a line that is all heading stays whole", () => {
    expect(readProblem("Item Helmet cannot be equipped in slot chest")).toEqual({ source: "", title: "Item Helmet cannot be equipped in slot chest", details: [], stack: [] });
    expect(readProblem("").title).toBe("");
  });
});
