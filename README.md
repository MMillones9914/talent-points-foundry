# Talent Points

Free, system-agnostic talent trees for **Foundry VTT** (v12–v14), written in **TypeScript**, rendered with **Handlebars** templates, and styled with **SCSS** compiled to CSS at build time.

Talent Points is a clean-room reimplementation of the ideas behind paid/ supporter-only skill-tree modules. It has no signature check, no paywall and no runtime dependency beyond Foundry VTT itself.

> **Design goal:** keep the rules testable and reusable. All talent mechanics live in `src/core` as pure TypeScript. Foundry documents, flags, items, sounds and applications are adapters around that core.

---

## Features

- Talent trees stored in ordinary **JournalEntry** documents.
- Talents stored as **JournalEntryPage** documents, so you can write descriptions with Foundry's rich text editor.
- Groups with colour, background image, blur, unlock sound, and minimum grid size.
- Point pools: shared between trees or independent per tree.
- Multi-rank talents and item tiers.
- Requirements:
  - attribute comparisons (`=`, `!=`, `>`, `<`, `>=`, `<=`),
  - minimum points spent in a group,
  - required talents with `some`, `all` or a numeric rule,
  - lockout talents,
  - mutual exclusion between talents sharing prerequisites,
  - optional async condition scripts and on-unlock scripts.
- Drag talents to link them, drag items to create linked talents.
- Automatic item granting/removal based on rank and tier.
- Unlock sounds, per-talent or per-group.
- GM manager for creating, editing, deleting trees and permissions.
- Public, typed API for macros and other modules.
- English and Spanish localization.
- MIT licensed.

---

## Build

The repository ships source only. You need Node.js 18+ to build the module bundle.

```bash
npm install
npm run build
```

That creates `dist/talent-points.js` (plus a source map). For development:

```bash
npm run watch
```

Useful checks:

```bash
npm run typecheck   # TypeScript, no emit
npm run test        # pure domain rules, no Foundry needed
npm run smoke       # load the built bundle with mocked Foundry globals
npm run check       # typecheck + tests + build + smoke
```

Copy the whole `TalentPoints` folder into your Foundry `Data/modules/talent-points` directory. The manifest points at `dist/talent-points.js`, so the module will not load until it has been built.

### Project layout

```
TalentPoints/
├── module.json                 Foundry manifest
├── package.json                build scripts and dev dependencies
├── tsconfig.json               strict TypeScript configuration
├── scripts/build.mjs           esbuild bundler
├── scripts/test-core.mjs       domain test suite (Node only)
├── scripts/smoke-foundry.mjs   bundle load + API round-trip with mocks
├── src/
│   ├── constants.ts            module id, flags, shared constants
│   ├── core/                   pure domain logic (no Foundry imports)
│   │   ├── types.ts
│   │   ├── defaults.ts
│   │   ├── grid.ts
│   │   ├── requirements.ts
│   │   ├── rules.ts
│   │   ├── scripts.ts
│   │   └── engine.ts
│   ├── foundry/                Foundry adapters
│   │   ├── utils.ts
│   │   ├── tree-repository.ts  JournalEntry <-> TalentTreeDefinition
│   │   ├── actor-store.ts      actor flags <-> ProgressionState
│   │   ├── effects.ts          items, sounds, unlock scripts
│   │   ├── header-buttons.ts   actor/journal sheet buttons
│   │   └── apps/               ApplicationV2 + Handlebars apps
│   ├── api.ts                  public macro/module API
│   ├── settings.ts             settings registration
│   └── main.ts                 entry point and hooks
├── templates/                  Handlebars templates
├── languages/                  en + es
├── styles/                     SCSS sources (_tokens, _base, _toolbar, ...)
│   └── talent-points.scss      entry point -> dist/talent-points.css
├── dist/                       built JS + CSS consumed by Foundry
└── docs/                       architecture and reverse-engineering notes
```

---

## Using the module

### As a GM

1. Open **Game Settings → Configure Settings → Talent Points → Open Talent Manager**.
2. Create a talent tree.
3. Click **Edit** and configure the tree rules.
4. Click **New Group** to create a column.
5. Click an empty cell to create a talent.
6. Drag a talent onto another talent to make it a prerequisite.
7. Drag an item from a compendium or the sidebar onto an empty cell to create a talent that grants that item. The new talent is linked to the closest existing talent so it is immediately reachable.
8. Drag a talent page from the journal's page list onto the grid to move or link it, just like dragging a node inside the editor.
9. Right-click a talent to delete it.
10. Set permissions on the journal so players can observe the tree.
11. Open an actor sheet and use the **Talent Tree** header button.

### As a player

Open your actor and click **Talent Tree**.

- **Left click** a talent to spend one point.
- **Right click** a talent to refund one point.
- The large number is your unspent points.
- The small badge is your total earned points.

Availability is recomputed before every allocation, so requirements, lockouts and script conditions always reflect the current actor state.

---

## Data model

### Tree document

A tree is a `JournalEntry` with `flags.talent-points.isTalentTree = true`. Its module flags hold:

```jsonc
{
  "isTalentTree": true,
  "description": "...",
  "groups": [
    {
      "id": "group-id",
      "name": "Combat",
      "color": "#c0504d",
      "image": "worlds/.../combat.webp",
      "blurBackground": true,
      "sound": "sounds/unlock.ogg",
      "minRows": 5,
      "minCols": 3
    }
  ],
  "linkedTalentRule": "some",
  "multipleItemsRule": "all",
  "style": "square",
  "independentPoints": false,
  "showPointsInGroup": true,
  "pointsImage": ""
}
```

### Talent page

Each talent is a `JournalEntryPage` with a module flag object:

```jsonc
{
  "groupId": "group-id",
  "row": 0,
  "col": 1,
  "maxPoints": 3,
  "allowIncompleteProgression": 0,
  "minimumPointsInGroup": 2,
  "requirements": [
    { "label": "Level 5", "attribute": "attributes.level.value", "operator": "greater-or-equals", "value": 5 }
  ],
  "requiredTalents": ["JournalEntry.abc.JournalEntryPage.def"],
  "linkedTalentRule": "some",
  "lockoutTalents": [],
  "mutualExclusion": 0,
  "conditionScript": "",
  "onUnlockScript": "",
  "itemUuids": [],
  "color": "",
  "style": "default",
  "sound": ""
}
```

Talent ids are page UUIDs. That makes them stable and lets you link talents across the tree.

### Actor progression

Progress is stored in one actor flag:

```jsonc
{
  "flags": {
    "talent-points": {
      "progression": {
        "selectedTalentTree": "JournalEntry.abc",
        "sharedPoints": 4,
        "trees": {
          "JournalEntry.abc": {
            "points": 0,
            "talents": {
              "JournalEntry.abc.JournalEntryPage.def": 2
            }
          }
        }
      }
    }
  }
}
```

`sharedPoints` is used when `independentPoints` is false. `trees[treeId].points` is used when it is true.

---

## Public API

After Foundry is ready, the API is available as:

```js
const api = game.modules.get("talent-points").api; // or .API
// or
const api = game.talentPoints;
```

### Examples

Grant 2 points:

```js
await game.talentPoints.grantPoints(actor, 2);
```

Set points for a specific tree:

```js
await game.talentPoints.setPoints(actor, 5, treeUuid);
```

Read progress:

```js
const progress = await game.talentPoints.getProgress(actor, treeUuid);
console.log(progress.points, progress.spent, progress.earned, progress.groupSpent);
```

Read the raw state:

```js
const state = await game.talentPoints.getState(actor, treeUuid);
```

Set one talent's invested points (GM/automation helper, skips rule checks):

```js
await game.talentPoints.setTalentPoints(actor, talentId, 0, treeUuid);
```

List trees:

```js
for (const tree of game.talentPoints.listTrees()) {
  console.log(tree.id, tree.name, tree.talents.length);
}
```

Create a tree:

```js
const repository = await game.talentPoints.createTree("My Tree", "Optional description");
```

Open the actor UI:

```js
game.talentPoints.open(actor);
```

Compatibility helpers matching the original Skill Tree API:

```js
await game.talentPoints.grantSkillPoints(actor, 3, { skillTree: journal });
const groups = await game.talentPoints.getSkillTreePoints(actor, journalUuid);
```

More examples: [docs/macros.md](docs/macros.md).

### Using the engine from another module

The supported integration route is `game.talentPoints`. If you vendor `src/core` into your own module (or bundle it with your build), the domain layer can also be imported directly:

```ts
import { TalentEngine } from "./vendor/talent-points/core/index";

const engine = new TalentEngine({ tree, state, actor });
await engine.prepare();

const result = await engine.tryAllocate(talentId);
if (result.allowed) {
  await myOwnStorage.save(actor, result.state);
}
```

The engine never touches Foundry documents. You provide the tree definition, the progression state, and optionally an actor plus custom condition runner.

---

## Extending

### Add a custom rule

1. Add the rule to `TalentDefinition` in `src/core/types.ts`.
2. Implement it in `src/core/rules.ts` or `src/core/engine.ts`.
3. Expose it in the editor form in `src/foundry/apps/talent-tree-editor.ts`.
4. Persist it in `src/foundry/tree-repository.ts` (`serializeTalent` and `pageToTalent`).

### Add a custom effect

Implement it in `src/foundry/effects.ts` and call it from `applyTalentChange`.

### Replace the storage layer

The repository class and actor store are deliberately the only Foundry-aware persistence code. You can swap them for a compendium, a socket-backed store, or a different document type without changing the rules engine.

### Scripts

Condition scripts receive:

```
actor, talent, group, tree, engine, state, skill, skillTree, skillHelper
```

`skill`, `skillTree` and `skillHelper` are compatibility aliases. A condition script may simply return a boolean expression:

```js
@attributes.level.value >= 5
```

`@path` expands to `actor.system.path`.

On-unlock scripts receive the same arguments and run after each successful allocation or refund. `skill`, `skillTree` and `skillHelper` are compatibility aliases; `skillHelper` exposes `points`, `tier`, `isUnlocked`, `skillData` and `skillTreeData` like the original object. Only GMs can edit scripts; treat them as trusted world code.

---

## Localization

- `languages/en.json`
- `languages/es.json`

All UI strings are namespaced under `talent-points.*`. Add another language by copying `en.json`, translating values, and adding it to `module.json`.

---

## Compatibility

- Foundry VTT v12, v13 and v14 (`compatibility.minimum = "12"`, `verified = "14"`).
- System agnostic. Requirements read actor data through a path resolver.
- The module does **not** read or write the original `skill-tree` flags, so both modules can coexist. Migration is intentionally manual: re-create trees, or write a small macro that maps the old flags into this module's schema.

See [docs/reverse-engineering.md](docs/reverse-engineering.md) for the mapping from the original module.

---

## License

MIT. See [LICENSE](LICENSE).
