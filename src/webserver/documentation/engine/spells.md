---
title: Spells
description: The full spell reference, covering every spells table field, the effects JSON, every effect type, how a cast runs on the server, and how to add a spell.
order: 100
---

Spells are data. Each one is a row of the `spells` table, loaded into the asset cache at startup, and its `effects` column is a JSON array that says what the spell does when it lands. This page documents every field and effect type, walks through a cast step by step, and shows how to add a spell with SQL or from a plugin.

To edit spells with a form instead, see the [Spell Editor](#/tools/spell-editor). For the player's view of combat see [Combat and Spells](#/player-guide/combat-and-spells).

## The spells table

```sql title="src/utility/database_setup.ts"
CREATE TABLE IF NOT EXISTS spells (
  id INT NOT NULL AUTO_INCREMENT PRIMARY KEY UNIQUE,
  name VARCHAR(255) NOT NULL,
  damage INT NULL DEFAULT 0,
  mana INT NULL DEFAULT 0,
  `range` INT NULL DEFAULT 0,
  type VARCHAR(255) NULL DEFAULT 'cast',
  cast_time DOUBLE NULL DEFAULT 0,
  cooldown INT NULL DEFAULT 0,
  can_move INT NULL DEFAULT 0,
  description VARCHAR(255) NULL,
  icon VARCHAR(255) NULL DEFAULT NULL,
  effects TEXT NULL DEFAULT NULL,
  particles VARCHAR(500) NULL DEFAULT NULL,
  aoe_radius INT NULL DEFAULT NULL,
  ground_aoe TINYINT(1) NULL DEFAULT 0,
  ground_duration INT NULL DEFAULT 0,
  is_thrown TINYINT(1) NULL DEFAULT 0,
  charge_distance INT NULL DEFAULT 0,
  teleport_behind TINYINT(1) NULL DEFAULT 0,
  replaces VARCHAR(255) NULL DEFAULT NULL,
  player_strength INT NULL DEFAULT 100
);
```

### Spell fields

| Field | Type | Meaning |
|-------|------|---------|
| `id` | number | Row id. Cooldowns are tracked by this id, and a spell without one cannot be cast |
| `name` | string | The spell's identifier. Hotbars, `learned_spells` and creature abilities refer to a spell by name |
| `damage` | number | Base amount. Positive deals damage, negative heals, `0` makes an effect-only spell |
| `mana` | number | Cost as a percentage of the caster's base stamina (`stats.max_stamina`, the value from level alone) |
| `range` | number | Longest cast distance in pixels. `0` is read as 100 |
| `type` | string | Category label. Nothing in the engine reads it. The seeded spells and the editor use `spell` |
| `cast_time` | number | Cast bar length in seconds, fractions allowed. `0` is instant |
| `cooldown` | number | Seconds before the spell can be cast again, counted from the start of the cast |
| `can_move` | number | `1` lets the caster walk while casting. `0` means moving cancels the cast |
| `description` | string | Tooltip text, up to 255 characters |
| `icon` | string | Icon name on the asset server |
| `effects` | JSON array | What the spell applies when it lands, see [The effects format](#/engine/spells/the-effects-format) |
| `particles` | string | Comma-separated particle names for the projectile or cast visual |
| `aoe_radius` | number | Area radius in pixels. Without `ground_aoe` the area is centred on the caster |
| `ground_aoe` | number | `1` makes the spell ground targeted: the caster clicks a point on the map |
| `ground_duration` | number | Seconds a ground area stays and keeps ticking. `0` makes it a single burst |
| `is_thrown` | number | `1` makes a ground spell arc through the air before it lands |
| `charge_distance` | number | Pixels the caster dashes toward the target. Makes the spell an instant charge |
| `teleport_behind` | number | `1` moves the caster behind the target instantly |
| `replaces` | string | The spell this one is the next rank of, by name, see [Spell ranks](#/engine/spells/spell-ranks) |
| `player_strength` | number | How much of its damage a player's spell deals to other players, in percent. `100` is all of it. Healing, shields and creatures are not affected. The server adds the column at startup when a database does not have it. |

:::note The sprite field
The global `SpellData` type also has a `sprite` field, and the login code passes it through when it is set. The `spells` table created by the setup script has no `sprite` column and the spell editor does not write one.
:::

### Spell ranks

A spell whose `replaces` names another spell is the next rank of it. The server adds the column at startup when a database does not have it. The rules are in `src/systems/spellranks.ts`:

- A player who knows several ranks has only the highest. Every rank they learned stays in `learned_spells`, so taking the highest away gives back the one below it.
- Players see every rank under the first rank's name: in the spellbook, on the hotbar and the cast bar, on buffs and debuffs, and on the character creation page. Each rank keeps its own icon and description.
- All ranks share one cooldown, kept under the first rank's id.
- A cast request for any rank casts the highest one the player knows. A saved hotbar that holds a higher rank is given the first rank's name at login.

### Helper spells

A helper spell is a spell that no class, subclass or talent teaches. Players never see it in their spellbook. Other spells and talents make it happen by name: `also_cast`, `struck`, `leaves`, a talent after which another spell lands, and so on. A spell that a class does teach is used that way only by characters who learned it.

A helper spell can have ranks like any other. The rank a character gets grows with them: it is as far below the helper's highest rank as the best rank the character knows of any spell is below its own. The rules are in `src/systems/helperspells.ts`.
- Events such as `SPELL_CAST` carry the first rank's name in `spellName`.

### Limits the spell editor enforces

The game accepts whatever the row holds. The editor is stricter, and these ranges are a good guide when writing rows by hand.

| Field | Allowed range |
|-------|---------------|
| `name` | 1 to 64 characters: letters, digits, spaces, underscores, hyphens and apostrophes. Cannot be changed once saved |
| `damage` | -100000 to 100000, whole numbers |
| `mana` | 0 to 1000 |
| `range` | 0 to 5000 |
| `cast_time` | 0 to 60, two decimals |
| `cooldown` | 0 to 86400 |
| `aoe_radius` | 0 to 2000 |
| `ground_duration` | 0 to 600 |
| `charge_distance` | 0 to 2000 |
| `player_strength` | 0 to 1000 |
| `effects` | The spell's effects |

The editor also refuses a spell with `damage` 0 and no effects (the server would refuse to cast it), and a ground-targeted spell with no `aoe_radius` (it would hit nothing).

## The effects format

`effects` is a JSON array of effect objects. Each object has a `type` that picks the handler, and the fields that handler reads. Anything else in the object is ignored.

```json title="effects column"
[
  { "type": "damage_over_time", "value": 4, "duration": 12, "interval": 3, "stackable": true, "max_stacks": 5 }
]
```

```ts title="types.d.ts"
declare interface SpellEffect {
  type: string;
  value: number;
  duration?: number;
  interval?: number;
  stackable?: boolean;
  max_stacks?: number;
  target_particles?: string;
  radius?: number;
  count?: number;
  threshold?: number;
  state?: string;
  stat?: string;
  spell?: string;
  required?: boolean;
  consume?: boolean;
  // and the fields of single effect types, listed with them below
}
```

| Field | Meaning |
|-------|---------|
| `type` | The effect type, one of those below |
| `value` | Strength: damage or healing per tick, slow percentage, shield size, threat percentage, a taunt's lead in percent |
| `duration` | Seconds the effect lasts |
| `interval` | Seconds between ticks, for the two periodic types |
| `stackable` | Whether casting again adds a stack. Periodic types only |
| `max_stacks` | Most stacks when `stackable` is true. Defaults to 5 |
| `target_particles` | Comma-separated particle names shown on the affected target |
| `radius` | Pixels around the target |
| `count` | How many: jumps, strikes, effects taken off or hits answered |
| `state` | The state a `condition` asks for |
| `threshold` | For the state `low_health`: the most health the target can have, in percent |
| `required` | For a `condition`: nothing happens to a target that is not in the state |
| `consume` | For a `condition`: the state ends once the spell has hit |
| `stat` | What a `modifier` changes |
| `spell` | The name of the spell that sets off an `echo` |

Every field of every type, with its range, is defined in `src/systems/effectrules.ts`. The Spell Editor builds its form from that file, and the server checks a saved spell with it.

:::warning Fields only a cast sets
`added`, `at`, `brings`, `power`, `later` and `pays` are in the `SpellEffect` type too. The server sets them on its own copy while a spell is cast. Do not store them.
:::

:::note Effect type is not spell type
The `type` inside an effect (`stun`, `slow` and so on) has nothing to do with the spell's own `type` column, which is only a label.
:::

## Effect types

These act on the target by themselves. The types that shape the hit, move someone or use a resource are under [Effects that shape a hit](#/engine/spells/effects-that-shape-a-hit). The "Hostile" column decides whether the spell counts as an attack: a spell with any hostile effect cannot be cast on yourself or your party, breaks the caster's vanish, and emits `onPlayerDebuffAdded` when it lands.

| Type | Fields read | Hostile | Works on players | Works on creatures |
|------|-------------|---------|------------------|--------------------|
| `damage_over_time` | `value`, `duration`, `interval`, `stackable`, `max_stacks`, `target_particles` | Yes | Yes | Yes |
| `heal_over_time` | `value`, `duration`, `interval`, `stackable`, `max_stacks`, `target_particles` | No | Yes | Only from a creature's own abilities, on its allies |
| `absorbtion` | `value`, `duration`, `target_particles` | No | Yes | No |
| `stun` | `duration`, `target_particles` | Yes | Yes | Yes, unless the creature is immune to stuns |
| `slow` | `value`, `duration`, `target_particles` | Yes | Yes | Yes, unless the creature is immune to roots |
| `vanish` | `duration`, `target_particles` | No | Yes | No |
| `interrupt` | `duration` | Yes | Yes | Yes |
| `visual` | `duration`, `target_particles` | No | Yes | No |
| `taunt` | `duration`, `value` | Yes | No | Yes, unless the creature cannot be taunted |
| `feign_death` | none | No | Caster only | Acts on every creature fighting the caster |
| `threat` | `value` | No | Caster only | Yes |

### damage_over_time

Deals `value` damage every `interval` seconds for `duration` seconds.

```json title="Poison: 4 damage every 3 seconds for 12 seconds, up to 5 stacks"
{ "type": "damage_over_time", "value": 4, "duration": 12, "interval": 3, "stackable": true, "max_stacks": 5 }
```

See [Damage and healing over time](#/engine/spells/damage-and-healing-over-time) for stacking, the stat bonus and mitigation.

### heal_over_time

The same as `damage_over_time`, but each tick restores health. The sign of `value` does not matter, the handler always treats it as healing.

```json title="Regrowth: 5 health every 2 seconds for 10 seconds"
{ "type": "heal_over_time", "value": 5, "duration": 10, "interval": 2 }
```

### absorbtion

Puts a shield on the target that soaks up to `value` damage before health is touched. The shield is never larger than the target's maximum health.

- `duration` above 0 removes the shield after that many seconds and shows it on the buff bar.
- `duration` 0 keeps it until it is used up, and it is not shown on the buff bar.
- Shields from different spells add up. Casting the same spell again refills its own shield and restarts its timer.

```json title="Shield: absorbs 50 damage for 8 seconds"
{ "type": "absorbtion", "value": 50, "duration": 8 }
```

The spelling `absorbtion` is the one the engine uses. `absorption` matches no handler and does nothing.

### stun

The target cannot move or cast for `duration` seconds. `value` is ignored. A stun with no positive duration does nothing.

- Movement in progress is stopped by the server at once.
- A cast in progress is stopped, also one the caster can walk with.
- **A player cannot be stunned again and again.** While a player is stunned no other stun counts, and once it is over they cannot be stunned for **Stun immunity after a stun (seconds)** (game settings, 15 by default), whoever tries. A stun they shrug off shows "Immune" and emits no `onPlayerStunned` or `onPlayerDebuffAdded`. The immunity is the `no_stun` stat under the name `stun_immunity`: it survives a logout and a change of node, and dying ends it.
- With that setting at 0 the same spell cast again refreshes its stun, stuns from different spells are tracked separately and the longest one decides when the player is free.
- Creatures have no such immunity. The flag "Immune to stun" is for those that must never be stunned.

```json title="Three second stun"
{ "type": "stun", "value": 0, "duration": 3 }
```

### slow

Cuts the target's movement speed by `value` percent for `duration` seconds. `value` is clamped to 1 through 99. With several slows active only the strongest counts.

```json title="Half speed for 5 seconds"
{ "type": "slow", "value": 50, "duration": 5 }
```

### vanish

Hides the target from everyone except admins and their own party. `duration` 0 (or left out) lasts until it is broken. Taking damage breaks it, and so does casting a damaging or hostile spell.

```json title="Vanish until broken"
{ "type": "vanish", "value": 0, "duration": 0 }
```

While vanished, a caster can only cast spells that deal damage, carry a hostile effect, or carry a `vanish` effect. Anything else fails with reason `vanished`.

### interrupt

Stops the target's cast and locks all of their spells for `duration` seconds. A `duration` of 0 uses 3 seconds. It only does something while the target is casting. A cast the caster can walk with (`can_move` 1) is stopped as well.

```json title="Interrupt with a 3 second lockout"
{ "type": "interrupt", "value": 0, "duration": 3 }
```

### visual

Plays `target_particles` on the target for `duration` seconds. No gameplay effect. A visual with no positive duration does nothing.

```json title="Frost particles for 5 seconds"
{ "type": "visual", "value": 0, "duration": 5, "target_particles": "frost_particles" }
```

### taunt

Forces a creature to attack the caster for `duration` seconds. A `duration` of 0 uses 3 seconds. It does nothing to players.

The caster's threat is raised to the highest anyone else has on the creature, plus `value` percent. With a `value` of 0 the next hit of someone else can turn the creature away when the taunt ends. With 50 the caster keeps it until someone has done half as much again. The lead is always over the others, so it does not grow when the caster taunts again.

```json title="Taunt for 4 seconds and stay ahead"
{ "type": "taunt", "value": 50, "duration": 4 }
```

### feign_death

Drops the caster off the threat list of every creature they are fighting. A creature above the caster's level resists with a chance of 10 percent per level of difference, and the caster is told `Feign Death was resisted.` It reads no fields.

```json title="Feign death"
{ "type": "feign_death", "value": 0 }
```

### threat

Changes the caster's threat by `value` percent. Cast on a creature it changes the threat on that creature. Cast on yourself it changes the threat on every creature you are fighting.

| `value` | Result |
|---------|--------|
| `-50` | Halves the caster's threat |
| `-100` | Clears it |
| `100` | Doubles it |

```json title="Halve threat"
{ "type": "threat", "value": -50 }
```

### Effects that shape a hit

| Type | Fields read | What it does |
|------|-------------|--------------|
| `again` | `value`, `delay`, `only_alone`, `radius` | Hits the same target or area once more after `delay` seconds, for `value` percent. With `only_alone`, not when another enemy stands within `radius` pixels. |
| `also_cast` | `cast`, `value`, `stacks`, `sealed`, `radius`, `count`, `skip` | Adds `value` percent of the spell named in `cast`: its damage or healing, and what it does over time. The highest rank the caster knows is used. A caster who does not know it adds nothing. `stacks` is how many stacks it adds at once, and for `sealed` seconds nothing can remove them. With a `radius` the enemies near the target get it too, up to `count` of them, and with `skip` only they do. |
| `overheal` | `value`, `duration`, `more` | What the spell heals beyond full health becomes a shield, up to `value` percent of the healed player's health. The shield is `more` percent larger than what was left over. |
| `ready_spell` | `cast`, `gives`, `value`, `count`, `duration`, `same_target`, `radius`, `alone`, `seconds` | The caster's next `count` casts of the spell named in `cast` are `value` percent stronger (`power`) or faster (`cast_time`), also hit those near for `value` percent (`splash`), also slow by `value` percent for `seconds` (`slow`), or cost `value` percent less (`cost`). Without a `cast` it is for every spell that harms. With a `count` of 0, all of them until the time is over. |
| `on_break` | `does`, `value`, `duration`, `radius` | For a spell with an `absorbtion`: once damage has used the shield up, enemies near are slowed (`slow`) or the next cast is faster (`cast_time`) |
| `gain_resource` | `value` | The caster gets this much of their subclass's resource when the spell hits |
| `spend_resource` | `value` | Uses up all of the resource. Damage and healing are the share spent of the most the caster can hold. With less than `value` the cast is refused. A caster without a resource has full power. |
| `condition` | `state`, `threshold`, `value`, `required`, `consume` | `value` percent more damage and healing on a target in the state |
| `drain` | `value` | Heals the caster by `value` percent of the damage dealt, or of the healing done to others |
| `modifier` | `stat`, `value`, `duration`, `who`, `most`, `target_particles` | Changes a stat by `value` percent for a time. With `most`, given again while it lasts it adds up, to `most` times `value`; otherwise it starts anew. `who` is empty for the target, `caster`, or `inside`: the caster, while they stand in the area the spell left. |
| `splash` | `radius`, `value`, `count`, `carries`, `alone` | `value` percent of the hit to those around the target: enemies for a spell that harms, the party for one that helps. `count` takes the nearest only. With `carries` they also get what the spell leaves on a target. `alone` hits the target again for that percent when nobody is near. |
| `chain` | `count`, `radius`, `value` | Jumps to up to `count` more enemies, `value` percent weaker at each jump |
| `strikes` | `count`, `radius` | `count` strikes in turn on the target and the enemies near it. With a `count` of 0, one for each of the resource spent. |
| `spread_dots` | `radius` | Copies the caster's damage over time on the target to the enemies near it |
| `jump_on_death` | `radius` | The spell's damage over time moves to the nearest enemy when the creature that has it dies |
| `detonate` | `value`, `keeps` | Ends the caster's damage over time on the target and adds `value` percent of what was left to the hit. With `keeps` it stays on the target. |
| `echo` | `spell`, `value` | On a ground spell that stays: each cast of `spell` hits everyone in the zone for `value` percent of its damage |
| `cleanse` | `count`, `only`, `who`, `stronger`, `throws` | Takes up to `count` harmful effects off the target, or off the caster when `who` is `caster`. `only` picks one kind: `slow`, `stun`, `dot` or `modifier`. When it took something, the spell's healing is `stronger` percent stronger, and what it took goes to the nearest enemy within `throws` pixels. |
| `heal_when_hit` | `value`, `count`, `duration`, `target_particles` | The next `count` hits on the target each heal it |
| `step` | `value`, `to` | Moves the caster up to `value` pixels the way they face, beside the target when `to` is `target`, behind it when `to` is `behind`, or away from where they face when `to` is `backward`. With `swap` the caster and the target change places. Walls stop it. A spell that steps behind its target is hostile. |
| `pierces` | `value`, `width` | The enemies between the caster and the target get `value` percent of the hit too, on a way `width` pixels wide |
| `push` | `value`, `from` | Throws the target `value` pixels away, stopping at walls. A negative number pulls it in. Creatures immune to push and pull stay. When `from` is `target`, it moves those a `splash` with `carries` reaches, away from the target or to it. |

### Effects for wounds, help and time

| Type | Fields read | What it does |
|------|-------------|--------------|
| `heal_percent` | `value` | Heals the target by `value` percent of its most health |
| `heal_from_damage` | `value`, `duration` | Heals the target by `value` percent of the damage it took in the last `duration` seconds |
| `heal_below` | `value`, `below`, `duration`, `second` | A heal the target carries. It works by itself once their health is below `below` percent. With `second` one more can be carried, worth that percent. With `hops` it moves on after each heal, that many times, to the party member within `reach` pixels hurt most. `unused` percent of it heals the target if the time runs out first. |
| `health_cost` | `value` | The caster also pays `value` percent of their most health. It never takes the last of it. |
| `returns` | `value` | For a spell with an `absorbtion`: `value` percent of what the shield takes is dealt to the attacker |
| `sure_crits` | `count`, `duration`, `target_particles` | The caster's next `count` hits on the target within `duration` seconds are critical hits |
| `doll` | `value`, `duration`, `target_particles` | `value` percent of the damage the caster deals to others is dealt to the target too |
| `delay_damage` | `value`, `duration`, `over` | For `duration` seconds, `value` percent of the damage the target takes comes in even parts over `over` seconds instead. It can kill. |
| `debt` | `value`, `duration` | `value` percent of what the caster deals to the target is added up, and dealt at once after `duration` seconds |
| `struck` | `cast`, `value`, `every`, `duration` | Whoever strikes the target gets `value` percent of the spell in `cast` back, at most once every `every` seconds each. The caster does not have to know the spell. |
| `link` | `value`, `duration` | The target takes `value` percent of the damage the caster takes. The caster takes no less. |
| `share_damage` | `with`, `value`, `duration` | The caster's `minions`, enemies `linked` to the caster, or the `party` members the spell reached, take a part of the damage the target takes, and the target that much less |
| `refuse_spell` | `duration` | The next harmful spell on the target has no effect |
| `saves` | `value`, `duration` | The first time the target would die, it is healed to `value` percent of its health instead |
| `shares_healing` | `value`, `radius`, `duration` | Party members within `radius` pixels of the target get `value` percent of what the caster heals it for |
| `mirrors` | `value`, `players`, `duration` | Whoever damages the target takes `value` percent of the hit. Players take only `players` percent of that |
| `binds` | `value`, `duration` | Every enemy linked to the caster (`link`) takes `value` percent of the damage the others take |
| `takes_over` | `value` | Every harmful effect on the target goes to the caster, who is healed by `value` percent of their maximum health for each |
| `keeps_dots` | `radius`, `duration` | The caster's damage over time on the target does not run out while the caster is within `radius` pixels |
| `ticks_sooner` | `value`, `duration` | Each time the caster's damage over time hits, the cooldowns of their subclass's other spells are reduced by `value` seconds |
| `keeps_going` | `spell`, `value`, `duration` | What the spell in `spell` gave the caster does not end while they deal damage. The damage they take increases by `value` percent each second |
| `hurls` | `radius` | For a spell aimed at the ground: the enemy the caster fights, or the nearest one within `radius` pixels, is thrown to the spot first |
| `stores_damage` | `value`, `radius`, `most`, `duration` | The damage the target takes is added up, to at most `most` percent of its health. After `duration` seconds, `value` percent of it is dealt to every enemy within `radius` pixels. |
| `strikes_with` | `cast`, `value`, `every`, `duration` | When the caster damages the target, `value` percent of the spell in `cast` strikes it as well, at most once every `every` seconds. The caster does not have to know the spell. |
| `shorter_next` | `value`, `duration` | The next harmful effect on the target is `value` percent shorter |
| `dispel` | `count`, `only` | Takes up to `count` helpful effects off the target. With `only` set to `shield`, only shields. |
| `bottles_dots` | `cast`, `most`, `duration` | Takes the caster's damage over time that counts as the spell in `cast` off the target. For `duration` seconds the caster's next cast of that spell puts it on its target, up to `most` stacks, even above what the spell stacks to. |
| `counts_as` | `cast`, `duration` | The target counts as under the caster's spell in `cast` too, for the state `my_spell` |
| `afterwards` | `duration`, `stat`, `value`, `lasts` | Once `duration` seconds are over, `stat` of the target changes by `value` percent for `lasts` seconds |
| `also_lands` | `cast`, `to`, `radius`, `count`, `value`, `one_of` | `value` percent of the spell in `cast` lands with this one, on the target, the caster or others near. A spell that nobody can learn lands with all of its effects, another only with what it deals, heals and leaves. Of those with `one_of`, one is picked at random. |
| `mark` | `duration` | Nothing by itself. Other effects can ask for it with the state `my_spell`. |

### Effects for damage over time

| Type | Fields read | What it does |
|------|-------------|--------------|
| `dot_when` | `moment`, `threshold`, `value` | The spell's damage over time is `value` percent stronger in its second half (`late`), while the target walks (`walking`), or while it has more than `threshold` percent of its health (`healthy`) |
| `extend` | `what`, `value`, `each`, `restart` | Adds `value` seconds to what the caster's spells left on the target: `dot`, `slow`, `hot` or `all`, which is everything harmful. With `each`, that many for each of the resource spent. With `restart` their time starts again instead. |
| `dot_holds` | `threshold` | The spell's damage over time does not run out while the target has less than `threshold` percent of its health |
| `hasten_dots` | `value`, `duration` | The caster's damage over time on the target ticks `value` percent faster. It does not end sooner. |
| `carrier` | `radius`, `duration` | Enemies that come near the target catch the caster's damage over time from it |
| `death_resource` | `value` | The caster's resource grows by `value` when the target dies under the spell's damage over time |

The two periodic types can also have `as`, another spell whose stacks theirs count as, and `stacks`, how many one cast adds.

### Effects that decide how a spell is cast

| Type | Fields read | What it does |
|------|-------------|--------------|
| `crowd` | `how`, `value` | `value` percent more for everyone after the first (`others`), for all for each one after the first (`each`), for all when they are one or two (`few`), or for the one hurt most (`hurt`). `split`: all who are hit share the damage evenly, and `value` is not used. |
| `line` | `value` | The area is a line `value` pixels wide that goes out from the caster. Its length is the spell's `aoe_radius`. |
| `follows` | `every` | An area that stays goes where the caster goes. With `every` it works every so many seconds instead of each second. |
| `drifts` | `value`, `to` | An area that stays moves `value` pixels a second, the way the caster faced or, when `to` is `enemy`, toward the nearest enemy |
| `becomes` | `cast`, `into` | An area that stays turns into the area of the spell in `into` when the caster casts the spell in `cast` on it |
| `trap` | `cast` | An area that stays does nothing until an enemy walks into it. Then it hits everyone in it once and is gone. Casting the spell in `cast` sets it off too. |
| `sips` | `count` | An area that heals does so only for the hurt, and is gone after `count` heals |
| `bursts` | `cast`, `value` | An area that stays does nothing until its time is over. Then it hits everyone in it once. Casting the spell in `cast` on it sets it off early, `value` percent stronger. |
| `wall` | `value`, `every` | An area that stays is a line `value` pixels long across the caster's aim. It hits whoever crosses it, each at most once every `every` seconds. |
| `trail` | none | For a spell with a `step`: the area that stays is the way the caster went, `aoe_radius` wide to each side |
| `grows` | `value`, `most` | Each hit of an area that stays makes the next one on the same target `value` percent stronger, up to `most` times |
| `on_cast` | none | An area that stays does nothing by itself. What the spell leaves on a target lands on an enemy in it that casts a spell, once for each. |
| `closed_in` | none | Enemies in the area cannot target anyone outside of it |
| `rift` | none | A second area opens where the caster stands. The caster and their party go from one to the other by walking into it. |
| `leaves` | `cast`, `value`, `radius`, `duration`, `slow`, `whole` | `value` percent of a spell stays on the ground where this one hits, spread over the time. With `slow` it slows by that percent. With `whole` each second does what a second of the spell itself does. |
| `burst_area` | `cast`, `value` | The caster's area of the spell in `cast` deals `value` percent of what it has left at once where this spell hits it, and is gone |
| `channel` | `duration`, `interval` | The spell lands at once and then every `interval` seconds for `duration` seconds. An interrupt or a stun ends it. So does walking, unless `can_move` is set. |
| `joins` | `spell`, `cast`, `value`, `radius`, `duration` | For `duration` seconds, each cast of `spell` also gives its target, and enemies within `radius` pixels of it, `value` percent of the spell in `cast` |
| `gather` | `spell`, `cast`, `value`, `most`, `duration` | For `duration` seconds, each cast of `spell` adds a strike worth `value` percent of the spell in `cast`, up to `most`. When the time is over they all hit the last target of `spell`. |
| `corpse` | `value`, `radius`, `required`, `below` | `value` percent stronger with a corpse near. With `required` the spell needs one, or an enemy with less than `below` percent health. |
| `way_back` | `duration` | The first cast marks where the caster stands. Cast again within `duration` seconds, it brings the caster back there. |
| `kill_resets` | none | A cast that kills its target ends the spell's cooldown |
| `only_casts` | `spell`, `duration` | For `duration` seconds the caster can cast nothing but the spell in `spell` |
| `ends_again` | none | While a `modifier` the spell gave the caster lasts, casting the spell again ends it. The cooldown runs on. |
| `shelters` | `value` | In an area that stays, the caster and their party take `value` percent less damage from enemies who are not in it |
| `solid` | `width` | An area that stays is a stone `width` pixels wide and half as deep. Nobody can walk or cast through it. |
| `tether` | `cast`, `width`, `every`, `duration` | For `duration` seconds a line `width` pixels wide runs between the caster and their area of the spell in `cast`. It hits every enemy that touches it, each at most once every `every` seconds. Without the area the spell cannot be cast. |
| `blows_up` | `cast`, `delay`, `value`, `most` | After `delay` seconds the spell hits everyone around the caster's area of the spell in `cast`, which is gone then. It is `value` percent stronger for each spell the area echoed, up to `most`. Without the area the spell cannot be cast. |

### Minions

| Type | Fields read | What it does |
|------|-------------|--------------|
| `minion` | `creature`, `cast`, `value`, `health`, `count`, `most`, `duration`, `draws`, `stays`, `copy` | Creatures fight for the caster for `duration` seconds |
| `command_minions` | `value`, `duration` | The caster's minions attack the target, and hit it `value` percent harder |
| `lose_target` | `radius` | Enemy players within `radius` pixels of the caster no longer have them as their target. |
| `holds_on` | none | For a spell that comes again and again (`channel`). The caster goes where the target goes. |
| `health_damage` | `value` | The spell's damage is `value` percent of the health it cost (`health_cost`). Its level and damage add nothing to it. |
| `sooner` | `cast`, `value` | What is left of the cooldown of the spell in `cast` is `value` seconds less. |
| `flee` | `duration`, `value` | Creatures run away from the caster for `duration` seconds. Players are pushed `value` pixels instead. |
| `deaths` | `radius` | For a spell whose area stays. It does nothing by itself: each minion of the caster's and each enemy that dies in it sets off the spell's damage within `radius` pixels of that spot. |
| `minions_leap` | `value`, `duration` | The caster's minions are beside the target at once and attack it. Each of them slows it by `value` percent, 90 at most in all. Needs a minion. |
| `promotes` | `value`, `radius`, `duration`, `size` | The minion nearest to the caster leads for `duration` seconds. The others within `radius` pixels of it deal `value` percent more damage. `size` makes it look larger. Needs a minion. |
| `rides` | `cast`, `duration`, `target_particles` | The minion of the spell in `cast` is where the caster is for `duration` seconds. Over when the minion is gone. Needs that minion. |
| `collects` | `value`, `near` | For a spell that stays on the ground. Its area holds 1 of the resource each time its caster damages an enemy in it, up to `value`. The caster takes them by coming within `near` pixels of its middle, and it is gone. |
| `river` | `value`, `pushes` | For a spell that stays on the ground. Its area is a strip `value` pixels long that leads away from the caster, and it carries enemies along by `pushes` pixels each time it hits. |
| `burst_minion` | none | Uses up a minion: the spell's area is around it. Without one the spell cannot be cast. |

`creature` is the name of a creature template. Its look, its attack speed and whether it fights from afar count. Its health, damage, spells and loot do not: a hit is `value` percent of the caster's spell in `cast`, and its health is `health` percent of the caster's. `most` is how many of this spell can stand at a time, and one more takes the place of the oldest. With `draws` the creatures it hits attack it, with `stays` it does not follow, and with `copy` it looks like the caster.

Minions follow their owner and attack what the owner attacks. They are gone when the owner dies, leaves the map or logs out.

:::note More than one game server
Minions, links, dolls, debts, sure critical hits and answers to a strike only reach those on the same game server as the caster.
:::

### When an effect happens

Most effects can have a `when`: one of the states below, or `near_my_dot`, for a target with an enemy under the caster's damage over time within `near` pixels. The effect then only happens to a target that is in it. For a spell whose area stays, `once` limits a stun or slow to the first time somebody is caught in it.

### States and stats

A `condition` has one of these states. A spell can have one `condition` for each.

| State | The target |
|-------|------------|
| `slowed` | Is slowed |
| `stunned` | Is stunned |
| `held` | Is slowed or stunned |
| `high_health` | Has more than `threshold` percent of its health |
| `distant`, `close` | Is at least, or at most, `near` pixels from the caster |
| `walking` | Is walking |
| `low_health` | Has less than `threshold` percent of its health |
| `my_dot` | Has damage over time from the caster |
| `dotted` | Has damage over time from anybody |
| `my_hot` | Has healing over time from the caster |
| `my_spell` | Is under the caster's spell named in `of` |
| `my_area` | Stands in the caster's area of the spell named in `of` |
| `alone` | Is the only one the spell hits |
| `each_dot` | Only for a `condition`: `value` percent for each damage over time the caster has on it |
| `lost_health` | Only for a `condition`: the more health it has lost, up to `value` percent |

A `modifier` changes one of these. A spell can have one `modifier` for each, and one more for the caster.

| Stat | Changes |
|------|---------|
| `damage_dealt`, `damage_taken`, `healing_done` | The damage the target deals and takes, and the healing it does |
| `dot_leech` | The share of its own damage over time that heals it |
| `damage_leech`, `hurt_leech` | The share of the damage it deals, or takes, that heals it |
| `healing_taken` | The healing it receives |
| `health`, `armor`, `avoidance` | Those stats, by a percent of what they are |
| `avoid_chance` | The chance to avoid hits, in points: 30 is 30 more out of 100 |
| `move_speed` | Walking speed |
| `slow_taken` | How strong slows on it are |
| `minion_damage`, `minion_health`, `minion_speed` | Its minions |
| `cast_time` | How long its casts take |
| `cooldowns` | How long the cooldowns of its spells are |
| `range` | How far its spells reach |
| `heal_range` | How far its heals reach |
| `hit_chance` | The chance that its damage hits, in points: -30 makes 30 out of 100 miss |
| `no_stun`, `no_slow`, `no_push` | Cannot be stunned, slowed, or pushed and pulled. `value` is not used. |
| `no_root` | Cannot be kept from walking by `no_move`. `value` is not used. |
| `crit_taken` | Damage taken from critical hits, on top of `damage_taken` |
| `no_target` | Creatures leave it alone and players cannot attack it. What is on it already goes on. `value` is not used. |
| `no_hide` | It is seen at once and cannot become invisible. `value` is not used. |
| `no_ground` | Harmful areas on the ground do nothing to it. `value` is not used. |
| `hurt_low` | Less damage taken the lower the health is, up to `value` percent |
| `body_size` | How large it looks. Nothing else changes. |
| `no_stop` | A player cannot stop walking. `value` is not used. |
| `no_move`, `no_cast` | Cannot walk, or cannot cast. `value` is not used. |
| `no_dash` | Cannot step, leap or teleport with a spell. `value` is not used. |
| `dots_heal` | Damage over time heals it instead. `value` is not used. |
| `keep_resource` | Spells that spend the resource leave it, and it does not run down. `value` is not used. |
| `no_damage` | Takes no damage. `value` is not used. |
| `no_death` | Cannot fall below 1 health. `value` is not used. |

```json title="Twice as strong on a slowed target, and ends the slow"
{ "type": "condition", "value": 100, "state": "slowed", "consume": true }
```

## Multiple effects

A spell can carry several effects. They are applied in array order when the spell lands, and one failing does not stop the others.

```json title="Poison and slow on the same hit"
[
  { "type": "damage_over_time", "value": 3, "duration": 9, "interval": 3 },
  { "type": "slow", "value": 30, "duration": 4 }
]
```

:::warning A dodged hit applies no effects
When a spell has positive `damage` and the target avoids all of it, the effects are skipped too. Effect-only spells (`damage` 0) cannot be avoided.
:::

## How casting works

The client sends a `HOTBAR` packet. The handler in `src/socket/receiver.ts` then runs these steps.

```ts title="What the client sends"
sendRequest({ type: "HOTBAR", data: { spell: spellName, target, creature: isCreature } });
```

Ground-targeted spells also send `groundX` and `groundY` in `data`.

### 1. Checks that drop the cast silently

The request is ignored when the caster is a corpse or ghost, is an admin in stealth, is already casting, cast something less than 500 ms ago, is locked out by an interrupt, or is stunned. Guests get `Please create an account to use that feature.`

### 2. Spell and target

- The spell is looked up by name. An unknown spell, or one with no `id`, answers `Invalid spell selected.`
- The caster must have learned it, otherwise `You have not learned this spell.`
- With no target the spell targets the caster. Ghosts cannot be targeted.
- A healing spell, or a spell with only friendly effects, that is aimed at someone outside the caster's party lands on the caster instead.
- A damaging or hostile spell aimed at a party member is refused with `You cannot attack your party members`.

### 3. Validation

Each failure emits `onSpellFailed` with the reason shown.

| Check | Reason |
|-------|--------|
| A harmful spell where PvP is not allowed (a no-PvP zone) | `nopvp` |
| The spell is still on cooldown | `cooldown` |
| The caster is vanished and the spell is neither harmful nor a vanish | `vanished` |
| `can_move` is 0 and the caster is moving | `moving` |
| Not enough stamina for the mana cost | `mana` |
| `damage` is 0 and there are no effects | `no_effects` |
| Target out of range | `range` |
| No line of sight | `path_blocked` |
| Caster not facing the target when the cast finishes | `direction` |

### 4. Cooldown starts

The cooldown is set as soon as validation passes, before the cast bar, so two requests cannot both get through. It runs for `cooldown` seconds from that moment.

```ts title="src/socket/receiver.ts"
const spellCooldownTime = spell.cooldown * 1000;
freshPlayerForMana.spellCooldowns[spell_id] = performance.now() + spellCooldownTime;
cooldownManager.setCooldown(freshPlayerForMana.username, spell_id, performance.now() + spellCooldownTime);
```

### 5. The cast bar

A mounted caster is dismounted. Everyone on the map receives `CAST_SPELL` with the spell name and `cast_time`, and the server waits for the cast time.

The cast is abandoned, and the cooldown refunded, when:

- the caster presses escape (the client sends `CANCEL_SPELL`),
- the caster moves and `can_move` is 0,
- an `interrupt` or `stun` lands on the caster, whatever the spell's `can_move` is.

### 6. The cast lands

For a single target with a cast time the server checks range, line of sight, PvP rules and facing again. It then sends a `PROJECTILE` packet when the target is not the caster. The projectile's travel time grows with the distance.

Damage and healing are then worked out:

```ts title="Damage roll in src/socket/receiver.ts"
const baseDamage = Math.floor(Math.random() * ((playerLevel - 1) * 3 + 1))
  + spell_damage + (playerLevel - 1) * 2 + attackerDamageBonus;
const critDamage = currentPlayer.stats.stat_critical_damage || 0;
isCrit = Math.random() * 100 < (currentPlayer.stats.stat_critical_chance || 0);
finalDamage = isCrit ? Math.floor(baseDamage * (1 + critDamage / 100)) : baseDamage;
```

| Step | Rule |
|------|------|
| Base damage | `damage` plus 2 to 5 per caster level past 1, plus the caster's `stat_damage` |
| Critical hit | Chance is `stat_critical_chance` percent. A crit multiplies by `1 + stat_critical_damage / 100` |
| Avoidance | The target's `stat_avoidance` is the percent chance to take no damage at all |
| Armor | Damage is cut by the target's `stat_armor` percent |
| Healing | Same level roll, plus the caster's `stat_healing` times `cast_time / 3.5` (an instant cast counts as 1.5 seconds). A crit heals for 150 percent. `stat_damage` adds nothing to a heal. Avoidance and armor never apply |
| Shields | Positive damage is taken from `absorbtion` shields first, the rest from health |
| Between players | The spell's `player_strength` first. Then two limits from the [game settings](#/tools/game-settings), both off by default: the most health one player can take from another within a few seconds, and what heals are worth on a player whom another player hurt a moment ago. They count for direct hits, weapon attacks, damage over time and ground areas, and are in `src/systems/hits.ts`. |

A spell cast by a creature's ability rolls differently. Its damage, or its heal when `damage` is below 0, is `damage` plus an amount per creature level past 1, picked between the game settings **Creature spell damage per level (lowest)** and **(highest)** (0.8 and 1.8 by default). A creature has 5 percent to crit for 150 percent, and a player above its level resists more often. Its damage over time is the effect's `value`, unscaled. All of it is then multiplied by the ability's **Damage** percent, set in the [Creature Editor](#/tools/creature-editor). The player's avoidance and armor work against it as they do against another player's spell. Marked ground that takes a share of a player's health ignores both. Creatures have no auto attack: everything they deal comes from their abilities.

After that the mana cost is deducted, the effects are applied, and `onSpellCast` is emitted. A target that reaches 0 health goes through the normal death flow.

### Casting branches

The steps above describe a single-target spell. Four fields change how the cast plays out:

| Fields | Behaviour |
|--------|-----------|
| `aoe_radius` above 0, `ground_aoe` not 1 | With `ground_duration` above 0 it leaves a zone where the caster stands, as a ground spell does. Otherwise the spell ignores the selected target. After the cast bar it hits every valid player within `aoe_radius` of the caster, with no critical hits. Damage skips the caster and their party and also hits creatures in range, healing reaches only the caster and their party |
| `ground_aoe` 1 | Ground targeted, see [Ground AoE](#/engine/spells/ground-aoe) |
| `charge_distance` above 0 | Instant. The caster dashes up to `charge_distance` pixels toward the target, stopping 40 pixels short. Only the effects are applied, the spell's `damage` is not dealt. Fails if the path is blocked |
| `teleport_behind` 1 | Instant. The caster appears behind the target. Only the effects are applied. Fails if the landing point is blocked |

## Cooldowns

- Cooldowns are per player and per spell `id`, kept in memory by `src/services/cooldownmanager.ts`. They are not written to the database.
- A cooldown starts when the cast starts, not when it lands.
- On top of each spell's own cooldown there is a fixed 500 ms gap between any two casts.
- A spell lockout (from `interrupt` or `stun`) blocks every spell until it ends, and the client is told with `SPELL_LOCKOUT`.
- A cooldown can end early: a spell with `kill_resets` that killed its target, or one with `way_back` whose mark is set. The server then sends `SPELL_COOLDOWN` with the time left in milliseconds.
- A cast that is cancelled, interrupted, or fails its final range, line of sight, PvP or mana check gets its cooldown back.

```ts title="src/services/cooldownmanager.ts"
cooldownManager.hasCooldown(username, spellId);            // boolean
cooldownManager.setCooldown(username, spellId, endTime);   // endTime is a performance.now() value
cooldownManager.deleteCooldown(username, spellId);
cooldownManager.getActiveCooldowns(username);              // { [spellId]: endTime }
cooldownManager.getLockout(username);                      // 0 when not locked out
```

## Damage and healing over time

`damage_over_time` and `heal_over_time` share one implementation in `src/systems/dots.ts`.

- A target has one timer per spell name. Casting the spell again restarts the duration without delaying the next tick.
- With `stackable` true each recast also adds a stack, up to `max_stacks` (default 5). Each tick is `value` times the number of stacks.
- `interval` defaults to 1 second. An effect with no positive `duration`, or a `value` of 0, does nothing.
- A scheduler checks every 250 ms, so ticks land within a quarter second of their time.
- Damage ticks can be avoided and are reduced by armor like a direct hit, and shields absorb them. Healing ticks cannot exceed maximum health.
- A damage tick from another player puts both players in combat.

The caster's `stat_damage` adds to every tick of damage, and their `stat_healing` to every tick of healing. The bonus is fixed when the effect is applied:

```ts title="src/systems/spellmath.ts"
const ticks = Math.max(1, Math.floor(duration / interval));
const coefficient = Math.min(1, duration / PERIODIC_FULL_COEFFICIENT_S); // 15 seconds
return Math.floor((Math.max(0, Number(statDamage) || 0) * coefficient) / ticks);
```

With 50 `stat_damage`, a 12 second effect ticking every 3 seconds gets `50 * 12 / 15 = 40` spread over 4 ticks, so 10 extra per tick.

## Ground AoE

A spell with `ground_aoe` 1 is placed on the map instead of aimed at a target. It needs an `aoe_radius`.

1. The clicked point must be within `range` of the caster, otherwise the cast stops and the cooldown is refunded.
2. During the cast bar everyone on the map sees a preview circle (`GROUND_AOE_CASTING`).
3. With `is_thrown` 1 a projectile arcs to the point first. It travels at 350 pixels per second and takes between 0.4 and 2.5 seconds.
4. With `ground_duration` 0 the spell is a single burst at the point. It uses the same level roll as a direct hit, without critical hits.
5. With `ground_duration` above 0 a zone is spawned (`GROUND_AOE_SPAWN`) and removed when it expires (`GROUND_AOE_DESPAWN`).

A lingering zone, handled by `src/systems/groundaoe.ts`:

| Rule | Value |
|------|-------|
| Tick rate | Once a second |
| Amount per tick | The spell's `damage` as written. No level roll and no damage stat |
| Mitigation | Avoidance and armor apply to damage ticks, shields absorb them |
| Who a damaging zone hits | Players inside it, except the caster and their party, guests, corpses, ghosts and stealthed admins. Creatures inside it are hit too |
| Who a healing zone reaches | The caster and their party only |
| No-PvP zones | A damaging zone harms nobody standing in one, and nobody while its caster stands in one |
| Effects | The spell's `effects` are applied again on every tick to each player the tick reached |
| Events | `onPlayerEnterAOE` when a player walks in, `onPlayerLeftAOE` when they leave or the zone ends |

```sql title="A lingering fire zone, from the seeded spells"
INSERT INTO spells (name, damage, mana, `range`, type, cast_time, cooldown, description, icon, can_move, aoe_radius, ground_aoe, ground_duration) VALUES
  ('fire_storm', 8, 15, 800, 'spell', 2, 12, 'Summons a fiery storm at a target location, dealing damage to all enemies in the area for 6 seconds.', 'fire_storm', 0, 150, 1, 6);
```

## Adding a new spell

### With SQL

Insert a row. The server loads spells at startup, so the spell exists after the next restart.

```sql title="A slowing single-target spell"
INSERT INTO spells (name, damage, mana, `range`, type, cast_time, cooldown, description, icon, can_move, effects) VALUES
  ('shadow_burst', 12, 15, 800, 'spell', 1.5, 20, 'A burst of shadow energy that damages and slows the target.', 'shadow_burst', 0, '[{ "type": "slow", "value": 25, "duration": 4 }]');
```

`range` is a reserved word in MySQL, so it needs backticks. The `effects` value must be valid JSON.

A player can only cast a spell they have learned. Learning is a row of `learned_spells`:

```sql title="Teach the spell to a player"
INSERT INTO learned_spells (spell, username) VALUES ('shadow_burst', 'alice');
```

A row inserted with SQL takes effect at the player's next login. To avoid the restart, save the spell in the [Spell Editor](#/tools/spell-editor), which can also teach it to your own character, and teach it to other players with the [Player Editor](#/tools/player-editor).

### With a plugin manifest

A plugin's `manifest.json` can carry a `spells` array. The loader collects those spells while it scans plugins and merges them into the asset cache before any plugin's `register` runs.

```json title="src/plugins/fire-spells/manifest.json"
{
  "name": "fire-spells",
  "version": "1.0.0",
  "entry": "./src/index.ts",
  "provides": ["fire.spells"],
  "spells": [
    {
      "id": 9001,
      "name": "fire_blast",
      "damage": 15,
      "mana": 12,
      "range": 600,
      "type": "spell",
      "cast_time": 1,
      "cooldown": 8,
      "description": "Hurls a blast of fire at the target.",
      "icon": "fire_blast",
      "can_move": 0,
      "effects": [
        { "type": "damage_over_time", "value": 3, "duration": 6, "interval": 2 }
      ]
    }
  ]
}
```

The loader fills in missing fields: `effects` becomes `[]`, `type` becomes `spell`, and `damage`, `mana`, `range`, `cast_time`, `cooldown` and `can_move` become `0`. A spell whose name is already in the cache is skipped with a warning.

### With engine.registerSpell

Call it from a plugin's `register` function to add a spell in code. It applies the same defaults and skips a duplicate name. See the [Engine API](#/engine/engine-api/registerspell) page.

```ts title="src/plugins/fire-spells/src/index.ts"
export default {
  async register(engine: EngineAPI) {
    await engine.registerSpell({
      id: 9002,
      name: "shadow_nova",
      damage: 20,
      mana: 25,
      range: 500,
      type: "spell",
      cast_time: 2,
      cooldown: 30,
      can_move: 0,
      description: "Unleashes a wave of shadow energy.",
      icon: null,
      sprite: null,
      particles: null,
      effects: [{ type: "slow", value: 40, duration: 4 }],
      aoe_radius: 200,
      ground_aoe: null,
      ground_duration: null,
      is_thrown: null,
      charge_distance: null,
      teleport_behind: null,
    });
  },
};
```

Plugin spells live in memory only. They are registered again on every start, never written to the database, and shown read-only in the spell editor.

:::warning What a plugin spell needs before it can be cast
Three things come from the code, not from the loader:

- **An `id`.** Neither the loader nor `registerSpell` assigns one, and the cast handler answers `Invalid spell selected.` for a spell with no `id`. Give each plugin spell a number that no database row uses. Cooldowns are keyed by `id`, so two spells sharing one would share a cooldown.
- **A `learned_spells` row** for each player who should have it, the same as a database spell.
- **A refresh of the login workers.** The workers that build a player's spell book at login copy the spell list when they start, which is before plugins load. Call `refreshAuthSpells()` once your spells are registered, as the spell editor does after a save, or a player who logs in will not have the spell in their book.
:::

```ts title="Refreshing the login workers after registering spells"
import { refreshAuthSpells } from "@engine/socket/authentication_pool";

export default {
  async register(engine: EngineAPI) {
    // shadowNova is the SpellData object from the example above.
    await engine.registerSpell(shadowNova);
    await refreshAuthSpells();
  },
};
```
