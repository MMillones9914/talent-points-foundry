# Talent rules

This document describes every rule implemented by `TalentEngine` and the order in which it is applied.

## Unspent points

A progression state has a number of unspent points:

```ts
interface ProgressionState {
  points: number;
  talents: Record<TalentId, number>;
}
```

- Spending a point decreases `points` by 1 and increases `talents[talentId]` by 1.
- Refunding a point increases `points` by 1 and decreases `talents[talentId]` by 1.
- A talent entry is removed when it reaches 0.
- `earned = points + spent`.

### Shared vs independent points

- `independentPoints = false` (default): every tree uses `sharedPoints`.
- `independentPoints = true`: each tree uses `trees[treeId].points`.

## Unlock

A talent is **unlocked** when it can be used as a prerequisite:

1. If `allowIncompleteProgression > 0` and `spent >= allowIncompleteProgression`, it is unlocked.
2. Otherwise, if the talent is tiered (`itemUuids.length > 1` and `maxPoints > 1`), it is unlocked at `spent >= 1`.
3. Otherwise, it is unlocked at `spent >= maxPoints`.

This mirrors the original module.

## Allocation checks

`canAllocate` returns allowed only if **all** of these pass:

| Check | Reason |
| --- | --- |
| Caller policy allows allocation | `not-allowed` |
| At least one unspent point | `no-points` |
| `spent < maxPoints` | `max-points` |
| Every attribute requirement passes | `requirements` |
| Group spent >= `minimumPointsInGroup` | `minimum-group-points` |
| Condition script returns true | `condition` |
| No lockout talent is unlocked | `locked-out` |
| Required-talent rule passes | `missing-required-talents` |
| Mutual exclusion limit is not reached | `mutual-exclusion` |

Reasons are deduplicated and returned in the result.

## Attribute requirements

A requirement has a label, an optional attribute path, an operator and a value.

```jsonc
{
  "label": "Level 5",
  "attribute": "attributes.level.value",
  "operator": "greater-or-equals",
  "value": 5
}
```

Operators:

| Stored value | Symbol |
| --- | --- |
| `equals` | `=` |
| `not-equals` | `!=` |
| `greater-than` | `>` |
| `less-than` | `<` |
| `greater-or-equals` | `>=` |
| `less-or-equals` | `<=` |

The editor accepts one requirement per line:

```
Level | attributes.level.value | >= | 5
Class | details.class | equals | Fighter
```

Values are coerced: `"true"` and `"false"` become booleans, numeric strings become numbers.

## Required talents

`requiredTalents` is a list of talent ids.

`LinkedTalentRule` controls how many must be unlocked:

- `"some"`: at least one.
- `"all"`: all of them.
- a positive number: at least that many.

The rule resolution order is:

1. `talent.linkedTalentRule`, when set to `"some"`, `"all"` or a positive number.
2. `tree.linkedTalentRule`, which is `"some"` or `"all"`.

If a required id no longer exists, it counts as missing.

## Lockout talents

If any talent in `lockoutTalents` is unlocked, this talent is unavailable and is displayed as excluded.

## Mutual exclusion

Applies when `mutualExclusion > 0`.

- Find every other talent that shares at least one entry in `requiredTalents`.
- Count how many of those rivals are unlocked.
- If the count is greater than or equal to the limit, this talent is excluded.

A talent with no required talents cannot be mutually excluded because it has no requirement set to compare.

## Minimum points in a group

Before allocating this talent, the actor must have spent at least `minimumPointsInGroup` points on talents in the same group.

Group spent is calculated from the progression state, not from item ownership or the UI.

## Condition scripts

A condition script is async JavaScript. It receives:

```js
actor, talent, group, tree, engine, state, skill, skillTree, skillHelper
```

The original aliases `skill`, `skillTree` and `skillHelper` are available at the end of the argument list.

- If the script is empty, the condition is true.
- If the script has no `return`, it is wrapped as `return (<script>)`.
- `@path` expands to `actor.system.path`.
- Exceptions are logged and the condition becomes false.

Example:

```js
@attributes.level.value >= 5 && actor.system.attributes.hp.value > 0
```

## Refunds

`canRefund` blocks a refund when:

- policy disallows refunds (`not-allowed`),
- nothing has been spent (`nothing-to-refund`),
- refunding would lock the talent and at least one dependent talent is currently unlocked (`dependency-locked`).

It is always allowed to refund while the talent remains unlocked at the new value:

- tiered talents with `newPoints > 0`,
- talents that still meet `allowIncompleteProgression`.

This is the same behaviour as the original module.

## Item handling

Items are resolved from `itemUuids` in list order.

### Non-tiered

- At `spent >= maxPoints`, grant every item.
- Otherwise remove every item that belongs to this talent.

`allowIncompleteProgression` does **not** grant items early; it only unlocks the talent for prerequisite purposes. This matches the original module.

### Tiered

A talent is tiered when it has more than one item and `maxPoints > 1`.

```ts
pointsPerItem = ceil(maxPoints / itemUuids.length);
tier = ceil(spent / pointsPerItem);
```

- `multipleItemsRule = "all"`: grant every item up to the current tier.
- `multipleItemsRule = "one"`: grant only the item at the current tier and remove the others.

Items are matched by name when adding or removing, so changing an item's name can leave duplicates. Keep item names stable if you rely on automatic removal.

## Sounds

A sound is played when:

- a talent becomes unlocked, or
- new items are granted.

Sound resolution order:

1. `talent.sound`
2. group sound

Refunds do not play the unlock sound.

## On-unlock scripts

`onUnlockScript` runs after every successful allocation **or refund**, matching the original module. It receives the same arguments as condition scripts, plus `spent` is available through `state`.

Use it for side effects that cannot be expressed as items, such as chat messages, active effects written by macros, or currency changes.

The compatibility `skillHelper` argument exposes the most commonly used original
properties: `actor`, `skill`, `talent`, `group`, `skillTree`, `tree`, `engine`,
`state`, `points` (`{ value, max }`), `tier`, `isUnlocked`, `skillData` and
`skillTreeData`.

## Scripts and security

Scripts are executed with `AsyncFunction`, so they have the same privileges as the Foundry client. Only GMs can edit them through the editor. Treat a talent tree journal as trusted world code.
