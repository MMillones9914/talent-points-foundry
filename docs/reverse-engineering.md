# Reverse-engineering notes

This project is a clean-room reimplementation of the mechanics found in the original **Skill Tree** module. It does not include any of the original code, artwork, language text or supporter signature file.

## What the original is

- Foundry VTT module id: `skill-tree`.
- Targets Foundry v14 in its manifest.
- Ships a `signature.json` with a supporter key. That file and the paywall/signature logic are not part of Talent Points.
- Stores trees in `JournalEntry` flags and talents in `JournalEntryPage` flags.
- Renders actors, the editor and the manager with ApplicationV2 + Handlebars.

## File mapping

| Original | Talent Points |
| --- | --- |
| `scripts/main.js` | `src/main.ts`, `src/api.ts` |
| `scripts/settings.js` | `src/settings.ts` |
| `scripts/config.js` | `src/constants.ts` |
| `scripts/lib/utils.js` | `src/foundry/utils.ts`, `src/foundry/apps/base-app.ts` |
| `scripts/lib/socket.js` | not needed; no socket behaviour in the new design |
| `scripts/lib/formBuilder.js` | `src/foundry/apps/form-dialog.ts` |
| `scripts/app/SkillTreeActor.js` | `src/core/engine.ts`, `src/core/rules.ts`, `src/foundry/actor-store.ts`, `src/foundry/effects.ts`, `src/foundry/apps/talent-points-app.ts` |
| `scripts/app/SkillTreeApplication.js` | `src/foundry/tree-repository.ts`, `src/foundry/apps/talent-tree-editor.ts` |
| `scripts/app/SkillTreeManager.js` | `src/foundry/apps/talent-manager.ts` |
| `templates/skill-tree-actor.hbs` | `templates/talent-points-app.hbs` |
| `templates/skill-tree-application.hbs` | `templates/talent-tree-editor.hbs` |
| `templates/skill-tree-manager.hbs` | `templates/talent-manager.hbs` |
| `styles/module.css` | `styles/*.scss` → `dist/talent-points.css` |
| `languages/en.json` | `languages/en.json`, `languages/es.json` |

## Naming

| Original | Talent Points |
| --- | --- |
| `skill-tree` | `talent-points` |
| skill | talent |
| connected skills | required talents |
| lockout skills | lockout talents |
| skill points | talent points |
| `independentSkillPoints` | `independentPoints` |

The rename is deliberate. It makes the code readable as a generic talent system and avoids pretending to be a drop-in replacement for a paid product.

## Flag mapping

### Tree

| Original flag | Talent Points flag |
| --- | --- |
| `isSkillTree` | `isTalentTree` |
| `groups` | `groups` |
| `linkedSkillRule` | `linkedTalentRule` |
| `multipleItemsRule` | `multipleItemsRule` |
| `style` | `style` |
| `independentSkillPoints` | `independentPoints` |
| `showPointsInGroup` | `showPointsInGroup` |
| `pointsImage` | `pointsImage` |

Group objects keep the same shape (`id`, `name`, `color`, `image`, `blurBackground`, `sound`, `minRows`, `minCols`).

### Talent page

| Original flag | Talent Points flag |
| --- | --- |
| `groupId` | `groupId` |
| `row` | `row` |
| `col` | `col` |
| `points` | `maxPoints` |
| `allowIncompleteProgression` | `allowIncompleteProgression` |
| `minimumPointsInGroup` | `minimumPointsInGroup` |
| `requirements` | `requirements` |
| `connectedSkills` | `requiredTalents` |
| `linkedSkillRule` | `linkedTalentRule` |
| `lockoutSkills` | `lockoutTalents` |
| `mutualExclusion` | `mutualExclusion` |
| `conditionScript` | `conditionScript` |
| `onUnlockScript` | `onUnlockScript` |
| `itemUuids` | `itemUuids` |
| `skillStyle` | `style` |
| `sound` | `sound` |

### Actor

| Original | Talent Points |
| --- | --- |
| `flags.skill-tree.skillPoints` | `flags.talent-points.progression.sharedPoints` |
| `flags.skill-tree.skillTreeSkillPoints.<treeId>` | `flags.talent-points.progression.trees.<treeId>.points` |
| `flags.skill-tree.skills` (array) | `flags.talent-points.progression.trees.<treeId>.talents` (map) |
| `flags.skill-tree.selectedSkillTree` | `flags.talent-points.progression.selectedTalentTree` |

The actor progression is normalized into one object. This reduces write amplification and makes it possible to save a whole state atomically.

## Rules preserved

- Unlock at max points, or at `allowIncompleteProgression`.
- Tiered talents unlock at 1 point.
- Tier calculation uses `ceil(max / itemCount)` and `ceil(spent / pointsPerItem)`.
- `some` / `all` / numeric required-talent rules.
- Minimum points in group.
- Attribute requirement operators and path fallback.
- Lockout direction: a talent is blocked when a listed lockout talent is unlocked.
- Mutual exclusion counts unlocked talents that share at least one required talent.
- Refund blocked when it would lock a talent with an unlocked dependent.
- Non-tiered items are granted only at full rank; tiers grant up to the current tier.
- `multipleItemsRule` supports `all` and `one`.
- Sound fallback from talent to group.
- Condition scripts replace `@` with `actor.system.` and are async.
- On-unlock scripts run after successful allocation and refund.

## Intentional differences

- No signature file, no supporter check, no paywall.
- New module id and flag scope, so the original module can stay installed.
- Pure domain layer separate from Foundry.
- Typed allocation results with explicit blocking reasons.
- One normalized actor progression flag instead of several flag paths.
- Generic typed form dialog instead of a dynamic form builder.
- Item sync still matches by name for fidelity, but is isolated in `effects.ts` so it can be improved.
- Header buttons support both current and legacy Foundry hooks.

## Migration

There is no automatic migration because the module ids are different. A migration macro can:

1. Iterate journals with `flags["skill-tree"].isSkillTree`.
2. Create a new journal with `flags["talent-points"]` and map the tree flags.
3. For each original page, create a page in the new journal and map the page flags from the table above.
4. For each actor, read the old point flags and write `flags["talent-points"].progression`.
5. Translate talent ids from old page UUIDs to new page UUIDs when mapping `connectedSkills`, `lockoutSkills` and required talents.

Keep a backup world before attempting migration.
