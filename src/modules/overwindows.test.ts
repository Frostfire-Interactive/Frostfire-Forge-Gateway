import { expect, test } from "bun:test";
import { onWindows } from "../webserver/public/js/core/overwindows";

const node = (...names: string[]) => ({ classList: { contains: (name: string) => names.includes(name) } });
const event = (...path: unknown[]) => ({ composedPath: () => path }) as unknown as Event;

test("a click on a window is not a click on the world, even when the window has replaced what was clicked", () => {
  // (the path is of the moment of the click: the button's window is in it, though the button is not in the page anymore)
  expect(onWindows(event(node("craft-button"), node("profession-about"), node("ui"), node(), {}, {}))).toBe(true);
  expect(onWindows(event(node("ui")))).toBe(true);
});

test("a click on the game itself is one on the world", () => {
  expect(onWindows(event(node(), node(), node("uikit"), {}, {}))).toBe(false);
});
