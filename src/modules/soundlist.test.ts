import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const bridge = readFileSync(join(import.meta.dir, "../webserver/public/js/core/tileeditorbridge.ts"), "utf8").replace(/\r\n/g, "\n");

function method(name: string): string {
  const at = bridge.indexOf(`\n  private ${name}(`) >= 0 ? bridge.indexOf(`\n  private ${name}(`) : bridge.indexOf(`\n  private async ${name}(`);
  return bridge.slice(at, bridge.indexOf("\n  }\n", at));
}

describe("the tile editor's list of audio files", () => {
  test("is asked for when the Snow tab opens, as when the Sounds tab does", () => {
    // Only the Sounds tab asked: the snow footstep picker, clicked on the Snow tab, always found it still being listed.
    expect(bridge).toContain('if (view === "sounds" || view === "snow") void this.loadAudio();');
  });

  test("a load under way is the one waited for, not a second one", () => {
    const load = method("loadAudio");
    expect(load).toContain("if (this.audioLoad) return this.audioLoad;");
    expect(load).toContain("Promise<void>");
  });

  for (const picker of ["chooseSound", "chooseSnowFootstep"]) {
    test(`${picker} waits for the list and then opens, instead of asking to try again`, () => {
      const body = method(picker);
      expect(body).toContain(`void this.loadAudio().then(() => (this.audioState === "loaded" ? this.${picker}() : toast(AUDIO_UNLISTED, "error")));`);
      expect(body).not.toContain("still being listed");
    });
  }
});
