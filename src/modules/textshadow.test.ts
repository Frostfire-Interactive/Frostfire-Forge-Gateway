import { describe, expect, test } from "bun:test";
import { drawTextRight, rewriteRules, safariText, textShadowCss } from "../webserver/public/js/core/textshadow.ts";

const read = async (path: string) => (await Bun.file(new URL(`../webserver/public/${path}`, import.meta.url)).text()).replace(/\r/g, "");

describe("text shadows in Safari", () => {
  test("a soft shadow becomes one without a blur, fainter the softer it was, as written or as a browser writes it", () => {
    expect(safariText("1px 1px 2px rgba(0, 0, 0, 0.8)")).toEqual({ shadow: "1px 1px 0 rgba(0, 0, 0, 0.471)", line: 0, color: "transparent" });
    expect(safariText("rgba(0, 0, 0, 0.8) 1px 1px 2px")).toEqual(safariText("1px 1px 2px rgba(0,0,0,0.8)")!);
    expect(safariText("2px 2px 4px #000")!.shadow).toBe("1px 1px 0 rgba(0, 0, 0, 0.417)");
  });

  test("shadows on every side become a line round the letters", () => {
    const outline = "-1px -1px 0 rgba(0, 0, 0, 0.9), 1px -1px 0 rgba(0, 0, 0, 0.9), -1px 1px 0 rgba(0, 0, 0, 0.7), 1px 1px 0 rgba(0, 0, 0, 0.7)";
    expect(safariText(outline)).toEqual({ shadow: "none", line: 2, color: "rgba(0, 0, 0, 0.9)" });
    expect(safariText("rgb(0, 0, 0) 0px 0px 3px, rgb(0, 0, 0) 0px 1px 2px")).toEqual({ shadow: "none", line: 1.5, color: "rgba(0, 0, 0, 0.8)" });
  });

  test("what Safari draws right, and what cannot be read, is left alone", () => {
    for (const value of ["none", "inherit", "0 1px 0 rgba(255, 240, 210, 0.6)", "2px 2px 0 #2a170a", "var(--outline)", "0.1em 0.1em 2px #000"]) expect(safariText(value)).toBeNull();
  });

  test("a line ends where the shadow it stands for would: at a rule with none", () => {
    const rule = (value: string, priority = "") => {
      const set: Record<string, string> = { "text-shadow": value };
      return { set, style: { getPropertyValue: (k: string) => set[k] ?? "", getPropertyPriority: () => priority, setProperty: (k: string, v: string, p: string) => { set[k] = v + (p ? ` !${p}` : ""); } } };
    };
    const round = rule("0 0 2px #000, 0 0 1px #000", "important"), none = rule("none"), soft = rule("1px 1px 2px #000"), other = rule("");
    rewriteRules([round, { cssRules: [none, soft] }, other]);
    expect(round.set).toEqual({ "text-shadow": "none !important", "-webkit-text-stroke": "1.5px rgba(0, 0, 0, 0.8) !important", "paint-order": "stroke fill !important" });
    expect(none.set["-webkit-text-stroke"]).toBe("0px transparent");
    expect(soft.set["-webkit-text-stroke"]).toBe("0px transparent");
    expect(other.set).toEqual({ "text-shadow": "" });
  });

  test("every shadow in the game's stylesheet is one that Safari is given right, and no window has rules of its own for an iPhone", async () => {
    const css = (await read("css/game.css")).replace(/\/\*[\s\S]*?\*\//g, "");
    const left = [...css.matchAll(/[;{\s]text-shadow:([^;}]+)/g)].map((m) => m[1]!.replace("!important", "").replace(/\s+/g, " ").trim())
      .filter((value) => !/^(none|inherit)$/.test(value) && !safariText(value) && !/^\S+ \S+ 0(px)? /.test(value));
    expect(left).toEqual([]);
    expect(css).not.toMatch(/ios-device[^{}]*\{[^{}]*text-shadow/);
  });

  test("on a canvas the shadow is drawn first and by itself, and the text over it without one", () => {
    const drawn: any[] = [], states: any[] = [];
    const pen: any = {
      shadowBlur: 2, shadowOffsetX: 1, shadowOffsetY: 1, shadowColor: "black", fillStyle: "white", strokeStyle: "red", globalAlpha: 1, lineWidth: 1, lineJoin: "miter", at: { a: 2, b: 0, c: 0, d: 2, e: 5, f: 5 },
      getTransform() { return this.at; }, setTransform(a: number, b: number, c: number, d: number, e: number, f: number) { this.at = { a, b, c, d, e, f }; },
      save() { const { save, restore, getTransform, setTransform, ...state } = this; states.push(state); }, restore() { Object.assign(this, states.pop()); },
    };
    const draw = (stroked: boolean) => drawn.push({ stroked, fill: pen.fillStyle, shadow: pen.shadowColor, x: pen.at.e, wide: pen.lineWidth });
    drawTextRight(pen, draw, false);
    expect(drawn).toEqual([{ stroked: false, fill: "black", shadow: "transparent", x: 6, wide: 1 }, { stroked: false, fill: "white", shadow: "transparent", x: 5, wide: 1 }]);
    expect([pen.shadowColor, pen.fillStyle, pen.globalAlpha, pen.at.e]).toEqual(["black", "white", 1, 5]);
    drawn.length = 0;
    pen.shadowOffsetX = pen.shadowOffsetY = 0;
    drawTextRight(pen, draw, false);
    expect(drawn.map((d) => [d.stroked, d.fill, d.wide])).toEqual([[true, "black", 1], [false, "white", 1]]);
  });

  test("other browsers are given what is written", () => {
    expect(textShadowCss("1px 1px 2px #000", false)).toBe("text-shadow:1px 1px 2px #000;");
    expect(textShadowCss("1px 1px 2px #000, -1px -1px 2px #000", true)).toBe("text-shadow:none;-webkit-text-stroke:1.5px rgba(0, 0, 0, 0.8);paint-order:stroke fill;");
  });
});
