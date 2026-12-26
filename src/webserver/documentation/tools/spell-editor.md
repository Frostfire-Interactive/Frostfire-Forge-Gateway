---
title: Spell Editor
description: Create and edit spells live: casting numbers, targeting, particles and the effects a spell applies.
order: 40
---

The spell editor creates, changes and deletes the rows of the `spells` table from inside the game. A saved spell works at once, with no restart. This page walks through the window, every field, the effect types and what the server does on save.

For how spells behave in combat and the raw table format, see [Spells](#/engine/spells).

## Opening it

```text title="Chat command"
/se
/spelleditor
```

The editor opens in its own window at route `/spell-editor`. Typing the command again closes it.

## Permission

Any one of these lets you in:

- The admin role
- `tools.spell_editor` or `tools.*`
- `server.admin` or `server.*`

Guests are always refused. The server reads your permissions from its permission cache on every packet the editor sends, so a permission taken away while the window is open applies to the very next save.

## The window

The editor uses the shared workbench described in [Tools Overview](#/tools/overview/the-editor-workbench).

| Area | Contents |
| --- | --- |
| Side pane | Search field, the list of spells, and New |
| Top bar | The open spell, its state, then Learn, Duplicate, Delete and Save |
| Tabs | General, Targeting, Effects |
| Page | The form on the left and the "In plain words" card on the right |

An empty search lists spells. Type part of a name to narrow the list.

The **In plain words** card stays beside the form on every tab. It shows the icon and name and describes in sentences what the current numbers do in the game, so you can check a spell without casting it.

### Top bar buttons

| Button | What it does |
| --- | --- |
| Learn | Teaches the open spell to your own character so you can try it. Save first: the button is off while there are unsaved changes. |
| Duplicate | Opens a copy as a new, unsaved spell |
| Delete | Deletes the spell after a confirmation |
| Save | Saves the spell. Ctrl+S does the same. |

## General tab

### Spell

| Field | Notes |
| --- | --- |
| Name | Up to 64 characters: letters, digits, spaces, underscores, hyphens and apostrophes, starting with a letter or digit. Fixed once saved. |
| Icon | Picked from the sprites the asset server has. Shown in the spell book and on the hotbar. The projectile that flies is the asset server's icon of the same name. |
| Type | A category label. `spell` is the only value the game knows. |
| Description | Tooltip text in the spell book. Up to 255 characters. |
| Replaces | The spell this one is the next rank of. A player who knows both has only this one, shown under the first rank's name, and all ranks share one cooldown. A spell can have only one next rank. |

:::warning A spell's name cannot be changed
Players' spell books, hotbars and creatures refer to a spell by its name. Once a spell is saved the Name field is locked. To rename, use Duplicate, give the copy the new name, and delete the old spell.
:::

### Casting

| Field | Unit | Notes |
| --- | --- | --- |
| Damage | | Base damage on hit, raised by the caster's level and damage stat. A negative number heals. 0 is fine for a spell that only has effects. |
| Mana cost | % | Percent of the caster's base stamina: the stamina their level gives, not counting gear. |
| Range | pixels | Longest distance to the target. 0 falls back to 100. |
| Cast time | seconds | How long the cast bar takes. 0 is instant. Fractions work, for example 1.5. |
| Cooldown | seconds | Whole seconds before it can be cast again. |
| Strength against players | % | How much of its damage the spell deals to other players. 100 is all of it. Creatures, healing and shields are not affected. |
| Cast while moving | switch | Off: the caster must stand still, moving cancels the cast, and the cast can be interrupted. |

### Looks

| Field | Notes |
| --- | --- |
| Particles | A list of particle names drawn behind the projectile, or over the ground an area spell marks. What a trail gave off fades out after the hit. Particles are made in the [Particle Editor](#/tools/particle-editor). |

## Targeting tab

### Area

| Field | Unit | Notes |
| --- | --- | --- |
| Area radius | pixels | Leave at 0 for a spell that hits one target. With ground targeting off, the spell is cast around the caster and hits everyone within this distance. With it on, this is the size of the circle. |
| Ground targeted | switch | The caster clicks a spot on the ground instead of picking a target. |
| Ground duration | seconds | How long the area stays on the ground, hitting everyone inside once a second. 0 leaves no zone. Works for ground targeted spells and for areas around the caster. |
| Thrown | switch | The projectile arcs through the air to the spot. |

### Movement

| Field | Unit | Notes |
| --- | --- | --- |
| Charge distance | pixels | The caster dashes up to this far toward the target, stopping just short of them. 0 for no dash. |
| Teleport behind | switch | The caster blinks to behind the target. |

## Effects tab

A spell can carry several effects. Each type can be added once, except **Change a stat for a time**, once for each stat on the target and once on the caster, and **Increased on a target that is**, once for each state. Each effect is a card titled "Effect N" with its type. "Add effect" adds one, and each card shows only the fields its type uses.

| Type | What it does |
| --- | --- |
| Damage over time | Hurts the target every tick |
| Heal over time | Heals the target every tick |
| Absorb shield | A shield that soaks up damage before health is touched |
| Stun | The target cannot move or cast |
| Slow | The target moves slower. The strongest slow on a target wins. |
| Vanish | Hides the target from everyone but admins and their party. Damage or a hostile cast breaks it. |
| Interrupt | Stops a cast in progress and locks the target's spells |
| Visual only | Plays particles on the target, colors its body, makes it see-through, or gives it a soft edge, for a time. No effect on the game. |
| Taunt | Forces a creature to attack the caster. Does nothing to players. **Threat lead %** is how far above everyone else's threat the caster is put, so the creature stays on them when it ends. |
| Feign death | The caster drops off the threat list of every creature they are fighting. Higher level creatures can resist. |
| Threat change | Changes the caster's threat on the creature hit, or on every creature they are fighting when cast on themself |
| Fill the resource | The caster gets this much of their subclass's resource. Does nothing for a caster without one. |
| Spend the resource | Uses up all of the caster's resource. The spell has its full effect with all of it, and is reduced by the share that is missing. A caster without a resource always has the full effect. |
| Increased on a target that is | More damage or healing on a target in a state |
| Drain | Heals the caster by a share of the damage dealt |
| Change a stat for a time | Raises or lowers something about the target for a time. On a spell that harms, a change for the better goes to the caster instead. |
| Splash | The damage also hits every enemy around the target |
| Chain | Jumps from the target to the nearest enemy in the fight, and on from there. Nobody is hit twice. |
| Many strikes | The spell falls apart into strikes of the same size, dealt in turn to the target and the enemies in the fight near it |
| Spread damage over time | Puts the caster's damage over time on the target on every enemy in the fight near it too |
| Jump on death | When a creature dies with this spell's damage over time on it, what is left of it goes to the nearest enemy in the fight |
| Set off damage over time | Ends the caster's damage over time on the target, and adds the damage it had left to the hit |
| Heal by a share of health | Heals the target by a share of its most health, on top of what the spell heals |
| Heal back damage taken | Heals the target by a share of the damage it took a moment ago |
| Heal in need | The target carries a heal that works by itself the moment its health falls too low |
| Costs health | The caster pays with their health too. It never takes the last of it. |
| Increased by how many it hits | For a spell that hits an area or falls apart into strikes |
| Increased damage over time | In its second half, or while the target walks |
| Faster damage over time | The caster's damage over time on the target ticks faster for a while. It does not end sooner. |
| Carrier | For a while every enemy that comes near the target catches the caster's damage over time from it |
| Mark | The target is under the spell for a time. By itself that does nothing: other effects can ask for it. |
| Death fills the resource | When the target dies under the spell's damage over time, the caster gets some of their resource |
| Ready again after a kill | When the spell kills its target, it can be cast again at once |
| Put damage off | A share of the damage the target takes comes in even parts afterwards. It can kill. |
| Written down, paid at once | A share of the damage the caster deals to the target is added up, and dealt at once when the time is over |
| Answers whoever strikes | Whoever strikes the target gets a spell of the caster's back |
| Link to the caster | The target takes a share of the damage the caster takes |
| Share damage | The caster's minions, enemies linked to the caster, or the party members the spell reached, take a part of the damage the target takes |
| Shortens the next harm | The next harmful effect on the target lasts less long |
| Take off help | Takes shields, healing over time and changed stats off the target |
| Bottles damage over time | Takes the caster's damage over time of one spell off the target. The next cast of that spell puts all of it on its target. |
| Counts as another spell | The target counts as under another spell of the caster's too |
| Afterwards | When the time is over, a stat of the target changes for a time |
| Another spell lands too | Another spell of the caster's lands with it, on the target or on others. One that nobody learns lands with all of its effects. |
| Way back | The first cast marks where the caster stands. Cast again while the mark lasts, it brings the caster back there. |
| Uses a corpse | Increases the spell with a corpse near, or needs one |
| Leaves something on the ground | Where the spell hits, a share of a spell stays on the ground for a time |
| In a line | The area is a line that goes out from the caster. Its length is the spell's radius. |
| Stays around the caster | An area that stays goes where the caster goes |
| Drifts | An area that stays moves over the ground, forward or toward the nearest enemy |
| Turns into another area | When the caster casts a named spell on it, an area that stays turns into the area of another |
| Lies in wait | An area that stays does nothing until an enemy walks into it. Then it hits everyone in it once and is gone. |
| Used up | An area that heals does so only for the hurt, and is gone after so many heals |
| Calls minions | Creatures fight for the caster for a time. Pick the creature by name: it gives its look, its attack speed and whether it fights from afar. |
| Commands minions | The caster's minions attack the target |
| Enemies lose their target | Enemy players near the caster no longer have them as their target |
| Holds on to the target | For a spell that comes again and again: the caster goes where the target goes |
| Damage from the health paid | The damage is a share of the health the spell cost |
| Strikes later | When the time is over, another spell hits the target. The caster can appear behind it first. |
| Reduces a cooldown | Shortens what is left of the cooldown of another spell of the caster |
| Makes flee | Creatures run away from the caster for a time. Players are pushed away instead. |
| Deaths set it off | For an area that stays: every minion of the caster and every enemy that dies in it sets off the damage around that spot |
| Minions leap | The minions of the caster are beside the target at once, attack it and slow it |
| One leads the others | The nearest minion leads for a time, and the others near it deal more damage |
| Rides a minion | The caster rides one of their minions for a time |
| Cast again to end it | While what the spell gave the caster lasts, casting it again ends it. |
| Collects the resource | An area that fills with the resource while the caster damages enemies in it, until they fetch it |
| Flows across | The area is a long strip that carries enemies along |
| Bursts a minion | One of the caster's minions is used up, and the spell's area is around it |
| Echo | For a ground spell that stays: each time the caster casts the named spell, every enemy in the area is hit as well |
| Cleanse | Takes harmful effects off the target, the ones with the longest left first |
| Heal when hit | The next hits on the target each heal it |
| Step | The caster is somewhere else at once: straight ahead, backward, beside the target, behind it, or in its place while the target takes the caster's. Walls stop it. |
| Extend what is on the target | Adds time to what the caster's spells left on the target |
| Damage over time does not run out | The spell's damage over time stays for as long as its target is low on health |
| Hits become critical | The caster's next hits on the target are critical hits |
| Bound to a doll | A share of the damage the caster deals to others is dealt to the target too |
| Sets off an area | The caster's area of another spell deals what it has left at once, where the spell hits it, and is gone |
| Joins another spell | For a time, each cast of a spell of the caster's also gives its target a second one |
| Gathers strikes | For a time, each cast of a spell of the caster's adds a strike that waits. When the time is over they all strike whoever that spell hit last. |
| Comes again and again | The spell lands once, and anew every so often while the caster keeps casting it |
| Bursts at its end | An area that stays does nothing until its time is over. Then it hits everyone in it once. |
| Leaves a trail | For a spell with a step whose area stays: the area is the way the caster went |
| A wall | An area that stays is a line across the caster's aim, and hits whoever crosses it |
| Waits for a cast | What the spell leaves on a target lands on an enemy in its area that casts a spell, once for each |
| Closes in | Enemies in the area cannot target anyone outside of it |
| Opens a passage | A second area opens where the caster stands. The caster and their party go from one to the other by walking into it. |
| Stronger each time | Each hit of an area that stays makes the next one on the same target stronger |
| Refuses the next harmful spell | The next harmful spell cast on the target has no effect |
| Saves from death | The first time the target would die, it is healed instead |
| Healing is shared | A share of the caster's healing on the target also heals the party members near it |
| Gives damage back | Whoever strikes the target takes a share of the damage of the blow, players less of it |
| Binds linked enemies | A share of the damage one linked enemy takes is dealt to the others |
| Takes over harm | Every harmful effect on the target goes to the caster, who can be healed for each |
| Damage over time goes on | The caster's damage over time on the target does not run out while the caster stays near |
| Damage over time reduces cooldowns | Each time the caster's damage over time hits, the subclass's other spells are ready earlier |
| Keeps a spell going | Another spell on the caster does not end while they deal damage, but the damage they take grows |
| Throws an enemy there | For a spell aimed at the ground: an enemy near the caster is thrown to the spot first |
| Shelters from outside | In an area that stays, the caster and their party take less damage from enemies who are not in it |
| Strikes with the caster | Damage the caster deals to the target makes a spell strike it |
| Nothing but one spell | For a time the caster can cast only one of their spells |
| A line to an area | A line runs between the caster and their area of another spell, and hits every enemy that touches it |
| Blows up an area | The spell hits everyone around the caster's area of another spell, which is gone then |
| Also those on the way | The spell also hits the enemies between the caster and the target |
| Stores damage | Damage the target takes is added up, and dealt to every enemy near when the time is over |
| A solid stone | An area that stays is a stone: nobody can walk or cast through it |
| The shield strikes back | A share of what the spell's absorb shield takes is dealt to the attacker |
| Push or pull | Throws the target away from the caster, or pulls it in. Walls stop it. Creatures marked **Immune to push and pull** in the [Creature Editor](#/tools/creature-editor) stay where they are. |

Common effect fields:

| Field | Applies to | Notes |
| --- | --- | --- |
| Duration | Timed effects | Seconds, up to 3600, two decimals |
| Damage or Healing per tick | Over time effects | Per tick and per stack. The caster's damage stat adds a share on top. |
| Tick every | Over time effects | Seconds between ticks, from 0.25 |
| Stacks | Over time effects | Casting again adds a stack instead of only restarting the timer |
| Most stacks | Over time effects, when Stacks is on | 1 to 100. Each stack ticks for the full amount. |
| Absorbs | Absorb shield | Damage soaked up before it breaks. Never more than the target's max health. |
| Slow | Slow | Percent, 1 to 99. 50 halves movement speed. |
| Adds up to % | Slow | Each hit adds the slow again, up to this. 0: it does not add up. |
| Threat | Threat change | Percent, from -100 to 1000. -50 halves the caster's threat, -100 clears it, 100 doubles it. |
| Least needed | Spend the resource | With less than this the spell cannot be cast |
| When | Most effects | What the target has to be for the effect to happen to it. **Always** by default. |
| State | Increased on a target that is | Slowed, stunned, slowed or stunned, walking, low on health, or under the caster's damage over time. **Below health %** shows for low on health. |
| Only on such targets | Increased on a target that is | Every other target is left alone |
| Ends the state | Increased on a target that is | The slow, the stun or the damage over time is over once the spell has hit |
| What changes | Change a stat for a time | Damage dealt, damage taken, healing done, healing from own damage over time, most health, armor, avoidance, walking speed or cast time, each by a percent. Or, with no percent: cannot be stunned, cannot be slowed, cannot be rooted, is not affected by harmful areas on the ground, takes no damage, cannot fall below 1 health. |
| Radius | Splash, Chain, Many strikes, Spread damage over time, Jump on death | Pixels, 1 to 2000 |
| Reduced by % for each jump | Chain | 0 to 100. 20 takes a fifth off at every jump. |
| Strikes | Many strikes | 0 to 50. 0 is one for each of the resource the spell used up. |
| Spell | Echo | The spell that sets it off. Any rank of it does. |
| Distance | Step, Push or pull | Pixels, up to 2000. For a push, less than 0 pulls the target to the caster. |
| Particles on the target | Most effects | Shown on the affected player or creature while the effect lasts. The game setting **Spell particles on one target** limits how many different ones show at once. |

The card **As it is saved** at the bottom of the tab shows the effects exactly as the server stores them, as JSON. It follows what you change above and cannot be edited directly.

## Plugin spells

Spells registered by a plugin live in memory only. The editor lists them, marks them "Plugin spell" and opens them read-only, with a banner offering "Duplicate it". Delete takes one out of the running game, but its plugin adds it again when the server next starts. The copy is a normal database spell you can edit and save. See [Plugins](#/engine/plugins).

## Saving

The window checks each field with the server's own rules before sending, so most mistakes are caught as you type. Problems are listed at the top of the page and marked on the field and on its tab.

| Action | Packet | Server behaviour |
| --- | --- | --- |
| Open, reload | `SPELL_EDITOR_LIST` | Sends the rules, icons, particles and spell count |
| Search | `SPELL_EDITOR_SEARCH` | Returns matching spells |
| Save | `SPELL_EDITOR_SAVE` | Validates, writes the `spells` row, then refreshes the spell cache |
| Delete | `SPELL_EDITOR_DELETE` | Deletes the row and everything that refers to the spell |
| Learn | `SPELL_EDITOR_LEARN` | Adds the spell to your own character |

Open and reload are answered with `SPELL_EDITOR_DATA` and a search with `SPELL_EDITOR_RESULTS`. Save, Delete and Learn are answered with `SPELL_EDITOR_RESULT`. After a successful change the server also sends `SPELL_EDITOR_UPDATED` to every other player who may have the editor open, so their lists reload.

:::warning Delete always goes through
A spell is deleted whatever still uses it, after one confirmation, and it cannot be undone:

- Every player who learned it forgets it, online or not. It leaves their spell book and hotbar at once. A player who knows a lower rank has that one again.
- Every creature ability that casts it is removed.
- Every class that teaches it stops teaching it.
- The rank above it becomes the next rank of the one below it. When the first rank is deleted, the second becomes the first, and the spell shows under its name.

A message says how many players, creatures and classes had it.
:::

## Tips

- Start from a spell that is close to what you want and use Duplicate. It is faster than filling a new one and it keeps a working baseline.
- Use Learn straight after the first save, then tune numbers and save again. Changes apply to the spell you already know.
- Keep Damage at 0 for pure utility spells and let the effects do the work.
- An area that stays needs two things: an Area radius above 0 and a Ground duration above 0. With Ground targeted on, the player picks where it goes; without, it is left where they stand.
- If a save is refused with no field marked, read the list at the top of the page. It holds the problems that are not about one field.
