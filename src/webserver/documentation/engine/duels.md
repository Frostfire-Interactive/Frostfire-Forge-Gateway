---
title: Duels
description: How the 1v1 duel system works, its game settings, what a duel keeps out, how one ends, its plugin events, and the client-side UI.
order: 160
---

A duel is a fight between two players that ends when one of them reaches 1 health. The loser does not die. Nobody else has a part in it: other players can neither harm nor heal the two, and the two cannot harm anyone else. Optional avoidance rules end the duel for a player who leaves its ground or does not fight.

## Flow

1. Player A right-clicks Player B and chooses **Request Duel**.
2. Player B sees an invitation popup and clicks **Accept** or **Decline**.
3. Both see a countdown (5 seconds by default). The duel's ground and the flag at its center are drawn from this moment. Nothing harmful passes between the two yet.
4. The duel begins. The two fight as enemies, wherever they stand and whether or not they share a party.
5. The duel ends. A banner tells each player how it ended for them.

```text
Request → Countdown → Active → Ended
```

## Game settings

All settings are in the **Duels** section of the [Game Settings](#/tools/game-settings) editor. Each applies from the next duel or the next request, never to a duel already made.

| Setting | Default | Range | What it does |
|---------|---------|-------|--------------|
| `duelCountdownSeconds` | 5 | 1–30 | How long the countdown lasts |
| `duelAllowInWorld` | 1 (yes) | 0–1 | Allow duels in the open world: where PvP is allowed, outside dungeons |
| `duelAllowInTown` | 1 (yes) | 0–1 | Allow duels in towns: no-PvP areas, outside dungeons |
| `duelAllowInDungeon` | 0 (no) | 0–1 | Allow duels inside dungeon instances |
| `duelAvoidanceEnabled` | 1 (on) | 0–1 | Turn the two avoidance rules (radius and inactivity) on or off |
| `duelRadiusTiles` | 15 | 5–100 | How far from the center a duelist may go, and how far apart two players may stand to begin a duel |
| `duelInactivitySeconds` | 30 | 0–300 | How long a duelist may go without attacking the other. 0 turns this rule off |
| `duelCenterMarker` | `flag` | text | `flag` draws the built-in flag. Anything else is the path of an image drawn at the center instead |

Each of the two players stands in one of three kinds of place, and the setting for that kind decides. A request is refused if either player's place does not allow duels.

## Requesting a duel

A request is refused, with a message to the player who asked, when either player:

- is a guest, dead, a ghost, held in a cutscene, trading, already in a duel, or being moved to another server node
- is in combat. A duel keeps everyone else out, so one begun in the middle of a fight would be a way out of that fight
- is on a different map, on a different layer of the map, or further away than `duelRadiusTiles`
- stands in a kind of place where duels are not allowed

The same checks run again when the request is accepted, for both players: a fight that began after the challenge was sent keeps it from being accepted. The two may be played on different server nodes (see [Across server nodes](#across-server-nodes)). Requests are rate-limited like trade requests. The request uses the engine's invitation path (`INVITATION` and `INVITATION_RESPONSE` with the action `DUEL_REQUEST`).

## What a duel lets through

Every hit on a player passes through `takeHit` in `systems/hits.ts`, which asks `systems/duels.ts` two questions: must this hit not land at all (`duelShields`), and how much may health lose (`duelClamp`). Casts are refused earlier, before mana, a cooldown or a shield is spent (`duelCastRefusal`).

| From | To | During the countdown | Once the duel has begun |
|------|----|----------------------|-------------------------|
| Duelist | Their opponent | Nothing harmful lands. Harmful area casts are refused too | Lands, but never takes the last point of health |
| Duelist | Anyone else | Nothing harmful lands | Nothing harmful lands |
| Anyone else | Duelist | Neither harm nor healing lands | Neither harm nor healing lands |
| Duelist | Themselves | Allowed | Allowed |
| A creature of the world | Duelist | Lands as usual | Lands as usual |
| A minion | Anyone | Counts as its owner's | Counts as its owner's |
| Anyone | A minion | As its owner may be harmed | As its owner may be harmed |

What a spell would leave on its target (a stun, a slow, damage over time) follows the same table: `applySpellEffects` in `systems/spelleffects.ts` asks `duelShields` before it puts anything on a player. A cast is also asked again when it lands, because a duel can begin or end while a spell is being cast or is in the air.

Between the two of a running duel:

- The hit that would take the last point of health is cut to leave 1, and the duel ends for whoever dealt it. This holds for direct hits, area hits, damage over time, ground areas, and damage that is passed on, reflected or put off.
- No-PvP areas and `PVP=false` do not apply. Single-target spells, areas and ground areas all reach the opponent, and Tab can target them.
- Sharing a party does not stop them fighting. A party heal does not reach the opponent.

The hit that decides the duel is the last thing that passes between the two. From that hit on the duel is marked as decided, and `duelShields` keeps out everything harmful between them, although the duel is only taken apart a moment later. So the damage over time, stun or slow that the finishing spell carries is not put on the loser. The handlers for these wait for the names of their particles before they store anything, so each asks `duelShields` again after that wait.

When a duel that was fought ends, what the two left on each other goes with it:

- damage over time, stuns, slows and harmful ground areas
- harmful stat changes, such as an armor reduction
- damage put off: the parts still owed of each other's hits are not paid
- what ties one to the other (`systems/ties.ts`): damage held back to land later, damage owed, a link that passes damage on, a doll, and the other marks one player holds on the other. Left in place, they would hurt the loser at 1 health after the 3 seconds below
- the targets of their minions: a minion that attacks the other duelist, or one of their minions, lets go, and an order given against them ends. A minion keeps a target until it is out of reach, so without this the winner's minions would attack the loser again once the 3 seconds are over

All of this is done by `endDuelLeftovers` in `systems/duels.ts`, which runs the `onDuelOver` hooks and can be called more than once.

A player who leaves the game in the middle of a duel is saved with what is on them. The server ends their duel first (`leaveDuel` in `socket/server.ts`, at a disconnect and at a kick), so the opponent's effects are gone before the save and do not come back at the next login.

For 3 seconds afterwards they cannot harm each other, and a spell already in the air leaves nothing on its target. Together this means the player left at 1 health is not killed by anything from the duel.

Only what the opponent caused is removed. A debuff from a creature or another player, and damage put off from a hit before the duel, stay: a duel is not a way to get rid of them. To tell the two apart, each of these records who caused it: stuns and slows (`by`), stat changes (`ModifierChange.by` in `systems/modifiers.ts`) and the parts of put-off damage (`Part.by` in `systems/aftermath.ts`). Stat changes and put-off damage did not record this before duels, because a modifier is kept per spell and a debt was one sum for all hits.

A creature of the world can kill a duelist. That ends the duel with the reason `death`.

## How a duel ends

| Reason | Meaning | Winner |
|--------|---------|--------|
| `defeat` | One player was brought to 1 health | The other |
| `forfeit` | One player gave up | The other |
| `left_radius` | One player left the duel's ground, the map, or the layer of the map | The other |
| `no_action` | One player did not attack in time | The other. Nobody, when neither attacked, on one server node or two |
| `death` | One player died of something that was not the duel | The other |
| `disconnect` | One player left the game | The other |
| `cancelled` | The duel ended during its countdown, for any of the reasons above. Or staff took one of the two away, at any time | Nobody |

Leaving the ground and not attacking only end a duel while `duelAvoidanceEnabled` is on. Dying, leaving the map or its layer, and leaving the game always end it.

Nobody but the two decides a duel, so a duelist is not taken off its ground by somebody else:

- **Layers.** Duelists are not moved between layers while their duel lasts. Joining a party's layer, the emptying of overflow layers, and the move to a lower layer when a player crosses a block border all wait until it is over.
- **Summoning stones.** A player in a duel cannot be summoned. The players at the stone are told "*Name* is in a duel.", when they ask and again when the summon is accepted. Left alone, the summon would move its target off the ground and they would lose.
- **Staff.** An admin's summon or teleport is never refused. It calls the duel off first (`cancelDuel`), with the reason `cancelled` and no winner, so the player who was taken away does not lose and their opponent is not handed a win. The same holds for an admin in a duel who teleports or warps away, for a move made in the Player Editor, and for the map editor moving an admin to a map they have just made.

The check that ends a duel when its two are on different layers (`left_radius`) stays as a safeguard: nothing in the engine should reach it now, but a duel whose players can no longer reach each other must not be left hanging.

An attack counts against inactivity whether or not it lands: a spell that is dodged, missed or fully absorbed still counts. An attack on the opponent's minion counts as well, so a player who fights the minion first is not out for not fighting.

When both players are out at the same moment, nobody wins.

## Packets

| Packet | Direction | Payload |
|--------|-----------|---------|
| `DUEL_REQUEST` | Client → Server | `id`: the player to challenge |
| `DUEL_FORFEIT` | Client → Server | none. Calls the duel off during the countdown; gives it up once it has begun |
| `DUEL_COUNTDOWN` | Server → Client | `duelId`, `challengerId`, `challengerUsername`, `acceptorId`, `acceptorUsername`, `center`, `radiusPx`, `countdownSeconds`, `avoidance`, `centerMarker` (only when an image is set), `resumed` (only when a server node tells a player again of a duel they were already in) |
| `DUEL_STARTED` | Server → Client | `duelId`, `resumed` (as above) |
| `DUEL_ENDED` | Server → Client | `duelId`, `reason`, `winnerId`, `loserId`, `winnerUsername`, `loserUsername`. The last four are `null` when nobody won. `resumed` is set when the duel ended while the player was between two server nodes |

Both client-to-server types are listed in `packetTypes` in `socket/types.ts`. The engine closes the connection of a client that sends a type that is not listed there.

## Plugin events

Two events are emitted on the [event bus](#/engine/listener-events).

```typescript
listener.on(Events.DUEL_STARTED, (event) => {
  // event.duelId: string
  // event.time: number                 when the fight began, ms since the epoch
  // event.players: [Player, Player]    who challenged, then who accepted
  // event.challenger, event.acceptor: Player
  // event.map: string
  // event.center: { x: number; y: number }
  // event.radius: number               px
});

listener.on(Events.DUEL_ENDED, (event) => {
  // event.duelId: string
  // event.time: number                 when it ended, ms since the epoch
  // event.reason: "defeat" | "forfeit" | "left_radius" | "no_action" | "death" | "disconnect" | "cancelled"
  // event.players: [Player, Player]
  // event.winner: Player | null        null when nobody won
  // event.loser: Player | null
});
```

`DUEL_STARTED` is emitted when the countdown is over, not when the request is accepted. A duel called off during its countdown emits `DUEL_ENDED` with the reason `cancelled` and no `DUEL_STARTED` before it. One called off by staff after it began emits `cancelled` too, so a plugin that needs to tell the two apart can go by whether it saw `DUEL_STARTED` for that `duelId`.

A player who has left the game is given as `{ id, username }` rather than a live player object. So is a duelist who is played on another server node.

With more than one server node, each event is emitted once, on one node: `DUEL_STARTED` on the node of the player who challenged, `DUEL_ENDED` on the node that ended the duel. A plugin that must hear of every duel has to run on every node, as for other events. If the challenger is being handed to another node at the very moment the countdown ends, `DUEL_STARTED` can be missed; `DUEL_ENDED` is not affected.

## Client UI

| Part | File | What it does |
|------|------|--------------|
| Context menu | `actions.ts` | **Request Duel** on another player. Hidden from the moment a duel of yours counts down until it is over, and on dead players |
| Invitation | `invites.ts` | The **Duel Challenge** popup with Accept and Decline |
| Countdown | `duel.ts` | The opponent's name and the seconds left, ending on "DUEL!" |
| Ground and flag | `duel.ts`, called from `renderer.ts` | From the start of the countdown: the lit circle with a pulsing edge (only while the avoidance rules are on) and the flag, or the configured image, at the center |
| Give-up button | `duel.ts` | **Call off duel** during the countdown, **Give up duel** once it has begun. Sends `DUEL_FORFEIT` |
| Result banner | `duel.ts` | Won, lost, or a neutral banner when nobody won. Fades after four seconds |

The wording of the banner and the countdown is in `duellogic.ts`, which has no page code in it and is covered by `src/modules/duellogic.test.ts`.

## Across server nodes

With clustering on, the two of a duel can be played on different server nodes: they stand near a border between nodes, or one of them walks across it during the duel. Each node that holds one of the two holds a copy of the duel, and both copies have the same id.

| Step | What happens |
|------|--------------|
| Challenge | Made and checked on the challenger's node, which keeps it. The invitation is delivered to the other node |
| Answer | The acceptor's node checks its own player and the place, names the duel's id, and asks the challenger's node (`duel-answer`). That node checks again, makes the duel and answers with its record. The acceptor's node makes its copy from the record. If no answer comes, the duel is called off on both |
| Fight | A hit travels to the target's node as any hit between nodes does. That node knows the caster as the opponent from its copy, so the same rules hold as on one node, no-PvP areas included |
| Judging | Each node judges only the duelist it holds: 1 health, leaving the ground, not attacking, dying, leaving the game. Before it ends a duel because its own duelist did not attack, it asks the other node how long theirs has not (`duel-idle`): if neither did, nobody wins |
| Ground areas | A duelist's harmful area reaches an opponent on another node in a town or in the same party, as it does on one node |
| End | The node that finds the duel over writes how it ended to the shared store. The first to write decides; a node that comes second takes what stands. The deciding node tells the other node (`duel-over`). Every few seconds each node also looks in the store, so an end is found even if that message is lost |
| Handoff | A duelist who is handed to another node stays in the duel. The node they leave does not judge them during the handoff, and sends the duel's record along with the player's effects and cooldowns. The node they arrive at makes its copy the moment the player is in its cache, before anything is waited for, so there is no time in which a hit from the opponent is a hit outside a duel. Once the player is placed it reads how the duel stands in the store and tells the client of it again (`resumed`). The client keeps the duel on the screen meanwhile. If the duel ended during the handoff, the new node ends its copy the same way, says how, and takes off the effects of the opponent that came along |
| A player who is gone | Every few seconds a node asks the node of the other duelist whether the player of that name is still in this duel (`duel-held`). Nobody of that name online, or one who is not in the duel, counts as gone when it is found twice running, and the duel ends as `disconnect`. A player who logs in anew has a new id and is in no duel: their login also ends a duel of theirs that still stands, and tells the opponent's node at once |

The copies live in `systems/duels.ts`; what both nodes read is in `cluster/duelbook.ts` (the duel under each player's name, and how it ended under its id); the messages between nodes are in `socket/receiver.ts`. On one node none of this runs: a duel ends at once, as before. With more than one node, the end of a duel waits for the store's answer, a few milliseconds. Until it comes, the duel counts as decided and nothing harmful passes between the two.

## Limits

- **Minions across nodes.** A minion cannot attack a player who is played on another server node, in a duel or outside one. A duelist whose opponent is on another node fights with their own spells.
- **Clocks.** The moment a duel begins is one point in time for both nodes, read on each node's own clock. Nodes whose clocks differ begin it that much apart.
- **A node that fails.** When the node of one duelist fails, the other node finds the player gone at two looks running, about six seconds, and ends the duel as `disconnect`. Sooner if the player logs in again. If the other node cannot be asked, a duelist is never taken for gone: the duel goes on until it ends another way.
- **After a reconnect.** A duel does not outlast a lost connection. The client takes the duel off the screen when its connection closes and when it logs in anew, without a result banner: the `DUEL_ENDED` that named the result went to the connection that was lost.
- **Moves the player makes.** A duelist who uses a hearth item, walks through a warp or is teleported by a plugin has left the ground, and loses with `left_radius`.

## Tests

`src/tests/duels.test.ts` in the engine covers the settings, who may be challenged, the life of a duel, what lands between the two, what is kept out, what a spell leaves on a duelist, minions, layers, and every way a duel ends. `src/tests/duels-across.test.ts` covers duels between two server nodes: the shared record, the copies, who judges whom, how the end is settled (not attacking included), the answer to a challenge, a duelist who arrives by handoff or logs in again, and what is saved of a player who leaves. `src/tests/cluster-playerhits-receiver.test.ts` covers a hit from another node on a duelist.

## Ideas for later

- **Rules a challenger picks.** No healing, no consumables, best of three.
- **A stake.** Each side puts up currency or an item, held as a trade holds it, and the winner takes both.
- **Arenas.** A named place duels are sent to, with its own ground, in place of the open world.
- **Spectators.** Tell players nearby that a duel is about to begin, and show them its ground and result.
- **Records.** Wins and losses per player, an achievement criterion, a ladder.
