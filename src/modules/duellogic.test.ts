import { describe, expect, test } from "bun:test";
import { countdownText, duelOutcome, duelResultText, duelStateOf, opponentName, shownName } from "../webserver/public/js/core/duellogic";

// What the duel UI says (webserver/public/js/core/duellogic.ts).

const countdown = { duelId: "duel_1", challengerId: "a", challengerUsername: "ann", acceptorId: "b", acceptorUsername: "bob", center: { x: 320, y: 480 }, radiusPx: 240, countdownSeconds: 5, avoidance: true };

describe("the duel as the client keeps it", () => {
  test("it is kept from the countdown on, with its ground and where its flag stands", () => {
    const duel = duelStateOf(countdown);
    expect(duel).toMatchObject({ duelId: "duel_1", center: { x: 320, y: 480 }, radiusPx: 240, avoidance: true });
    expect(duel.centerMarker).toBeUndefined();
  });

  test("the ground is taken as drawn unless the server says the avoidance rules are off", () => {
    expect(duelStateOf({ ...countdown, avoidance: undefined }).avoidance).toBe(true);
    expect(duelStateOf({ ...countdown, avoidance: false }).avoidance).toBe(false);
  });

  test("a marker image is kept only when one is named", () => {
    expect(duelStateOf({ ...countdown, centerMarker: "/img/flag.png" }).centerMarker).toBe("/img/flag.png");
    expect(duelStateOf({ ...countdown, centerMarker: "" }).centerMarker).toBeUndefined();
  });

  test("the opponent is the other one, named as names are shown", () => {
    const duel = duelStateOf(countdown);
    expect(opponentName(duel, "a")).toBe("Bob");
    expect(opponentName(duel, "b")).toBe("Ann");
    expect(shownName(undefined)).toBe("");
  });
});

describe("the countdown", () => {
  test("it shows the whole seconds left and ends on the word", () => {
    expect(countdownText(5)).toBe("5");
    expect(countdownText(4.2)).toBe("5");
    expect(countdownText(0.1)).toBe("1");
    expect(countdownText(0)).toBe("DUEL!");
    expect(countdownText(-1)).toBe("DUEL!");
  });
});

describe("how a duel ended", () => {
  test("who won it, who lost it, and when nobody did", () => {
    expect(duelOutcome({ winnerId: "a" }, "a")).toBe("won");
    expect(duelOutcome({ winnerId: "a" }, "b")).toBe("lost");
    expect(duelOutcome({ winnerId: null }, "a")).toBe("none");
    expect(duelOutcome({}, "a")).toBe("none");
  });

  test("a duel called off or drawn names no winner", () => {
    expect(duelResultText("cancelled", "none")).toBe("The duel was called off.");
    expect(duelResultText("no_action", "none")).toContain("draw");
    expect(duelResultText("disconnect", "none")).toContain("draw");
  });

  test("every reason the server gives has a line for the winner and one for the loser", () => {
    for (const reason of ["defeat", "forfeit", "left_radius", "no_action", "death", "disconnect"]) {
      const won = duelResultText(reason, "won"), lost = duelResultText(reason, "lost");
      expect(won.length).toBeGreaterThan(0);
      expect(lost.length).toBeGreaterThan(0);
      expect(won).not.toBe(lost);
    }
    // One this client does not know still says who won.
    expect(duelResultText("something_new", "won")).toBe("You won the duel!");
    expect(duelResultText("something_new", "lost")).toBe("You lost the duel.");
  });
});
