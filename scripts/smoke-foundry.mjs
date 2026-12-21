/**
 * Loads the built bundle with minimal Foundry globals.
 *
 * This is not a Foundry replacement. It catches the most common packaging
 * mistakes: broken imports, top-level ReferenceErrors, hooks that never
 * register, and an API that is not attached to the module.
 *
 * Run `npm run build` first, then `node scripts/smoke-foundry.mjs`.
 */
import { pathToFileURL } from "node:url";
import path from "node:path";

const hooks = new Map();

globalThis.Hooks = {
  on(event, fn) {
    if (!hooks.has(event)) hooks.set(event, []);
    hooks.get(event).push(fn);
  },
  once(event, fn) {
    if (!hooks.has(event)) hooks.set(event, []);
    hooks.get(event).push(fn);
  },
};

class ApplicationV2 {}
class HandlebarsApplicationMixin extends ApplicationV2 {}

globalThis.foundry = {
  utils: {
    randomID: () => "mock-id",
    escapeHTML: (value) => String(value),
  },
  applications: {
    api: {
      ApplicationV2,
      HandlebarsApplicationMixin: () => HandlebarsApplicationMixin,
      DialogV2: { confirm: async () => true },
    },
    apps: { DocumentOwnershipConfig: class {} },
    ux: { TextEditor: { implementation: { enrichHTML: async (html) => html } } },
    instances: new Map(),
  },
  audio: { AudioHelper: { play() {} } },
};

globalThis.CONST = { DOCUMENT_OWNERSHIP_LEVELS: { OBSERVER: 2 } };
globalThis.JournalEntry = { implementation: { create: async () => ({}) } };
globalThis.Item = { implementation: { create: async () => ({}) } };
globalThis.fromUuid = async () => null;
globalThis.fromUuidSync = () => null;
globalThis.renderTemplate = async () => "";
globalThis.Handlebars = {};
globalThis.TextEditor = {};

const page = {
  uuid: "JournalEntry.tree.JournalEntryPage.t1",
  name: "Talent 1",
  src: "icons/svg/aura.svg",
  text: { content: "" },
  flags: {
    "talent-points": { groupId: "g1", row: 0, col: 0, maxPoints: 2 },
  },
  update: async () => {},
  setFlag: async () => {},
  delete: async () => {},
};

const journal = {
  uuid: "JournalEntry.tree",
  name: "Test Tree",
  sort: 0,
  isOwner: true,
  pages: [page],
  flags: {
    "talent-points": {
      isTalentTree: true,
      groups: [
        {
          id: "g1",
          name: "Group 1",
          color: "#ffffff",
          minRows: 1,
          minCols: 1,
        },
      ],
      linkedTalentRule: "some",
      multipleItemsRule: "all",
      style: "square",
      independentPoints: false,
    },
  },
  testUserPermission: () => true,
  getFlag(scope, key) {
    return key ? this.flags[scope]?.[key] : this.flags[scope];
  },
};

const actorFlags = {};
const actor = {
  name: "Hero",
  flags: actorFlags,
  items: [],
  getFlag(scope, key) {
    return key ? actorFlags[scope]?.[key] : actorFlags[scope];
  },
  async setFlag(scope, key, value) {
    actorFlags[scope] ??= {};
    actorFlags[scope][key] = value;
  },
};

const moduleRecord = { api: undefined, API: undefined };
globalThis.game = {
  modules: new Map([["talent-points", moduleRecord]]),
  user: { isGM: true, isOwner: true },
  i18n: { localize: (key) => key, format: (key) => key },
  journal: [journal],
  settings: {
    register() {},
    registerMenu() {},
    get: () => false,
  },
};
globalThis.ui = { notifications: { info() {}, warn() {}, error() {} } };

const bundle = pathToFileURL(path.resolve("dist/talent-points.js")).href;
await import(bundle);

for (const [event, callbacks] of hooks) {
  for (const callback of callbacks) {
    if (event === "init" || event === "ready") await callback();
  }
}

const api = globalThis.game.talentPoints;
if (!api) throw new Error("game.talentPoints was not registered");

const expected = [
  "grantPoints",
  "getPoints",
  "setPoints",
  "getProgress",
  "getState",
  "setTalentPoints",
  "listTrees",
  "createTree",
  "open",
  "TalentEngine",
];
for (const key of expected) {
  if (!(key in api)) throw new Error(`Missing API method: ${key}`);
}

if (moduleRecord.api !== api) throw new Error("module.api was not set");
if (moduleRecord.API !== api) throw new Error("module.API was not set");
if (hooks.size === 0) throw new Error("No hooks registered");

const trees = api.listTrees();
if (trees.length !== 1) throw new Error(`Expected 1 tree, got ${trees.length}`);
if (trees[0].talents.length !== 1) throw new Error("Talent page was not read");

await api.grantPoints(actor, 3);
if (actorFlags["talent-points"].progression.sharedPoints !== 3) {
  throw new Error("Shared points were not written to the actor flag");
}

await api.setTalentPoints(actor, page.uuid, 2);
const progress = await api.getProgress(actor, journal.uuid);
if (progress.points !== 1) throw new Error(`Expected 1 unspent point, got ${progress.points}`);
if (progress.spent !== 2) throw new Error(`Expected 2 spent points, got ${progress.spent}`);
if (progress.earned !== 3) throw new Error(`Expected 3 earned points, got ${progress.earned}`);

console.log("Bundle loaded, hooks registered and API round-trip passed.");
console.log("Hooks:", [...hooks.keys()].join(", "));
