# Macros

All API methods are available after Foundry is ready:

```js
const api = game.talentPoints;
```

`game.modules.get("talent-points").api` and `.API` point at the same object.

## Find a tree

Trees are ordinary journals.

```js
const trees = api.listTrees();
console.log(trees.map((tree) => ({ name: tree.name, id: tree.id, talents: tree.talents.length })));
```

## Give points

Grant 2 points to the selected tree:

```js
await api.grantPoints(actor, 2);
```

Grant points to a specific tree by UUID:

```js
await api.grantPoints(actor, 3, "JournalEntry.abc123");
```

Set the unspent points instead of adding:

```js
await api.setPoints(actor, 5, "JournalEntry.abc123");
```

## Read progress

```js
const progress = await api.getProgress(actor);
ui.notifications.info(`Points left: ${progress.points}, spent: ${progress.spent}, earned: ${progress.earned}`);
```

`getProgress` returns:

```ts
{
  points: number;      // unspent
  spent: number;       // spent in this tree
  earned: number;      // points + spent
  groupSpent: Record<string, number>;
  maxReachable: number;
}
```

## Reset one talent

Set the invested points for one talent. Unspent points are adjusted automatically:

```js
await api.setTalentPoints(
  actor,
  "JournalEntry.abc123.JournalEntryPage.def456",
  0,
  "JournalEntry.abc123",
);
```

Refund two ranks instead of all of them:

```js
const talentId = "JournalEntry.abc123.JournalEntryPage.def456";
const treeUuid = "JournalEntry.abc123";
const state = await api.getState(actor, treeUuid);
const current = state.talents[talentId] ?? 0;

await api.setTalentPoints(actor, talentId, Math.max(0, current - 2), treeUuid);
```

`setTalentPoints` is a raw helper: it does not check prerequisites or refund locks, so it is safe for GM awards and repairs but should not be used as a player-facing action. Player clicks always go through the rules engine.

## Milestone award

Award one point every time the actor reaches a new level. Store the last seen level on the actor:

```js
const lastLevel = actor.getFlag("talent-points", "lastAwardedLevel") ?? 0;
const level = actor.system?.attributes?.level?.value ?? 0;

if (level > lastLevel) {
  const gained = level - lastLevel;
  await api.grantPoints(actor, gained);
  await actor.setFlag("talent-points", "lastAwardedLevel", level);
  ui.notifications.info(`${actor.name} gained ${gained} talent point(s).`);
}
```

Put that in a macro and run it after a rest or a level-up, or attach it to a system hook.

## Award based on an item

```js
const hasTome = actor.items.some((item) => item.name === "Tome of Talent");
if (hasTome) {
  await api.grantPoints(actor, 1);
  ui.notifications.info("The tome grants one talent point.");
}
```

## Open the UI

```js
api.open(actor);
```

## Inspect allocation rules without changing state

```js
const tree = api.listTrees()[0];
const engine = new api.TalentEngine({
  tree,
  state: await api.getState(actor, tree.id),
  actor,
});

await engine.prepare();

for (const talent of tree.talents) {
  const check = await engine.canAllocate(talent.id);
  console.log(talent.name, check.allowed, check.reasons);
}
```

`TalentEngine` is also exported from the source. It does not persist anything.

## Compatibility helpers

The original module exposed `grantSkillPoints` and `getSkillTreePoints`. They remain available:

```js
await api.grantSkillPoints(actor, 2, { skillTree: journal });
const points = await api.getSkillTreePoints(actor, journal.uuid);
```
