---
title: Duels
description: How the 1v1 duel system works, its game settings, damage clamping, interference blocking, plugin events, and the client-side UI.
order: 160
---

A duel is a 1v1 fight between two players that ends when one reaches 1 HP. The loser does not die. Outside players, creatures and heals cannot interfere. Configurable rules enforce a duel radius and an inactivity forfeit.

## Flow

1. Player A right-clicks Player B and chooses **Request Duel**.
2. Player B sees an invitation popup and clicks **Accept** or **Decline**.
3. Both players see a countdown overlay (default 5 seconds).
4. The duel begins. Damage between the two is clamped so the loser stops at 1 HP.
5. The duel ends. A result banner tells each player whether they won or lost, and why.

## State machine

```text
Request → Countdown → Active → Ended
```

The server ticks the duel state at 500 ms intervals. During **countdown**, no damage passes. During **active**, every damage path runs through the duel filter. When the duel ends (by defeat, forfeit, leaving the radius, inactivity, or disconnect), both players are told, cross-duelist DoTs are cleaned up, and the duel is removed.

## Game settings

All settings are under the **Duels** section of the [Game Settings](#/tools/game-settings) editor.

| Setting | Default | Range | Description |
|---------|---------|-------|-------------|
| `duelCountdownSeconds` | 5 | 1–30 | Countdown before the duel begins |
| `duelAllowInWorld` | 1 (yes) | 0–1 | Allow duels on open world maps |
| `duelAllowInTown` | 1 (yes) | 0–1 | Allow duels in no-PvP zones |
| `duelAllowInDungeon` | 0 (no) | 0–1 | Allow duels in dungeon instances |
| `duelAvoidanceEnabled` | 1 (on) | 0–1 | Enable the radius and inactivity rules |
| `duelRadiusTiles` | 15 | 5–100 | Max tiles from the duel's centre |
| `duelInactivitySeconds` | 30 | 0–300 | Seconds without offensive action before forfeit (0 = off) |

Changes apply from the next duel, not to one already running.

## Damage clamping

Every damage application site calls `duelDamageFilter` before subtracting from health:

- **Between duelists**: damage is clamped so health cannot drop below 1. When it would, the duel ends with reason `defeat`.
- **Outsider → duelist**: damage is blocked (returned as 0).
- **Duelist → outsider**: also blocked, keeping duelists focused.
- **No duel**: the filter is a no-op passthrough.

The filter is wired into direct spells (`combat.ts`), AoE splash (`spellhits.ts`), DoT ticks (`dots.ts`) and ground AoE zones (`groundaoe.ts`).

## Interference blocking

| Source | Rule |
|--------|------|
| Other players' damage | Blocked by the damage filter |
| Other players' heals | Blocked by `duelHealFilter` (self-heals allowed) |
| Creatures | `damagePlayer` and `dazePlayer` return early for duelists |
| PvP zone checks | Duelists bypass no-PvP restrictions in `canAttack()` |

## Packets

| Packet | Direction | Payload |
|--------|-----------|---------|
| `DUEL_COUNTDOWN` | Server → Client | `duelId`, both player IDs/names, `center`, `radiusPx`, `countdownSeconds` |
| `DUEL_STARTED` | Server → Client | `duelId` |
| `DUEL_ENDED` | Server → Client | `duelId`, `winnerId`, `loserId`, winner/loser usernames, `reason` |
| `DUEL_REQUEST` | Client → Server | target player `id` |
| `DUEL_FORFEIT` | Client → Server | (no data) |

## Plugin events

Two events are emitted on the [event bus](#/engine/listener-events):

### `DUEL_STARTED`

```typescript
listener.on(Events.DUEL_STARTED, (event) => {
  // event.duelId: string
  // event.challenger: Player
  // event.acceptor: Player
  // event.map: string
  // event.center: { x: number; y: number }
});
```

### `DUEL_ENDED`

```typescript
listener.on(Events.DUEL_ENDED, (event) => {
  // event.duelId: string
  // event.winner: Player
  // event.loser: Player
  // event.reason: "defeat" | "left_radius" | "no_action" | "disconnect" | "cancelled"
});
```

## End reasons

| Reason | Meaning |
|--------|---------|
| `defeat` | The opponent was reduced to 1 HP |
| `left_radius` | A duelist moved outside the radius or changed maps |
| `no_action` | No offensive action within the inactivity timeout |
| `disconnect` | A duelist disconnected or logged out |
| `cancelled` | A duelist forfeited (during countdown or active) |

## Request validation

A request is refused when either player is dead, a ghost, in a cutscene, in a trade, a guest, already in a duel, in a handoff, on a different map, or in a location where duels are not allowed.

## Client UI

- **Context menu**: "Request Duel" appears on right-click (hidden when you are in a duel, the target is dead, or the target is a ghost).
- **Invitation popup**: the challenged player sees "Duel Challenge" with Accept / Decline.
- **Countdown overlay**: the number counts down on screen and ends with "DUEL!".
- **Result banner**: "You won/lost!" with the reason, fading after four seconds.
- **Canvas overlay**: `drawDuelOverlay` is exported from `duel.ts` and draws the radius circle and centre marker when wired into the render loop.
