# Architecture

Talent Points is split into four layers. The dependency direction is always inward: Foundry and UI depend on the core, never the other way around.

```
┌──────────────────────────────────────────────────────────────┐
│ Foundry VTT                                                  │
│  ApplicationV2 apps, Handlebars templates, SCSS, hooks        │
└───────────────────────────────┬──────────────────────────────┘
                                │
┌───────────────────────────────▼──────────────────────────────┐
│ Adapters                                                     │
│  JournalTalentTreeRepository  actor-store  effects  settings │
│  JournalEntry/Page flags, actor flags, items, sounds         │
└───────────────────────────────┬──────────────────────────────┘
                                │
┌───────────────────────────────▼──────────────────────────────┐
│ Domain                                                       │
│  TalentEngine  rules  requirements  grid  scripts  defaults  │
│  Pure TypeScript. No Foundry imports.                         │
└──────────────────────────────────────────────────────────────┘
```

## 1. Domain (`src/core`)

### `types.ts`

All shared interfaces:

- `TalentTreeDefinition`: groups, talents and tree-level rules.
- `TalentDefinition`: one node.
- `ProgressionState`: `{ points, talents }`.
- `TalentStateView`: derived state used by the UI.
- `AllocationResult` / `AllocationOutcome`: rule checks and state transitions.
- `GridLayout`, `GroupLayout`, `TalentEdge`: layout helpers.

### `rules.ts`

Small, composable predicates:

- `getSpent`, `getMaxPoints`, `getIncompleteThreshold`
- `isTalentUnlocked`, `isTieredTalent`, `getTalentTier`
- `getGroupSpent`, `getTreeProgress`
- `getPrerequisiteState`, `getDependentTalents`
- `isLockedOut`, `isMutuallyExcluded`

`isTalentUnlocked` is intentionally explicit:

```ts
if (allowIncompleteProgression && spent >= allowIncompleteProgression) return true;
if (isTieredTalent(talent)) return spent >= 1;
return spent >= maxPoints;
```

Tiered talents unlock as soon as their first tier is reached, which matches the original module.

### `requirements.ts`

Attribute requirements and the default path resolver.

```
Label | attributes.level.value | >= | 5
```

The resolver accepts both `attributes.level.value` and `@attributes.level.value`. When a path is not found at the root it is retried under `system.`.

### `engine.ts`

`TalentEngine` is a state machine around one tree and one actor progression.

```ts
const engine = new TalentEngine({ tree, state, actor });
await engine.prepare();

const check = await engine.canAllocate(talentId);
if (check.allowed) {
  const outcome = await engine.tryAllocate(talentId);
  await saveProgression(actor, tree, outcome.state);
}
```

Responsibilities:

- clone the incoming state (`engine.state` is mutable but isolated),
- evaluate requirements, conditions and prerequisite rules,
- return explicit `AllocationReason[]` instead of a bare boolean,
- produce `becameUnlocked` / `becameLocked` flags so adapters can play sounds and run scripts,
- keep condition script results in a cache after `prepare()`.

The engine does not persist anything. The caller owns persistence and side effects.

## 2. Adapters (`src/foundry`)

### `tree-repository.ts`

`JournalTalentTreeRepository` is the only code that knows how trees are stored.

- `readTalentTree(journal)` → `TalentTreeDefinition`
- `JournalTalentTreeRepository.create(name, description)`
- group CRUD and ordering
- talent CRUD, movement and linking
- `createTalentFromItem(item, position)`

Talent definitions are read from page flags and page rich text; the repository maps the two representations in both directions.

### `actor-store.ts`

Reads and writes `flags.talent-points.progression`.

- `loadProgression(actor, tree)` → `ProgressionState`
- `saveProgression(actor, tree, state)`
- `grantPoints`, `setAvailablePoints`
- compatibility read helpers

This layer is where the shared/independent point-pool decision lives.

### `effects.ts`

Applies the non-rule side effects of a point change:

1. resolve linked item UUIDs,
2. compute the desired items (rank or tier),
3. add/remove items by name, matching the original module's behaviour,
4. play the talent or group sound,
5. run the on-unlock script.

### `header-buttons.ts`

Adds the **Talent Tree** button to actor sheets and the editor button to talent-tree journal sheets. Both ApplicationV2 and legacy header hooks are registered.

### `apps/`

- `talent-points-app.ts` — player/GM view of an actor's tree.
- `talent-tree-editor.ts` — GM editor with groups, drag/drop and link drawing.
- `talent-manager.ts` — tree list, creation, deletion, permissions.
- `form-dialog.ts` — generic typed form dialog shared by the editors.
- `base-app.ts` — ApplicationV2 + Handlebars mixin alias.

## 3. UI templates and SCSS

Handlebars templates are deliberately dumb: they receive precomputed cell objects and only render markup. All rule decisions happen before rendering.

Styles live in `styles/*.scss`. `styles/talent-points.scss` pulls in the partials (`_tokens`, `_base`, `_toolbar`, `_tree`, `_tooltip`, `_manager`, `_forms`, `_responsive`) and `scripts/build.mjs` compiles them to `dist/talent-points.css`, which is the file listed in `module.json`. The generated CSS is committed so Foundry can load the module straight from the repository.

The editor and actor view both draw links by measuring node positions with `getBoundingClientRect()` and inserting an SVG overlay. Old overlays are removed before each redraw so resizing does not duplicate lines.

## 4. Entry point and API

`src/main.ts`:

- registers settings on `init`,
- publishes the API on `ready`,
- registers header buttons.

`src/api.ts` exposes promise-based helpers for macros and other modules:

- `grantPoints`, `setPoints`, `getPoints`, `getProgress`, `getState`
- `listTrees`, `createTree`, `open`
- compatibility helpers `grantSkillPoints`, `getSkillTreePoints`

## State flow after a click

```
click node
  → loadProgression(actor, tree)
  → new TalentEngine(...)
  → await engine.prepare()
  → await engine.tryAllocate(talentId)
      → canAllocate checks every rule
      → state transition
  → saveProgression(actor, tree, outcome.state)
  → applyTalentChange(effects)
  → render app
```

If any check fails, the engine returns the reasons and the app shows a localized warning. No state is saved and no effects run.

## Design decisions

- **Explicit reasons over booleans.** UI can explain why a talent is unavailable.
- **State transition returns the new state.** Callers can persist atomically after checking.
- **No Foundry imports in core.** Rules can be tested with plain objects.
- **Flags, not new document types.** No world schema migration and no custom compendium required.
- **ApplicationV2 only.** No legacy `FormApplication` or `Application` subclassing.
- **Editors use one generic form dialog.** Less duplicated plumbing.
