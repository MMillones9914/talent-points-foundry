/**
 * Runs the pure domain layer outside Foundry.
 *
 * The core is bundled to a temporary ESM file and then imported. This keeps the
 * tests free of a test framework and exercises exactly the code that ships.
 */
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";

const workspace = mkdtempSync(path.join(tmpdir(), "talent-points-test-"));
const outfile = path.join(workspace, "core.mjs");

await build({
  entryPoints: ["src/core/index.ts"],
  bundle: true,
  format: "esm",
  platform: "node",
  outfile,
  logLevel: "silent",
});

const core = await import(pathToFileURL(outfile).href);

/** @type {import("../src/core/types").TalentDefinition} */
function talent(overrides = {}) {
  return {
    id: "t1",
    name: "Talent 1",
    groupId: "g1",
    row: 0,
    col: 0,
    description: "",
    image: "",
    maxPoints: 1,
    allowIncompleteProgression: 0,
    minimumPointsInGroup: 0,
    requirements: [],
    requiredTalents: [],
    linkedTalentRule: 0,
    lockoutTalents: [],
    mutualExclusion: 0,
    conditionScript: "",
    onUnlockScript: "",
    itemUuids: [],
    color: "",
    style: "default",
    sound: "",
    ...overrides,
  };
}

function makeTree(talents, overrides = {}) {
  return {
    id: "tree",
    name: "Test Tree",
    description: "",
    groups: [
      {
        id: "g1",
        name: "Group 1",
        color: "#ffffff",
        image: "",
        blurBackground: false,
        sound: "",
        minRows: 1,
        minCols: 1,
      },
    ],
    talents,
    linkedTalentRule: "some",
    multipleItemsRule: "all",
    style: "square",
    independentPoints: false,
    showPointsInGroup: false,
    pointsImage: "",
    ...overrides,
  };
}

function makeEngine(tree, points, talents = {}, extra = {}) {
  return new core.TalentEngine({
    tree,
    state: { points, talents },
    ...extra,
  });
}

const results = [];
function test(name, fn) {
  results.push({ name, fn });
}

test("spends one point and unlocks a simple talent", async () => {
  const t = talent();
  const engine = makeEngine(makeTree([t]), 2);
  await engine.prepare();

  const outcome = await engine.tryAllocate("t1");
  assert.equal(outcome.allowed, true);
  assert.equal(outcome.state.points, 1);
  assert.equal(outcome.spent, 1);
  assert.equal(outcome.becameUnlocked, true);
  assert.equal(engine.getProgress().spent, 1);
});

test("rejects allocation without points or above the maximum", async () => {
  const t = talent({ maxPoints: 1 });
  const engine = makeEngine(makeTree([t]), 0);
  await engine.prepare();

  const noPoints = await engine.tryAllocate("t1");
  assert.deepEqual(noPoints.reasons, ["no-points"]);

  const second = makeEngine(makeTree([t]), 2, { t1: 1 });
  await second.prepare();
  const maxed = await second.tryAllocate("t1");
  assert.deepEqual(maxed.reasons, ["max-points"]);
});

test("requires prerequisite talents", async () => {
  const a = talent({ id: "a" });
  const b = talent({ id: "b", requiredTalents: ["a"] });
  const engine = makeEngine(makeTree([a, b]), 2);
  await engine.prepare();

  const blocked = await engine.tryAllocate("b");
  assert.equal(blocked.allowed, false);
  assert.ok(blocked.reasons.includes("missing-required-talents"));

  await engine.tryAllocate("a");
  const allowed = await engine.tryAllocate("b");
  assert.equal(allowed.allowed, true);
});

test("honours numeric linked-talent rules", async () => {
  const a = talent({ id: "a" });
  const b = talent({ id: "b" });
  const c = talent({ id: "c", requiredTalents: ["a", "b"], linkedTalentRule: 2 });
  const engine = makeEngine(makeTree([a, b, c]), 3);
  await engine.prepare();

  await engine.tryAllocate("a");
  assert.equal((await engine.canAllocate("c")).allowed, false);

  await engine.tryAllocate("b");
  assert.equal((await engine.canAllocate("c")).allowed, true);
});

test("tiered talents unlock at the first rank", async () => {
  const t = talent({ maxPoints: 3, itemUuids: ["i1", "i2", "i3"] });
  const engine = makeEngine(makeTree([t]), 3);
  await engine.prepare();

  await engine.tryAllocate("t1");
  assert.equal(engine.isUnlocked("t1"), true);
  assert.equal(engine.getTier("t1"), 1);

  const outcome = await engine.tryAllocate("t1");
  assert.equal(outcome.spent, 2);
  assert.equal(engine.getTier("t1"), 2);
});

test("allowIncompleteProgression unlocks early but not before the threshold", async () => {
  const t = talent({ maxPoints: 3, allowIncompleteProgression: 2 });
  const engine = makeEngine(makeTree([t]), 3);
  await engine.prepare();

  await engine.tryAllocate("t1");
  assert.equal(engine.isUnlocked("t1"), false);
  await engine.tryAllocate("t1");
  assert.equal(engine.isUnlocked("t1"), true);
});

test("lockout talents block allocation", async () => {
  const a = talent({ id: "a" });
  const b = talent({ id: "b", lockoutTalents: ["a"] });
  const engine = makeEngine(makeTree([a, b]), 2, { a: 1 });
  await engine.prepare();

  const outcome = await engine.canAllocate("b");
  assert.equal(outcome.allowed, false);
  assert.ok(outcome.reasons.includes("locked-out"));
});

test("mutual exclusion counts unlocked talents sharing a requirement", async () => {
  const root = talent({ id: "root" });
  const left = talent({ id: "left", requiredTalents: ["root"], mutualExclusion: 1 });
  const right = talent({ id: "right", requiredTalents: ["root"], mutualExclusion: 1 });
  const engine = makeEngine(makeTree([root, left, right]), 4, { root: 1, left: 1 });
  await engine.prepare();

  const blocked = await engine.canAllocate("right");
  assert.equal(blocked.allowed, false);
  assert.ok(blocked.reasons.includes("mutual-exclusion"));
});

test("blocks refunding a talent that still has unlocked dependents", async () => {
  const a = talent({ id: "a" });
  const b = talent({ id: "b", requiredTalents: ["a"] });
  const engine = makeEngine(makeTree([a, b]), 0, { a: 1, b: 1 });
  await engine.prepare();

  const outcome = engine.tryRefund("a");
  assert.equal(outcome.allowed, false);
  assert.ok(outcome.reasons.includes("dependency-locked"));
});

test("allows refunding while the talent stays unlocked", async () => {
  const t = talent({ id: "a", maxPoints: 3, allowIncompleteProgression: 1 });
  const engine = makeEngine(makeTree([t]), 0, { a: 2 });
  await engine.prepare();

  const outcome = engine.tryRefund("a");
  assert.equal(outcome.allowed, true);
  assert.equal(outcome.spent, 1);
  assert.equal(outcome.state.points, 1);
});

test("enforces minimum points in a group", async () => {
  const a = talent({ id: "a" });
  const b = talent({ id: "b", minimumPointsInGroup: 1 });
  const engine = makeEngine(makeTree([a, b]), 2);
  await engine.prepare();

  const blocked = await engine.canAllocate("b");
  assert.ok(blocked.reasons.includes("minimum-group-points"));

  await engine.tryAllocate("a");
  assert.equal((await engine.canAllocate("b")).allowed, true);
});

test("evaluates actor attribute requirements", async () => {
  const t = talent({
    requirements: [
      { label: "Level", attribute: "attributes.level.value", operator: "greater-or-equals", value: 5 },
    ],
  });
  const actor = { system: { attributes: { level: { value: 3 } } } };
  const engine = makeEngine(makeTree([t]), 1, {}, { actor });
  await engine.prepare();

  const blocked = await engine.canAllocate("t1");
  assert.ok(blocked.reasons.includes("requirements"));
});

test("evaluates condition scripts with the @ shorthand", async () => {
  const t = talent({ conditionScript: "@attributes.level.value >= 5" });
  const actor = { system: { attributes: { level: { value: 5 } } } };
  const engine = makeEngine(makeTree([t]), 1, {}, { actor });
  await engine.prepare();

  assert.equal((await engine.canAllocate("t1")).allowed, true);
});

test("computes shared tree progress", async () => {
  const a = talent({ id: "a" });
  const b = talent({ id: "b" });
  const engine = makeEngine(makeTree([a, b]), 1, { a: 2, b: 1 });
  await engine.prepare();

  const progress = engine.getProgress();
  assert.equal(progress.points, 1);
  assert.equal(progress.spent, 3);
  assert.equal(progress.earned, 4);
  assert.equal(progress.groupSpent.g1, 3);
});

let failed = 0;
for (const { name, fn } of results) {
  try {
    await fn();
    console.log(`ok - ${name}`);
  } catch (error) {
    failed += 1;
    console.error(`not ok - ${name}`);
    console.error(error);
  }
}

rmSync(workspace, { recursive: true, force: true });

if (failed > 0) {
  console.error(`\n${failed} test(s) failed`);
  process.exit(1);
}

console.log(`\n${results.length} test(s) passed`);
