// src/constants.ts
var MODULE_ID = "talent-points";
var TEMPLATE_ROOT = `modules/${MODULE_ID}/templates`;
var APP_IDS = {
  actor: "talent-points-app",
  editor: "talent-tree-editor",
  manager: "talent-manager",
  form: "talent-points-form-dialog"
};
var TALENT_LINE_WIDTH = 4;

// src/core/rules.ts
function getSpent(state, talentId) {
  const value = Number(state.talents[talentId] ?? 0);
  return Number.isFinite(value) ? Math.max(0, Math.floor(value)) : 0;
}
function getMaxPoints(talent) {
  const value = Number(talent.maxPoints ?? 1);
  return Number.isFinite(value) ? Math.max(1, Math.floor(value)) : 1;
}
function getIncompleteThreshold(talent) {
  const value = Number(talent.allowIncompleteProgression ?? 0);
  return Number.isFinite(value) ? Math.max(0, Math.floor(value)) : 0;
}
function isTalentUnlocked(talent, spent) {
  const invested = Math.max(0, Math.floor(Number(spent) || 0));
  const threshold = getIncompleteThreshold(talent);
  if (threshold > 0 && invested >= threshold) return true;
  if (isTieredTalent(talent)) return invested >= 1;
  return invested >= getMaxPoints(talent);
}
function isTalentUnlockedInState(talent, state) {
  return isTalentUnlocked(talent, getSpent(state, talent.id));
}
function isTieredTalent(talent) {
  const itemCount = talent.itemUuids?.length ?? 0;
  return itemCount > 1 && getMaxPoints(talent) > 1;
}
function getTalentTier(talent, spent) {
  if (!isTieredTalent(talent)) return null;
  const itemCount = talent.itemUuids?.length ?? 0;
  const invested = Math.max(0, Math.floor(Number(spent) || 0));
  if (invested <= 0) return 0;
  const pointsPerItem = Math.ceil(getMaxPoints(talent) / itemCount);
  return Math.min(itemCount, Math.max(1, Math.ceil(invested / pointsPerItem)));
}
function getGroupSpent(tree, state, groupId) {
  return tree.talents.filter((talent) => talent.groupId === groupId).reduce((total, talent) => total + getSpent(state, talent.id), 0);
}
function getTreeProgress(tree, state) {
  const groupSpent = {};
  for (const group of tree.groups) groupSpent[group.id] = 0;
  let spent = 0;
  for (const talent of tree.talents) {
    const value = getSpent(state, talent.id);
    spent += value;
    if (groupSpent[talent.groupId] !== void 0) groupSpent[talent.groupId] += value;
  }
  const points = Math.max(0, Math.floor(Number(state.points) || 0));
  return { points, spent, earned: points + spent, groupSpent };
}
function normalizeLinkedRule(value, fallback = "some") {
  if (value === "some" || value === "all") return value;
  const numeric = Number(value);
  if (Number.isFinite(numeric) && numeric > 0) return Math.floor(numeric);
  return fallback;
}
function resolveLinkedRule(tree, talent) {
  const ownRule = talent.linkedTalentRule;
  if (ownRule === "some" || ownRule === "all") return ownRule;
  if (typeof ownRule === "number" && ownRule > 0) return Math.floor(ownRule);
  return tree.linkedTalentRule === "all" ? "all" : "some";
}
function getPrerequisiteState(tree, talent, state) {
  const required = [...new Set((talent.requiredTalents ?? []).filter((id) => id && id !== talent.id))];
  const byId = new Map(tree.talents.map((candidate) => [candidate.id, candidate]));
  const unlocked = required.filter((id) => {
    const candidate = byId.get(id);
    return candidate ? isTalentUnlockedInState(candidate, state) : false;
  });
  const missing = required.filter((id) => !unlocked.includes(id));
  const rule = resolveLinkedRule(tree, talent);
  let met = true;
  if (required.length > 0) {
    if (rule === "some") met = unlocked.length > 0;
    else if (rule === "all") met = missing.length === 0;
    else met = unlocked.length >= rule;
  }
  return { required, unlocked, missing, rule, met };
}
function getDependentTalents(tree, talentId) {
  return tree.talents.filter((talent) => (talent.requiredTalents ?? []).includes(talentId));
}
function sharesRequiredTalent(a, b) {
  const aRequired = new Set(a.requiredTalents ?? []);
  return (b.requiredTalents ?? []).some((id) => aRequired.has(id));
}
function isLockedOut(tree, talent, state) {
  const lockout = talent.lockoutTalents ?? [];
  if (lockout.length === 0) return false;
  const byId = new Map(tree.talents.map((candidate) => [candidate.id, candidate]));
  return lockout.some((id) => {
    const candidate = byId.get(id);
    return candidate ? isTalentUnlockedInState(candidate, state) : false;
  });
}
function isMutuallyExcluded(tree, talent, state) {
  const limit = Math.max(0, Math.floor(Number(talent.mutualExclusion) || 0));
  if (limit <= 0) return false;
  if ((talent.requiredTalents ?? []).length === 0) return false;
  const unlockedRivals = tree.talents.filter(
    (candidate) => candidate.id !== talent.id && sharesRequiredTalent(talent, candidate) && isTalentUnlockedInState(candidate, state)
  ).length;
  return unlockedRivals >= limit;
}
function requirementLabel(requirement) {
  return requirement.label || requirement.attribute || "Requirement";
}

// src/core/requirements.ts
var OPERATOR_ALIASES = {
  "=": "equals",
  "==": "equals",
  equals: "equals",
  "!=": "not-equals",
  "<>": "not-equals",
  "not-equals": "not-equals",
  ">": "greater-than",
  "greater-than": "greater-than",
  "<": "less-than",
  "less-than": "less-than",
  ">=": "greater-or-equals",
  "=>": "greater-or-equals",
  "greater-or-equals": "greater-or-equals",
  "<=": "less-or-equals",
  "=<": "less-or-equals",
  "less-or-equals": "less-or-equals"
};
var OPERATOR_LABELS = {
  equals: "=",
  "not-equals": "!=",
  "greater-than": ">",
  "less-than": "<",
  "greater-or-equals": ">=",
  "less-or-equals": "<="
};
var OPERATORS = Object.keys(OPERATOR_LABELS);
function getPathValue(source, path) {
  if (source == null || !path) return void 0;
  let current = source;
  for (const part of path.split(".")) {
    if (current == null) return void 0;
    current = current[part];
  }
  return current;
}
var defaultAttributeResolver = (actor, attribute) => {
  if (!actor || !attribute) return void 0;
  const candidates = [];
  if (attribute.startsWith("@")) {
    const clean = attribute.slice(1);
    candidates.push(clean.startsWith("system.") ? clean : `system.${clean}`, clean);
  } else {
    candidates.push(attribute);
    if (!attribute.startsWith("system.")) candidates.push(`system.${attribute}`);
  }
  for (const candidate of candidates) {
    const value = getPathValue(actor, candidate);
    if (value !== void 0) return value;
  }
  return void 0;
};
function coerce(value) {
  if (typeof value !== "string") {
    if (typeof value === "number" || typeof value === "boolean") return value;
    if (value === null || value === void 0) return "";
    return String(value);
  }
  const trimmed = value.trim();
  if (trimmed === "") return value;
  if (trimmed === "true") return true;
  if (trimmed === "false") return false;
  const numeric = Number(trimmed);
  if (Number.isFinite(numeric)) return numeric;
  return value;
}
function compareValues(actual, operator, expected) {
  const left = coerce(actual);
  const right = coerce(expected);
  switch (operator) {
    case "equals":
      return left == right;
    case "not-equals":
      return left != right;
    case "greater-than":
      return left > right;
    case "less-than":
      return left < right;
    case "greater-or-equals":
      return left >= right;
    case "less-or-equals":
      return left <= right;
    default:
      return false;
  }
}
function checkRequirement(requirement, actor, resolver = defaultAttributeResolver) {
  if (!requirement.attribute) {
    return { requirement, met: true, actual: void 0 };
  }
  const actual = resolver(actor, requirement.attribute);
  return {
    requirement,
    actual,
    met: actual !== void 0 && compareValues(actual, requirement.operator, requirement.value)
  };
}
function checkRequirements(requirements, actor, resolver = defaultAttributeResolver) {
  return (requirements ?? []).map((requirement) => checkRequirement(requirement, actor, resolver));
}
function parseRequirementsText(text) {
  const requirements = [];
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const parts = line.split("|").map((part) => part.trim());
    const [label = "", attribute = "", rawOperator = "=", ...valueParts] = parts;
    const valueText = valueParts.join(" | ");
    requirements.push({
      label: label || attribute || "Requirement",
      attribute: attribute || void 0,
      operator: normalizeOperator(rawOperator),
      value: coerce(valueText)
    });
  }
  return requirements;
}
function formatRequirementsText(requirements) {
  return (requirements ?? []).map((requirement) => {
    const operator = OPERATOR_LABELS[requirement.operator] ?? "=";
    return [requirement.label, requirement.attribute ?? "", operator, String(requirement.value ?? "")].join(" | ");
  }).join("\n");
}
function normalizeOperator(value) {
  const key = String(value ?? "=").trim().toLowerCase();
  return OPERATOR_ALIASES[key] ?? "equals";
}
function normalizeRequirement(value) {
  if (!value || typeof value !== "object") return null;
  const raw = value;
  return {
    label: String(raw.label ?? raw.attribute ?? "Requirement"),
    attribute: raw.attribute ? String(raw.attribute) : void 0,
    operator: normalizeOperator(raw.operator),
    value: coerce(raw.value ?? "")
  };
}

// src/core/scripts.ts
var AsyncFunction = Object.getPrototypeOf(async function() {
}).constructor;
async function runScript(script, context = {}, options = {}) {
  if (!script || !script.trim()) return void 0;
  const names = [
    "actor",
    "talent",
    "group",
    "tree",
    "engine",
    "state",
    // Compatibility aliases from the original module.
    "skill",
    "skillTree",
    "skillHelper"
  ];
  const values = [
    context.actor,
    context.talent,
    context.group,
    context.tree,
    context.engine,
    context.state,
    context.skill ?? context.talent,
    context.skillTree ?? context.tree,
    context.skillHelper ?? context.engine
  ];
  try {
    const fn = new AsyncFunction(...names, script);
    return await fn(...values);
  } catch (error) {
    console.error("[talent-points] Script error", error, { script, context });
    options.onError?.(error, script, context);
    return void 0;
  }
}
async function runConditionScript(script, context = {}, options = {}) {
  if (!script || !script.trim()) return true;
  const normalized = script.replace(/@(?=[A-Za-z_$])/g, "actor.system.");
  const body = /\breturn\b/.test(normalized) ? normalized : `return (${normalized});`;
  const result = await runScript(body, context, options);
  return Boolean(result);
}

// src/core/engine.ts
function cloneState(state) {
  return {
    points: Math.max(0, Math.floor(Number(state.points) || 0)),
    talents: { ...state.talents }
  };
}
function emptyCheck(talent, spent) {
  return {
    allowed: false,
    reasons: [],
    requirementResults: [],
    unlocked: false,
    spent,
    maxPoints: getMaxPoints(talent)
  };
}
var TalentEngine = class {
  tree;
  state;
  actor;
  resolveAttribute;
  runCondition;
  onScriptError;
  policy;
  talentById;
  conditionCache = /* @__PURE__ */ new Map();
  prepared = false;
  constructor(options) {
    this.tree = options.tree;
    this.state = cloneState(options.state);
    this.actor = options.actor;
    this.resolveAttribute = options.resolveAttribute ?? defaultAttributeResolver;
    this.runCondition = options.runCondition;
    this.onScriptError = options.onScriptError;
    this.policy = options.policy ?? {};
    this.talentById = new Map(options.tree.talents.map((talent) => [talent.id, talent]));
  }
  getTalent(talentId) {
    const talent = this.talentById.get(talentId);
    if (!talent) throw new Error(`Unknown talent: ${talentId}`);
    return talent;
  }
  getTalentOrUndefined(talentId) {
    return this.talentById.get(talentId);
  }
  getSpent(talentId) {
    return getSpent(this.state, talentId);
  }
  isUnlocked(talentId) {
    const talent = this.talentById.get(talentId);
    return talent ? isTalentUnlocked(talent, getSpent(this.state, talentId)) : false;
  }
  getTier(talentId) {
    const talent = this.talentById.get(talentId);
    return talent ? getTalentTier(talent, getSpent(this.state, talentId)) : null;
  }
  getProgress() {
    return getTreeProgress(this.tree, this.state);
  }
  getPointsInGroup(groupId) {
    return getGroupSpent(this.tree, this.state, groupId);
  }
  /** Pre-evaluates condition scripts so the UI can render synchronously. */
  async prepare() {
    for (const talent of this.tree.talents) {
      this.conditionCache.set(talent.id, await this.evaluateCondition(talent));
    }
    this.prepared = true;
  }
  isExcluded(talentId) {
    const talent = this.talentById.get(talentId);
    if (!talent) return false;
    return isLockedOut(this.tree, talent, this.state) || isMutuallyExcluded(this.tree, talent, this.state);
  }
  async canAllocate(talentId) {
    const talent = this.talentById.get(talentId);
    if (!talent) return { ...emptyCheck({}, 0), reasons: ["unknown-talent"] };
    const spent = getSpent(this.state, talentId);
    const maxPoints = getMaxPoints(talent);
    const reasons = [];
    if (this.policy.canAllocate === false) reasons.push("not-allowed");
    if (this.state.points <= 0) reasons.push("no-points");
    if (spent >= maxPoints) reasons.push("max-points");
    const requirementResults = checkRequirements(
      talent.requirements,
      this.actor,
      this.resolveAttribute
    );
    if (requirementResults.some((result) => !result.met)) reasons.push("requirements");
    const minimum = Math.max(0, Math.floor(Number(talent.minimumPointsInGroup) || 0));
    if (minimum > 0 && this.getPointsInGroup(talent.groupId) < minimum) {
      reasons.push("minimum-group-points");
    }
    if (!await this.conditionFor(talent)) reasons.push("condition");
    if (isLockedOut(this.tree, talent, this.state)) reasons.push("locked-out");
    const prerequisites = getPrerequisiteState(this.tree, talent, this.state);
    if (!prerequisites.met) reasons.push("missing-required-talents");
    if (isMutuallyExcluded(this.tree, talent, this.state)) reasons.push("mutual-exclusion");
    return {
      allowed: reasons.length === 0,
      reasons: [...new Set(reasons)],
      requirementResults,
      unlocked: isTalentUnlocked(talent, spent),
      spent,
      maxPoints
    };
  }
  canRefund(talentId) {
    const talent = this.talentById.get(talentId);
    if (!talent) return { ...emptyCheck({}, 0), reasons: ["unknown-talent"] };
    const spent = getSpent(this.state, talentId);
    const maxPoints = getMaxPoints(talent);
    const reasons = [];
    if (this.policy.canRefund === false) reasons.push("not-allowed");
    if (spent <= 0) reasons.push("nothing-to-refund");
    const newPoints = Math.max(0, spent - 1);
    const willRemainUnlocked = isTalentUnlocked(talent, newPoints);
    if (spent > 0 && !willRemainUnlocked) {
      const unlockedDependents = getDependentTalents(this.tree, talentId).filter(
        (dependent) => isTalentUnlocked(dependent, getSpent(this.state, dependent.id))
      );
      if (unlockedDependents.length > 0) reasons.push("dependency-locked");
    }
    return {
      allowed: reasons.length === 0,
      reasons: [...new Set(reasons)],
      requirementResults: [],
      unlocked: isTalentUnlocked(talent, spent),
      spent,
      maxPoints
    };
  }
  async status(talentId) {
    const talent = this.getTalent(talentId);
    const spent = getSpent(this.state, talentId);
    const allocation = await this.canAllocate(talentId);
    return {
      talent,
      spent,
      maxPoints: getMaxPoints(talent),
      unlocked: isTalentUnlocked(talent, spent),
      available: allocation.allowed,
      excluded: this.isExcluded(talentId),
      tier: getTalentTier(talent, spent),
      allocation,
      refund: this.canRefund(talentId)
    };
  }
  async statuses() {
    const entries = await Promise.all(
      this.tree.talents.map(async (talent) => [talent.id, await this.status(talent.id)])
    );
    return Object.fromEntries(entries);
  }
  async tryAllocate(talentId) {
    const check = await this.canAllocate(talentId);
    const previousSpent = getSpent(this.state, talentId);
    if (!check.allowed) {
      return {
        ...check,
        state: this.state,
        previousSpent,
        spent: previousSpent,
        becameUnlocked: false,
        becameLocked: false
      };
    }
    const talent = this.getTalent(talentId);
    const wasUnlocked = isTalentUnlocked(talent, previousSpent);
    this.state.points = Math.max(0, this.state.points - 1);
    this.state.talents[talentId] = previousSpent + 1;
    const spent = previousSpent + 1;
    const unlocked = isTalentUnlocked(talent, spent);
    return {
      ...check,
      state: this.state,
      previousSpent,
      spent,
      unlocked,
      becameUnlocked: !wasUnlocked && unlocked,
      becameLocked: wasUnlocked && !unlocked
    };
  }
  tryRefund(talentId) {
    const check = this.canRefund(talentId);
    const previousSpent = getSpent(this.state, talentId);
    if (!check.allowed) {
      return {
        ...check,
        state: this.state,
        previousSpent,
        spent: previousSpent,
        becameUnlocked: false,
        becameLocked: false
      };
    }
    const talent = this.getTalent(talentId);
    const wasUnlocked = isTalentUnlocked(talent, previousSpent);
    const spent = Math.max(0, previousSpent - 1);
    this.state.points += 1;
    if (spent <= 0) delete this.state.talents[talentId];
    else this.state.talents[talentId] = spent;
    const unlocked = isTalentUnlocked(talent, spent);
    return {
      ...check,
      state: this.state,
      previousSpent,
      spent,
      unlocked,
      becameUnlocked: !wasUnlocked && unlocked,
      becameLocked: wasUnlocked && !unlocked
    };
  }
  async conditionFor(talent) {
    if (!talent.conditionScript) return true;
    const cached = this.conditionCache.get(talent.id);
    if (this.prepared && cached !== void 0) return cached;
    const result = await this.evaluateCondition(talent);
    this.conditionCache.set(talent.id, result);
    return result;
  }
  async evaluateCondition(talent) {
    if (!talent.conditionScript) return true;
    if (this.runCondition) {
      try {
        return Boolean(await this.runCondition(talent, this));
      } catch (error) {
        console.error("[talent-points] Condition runner error", error);
        this.onScriptError?.(error, talent.conditionScript, { talent });
        return false;
      }
    }
    return runConditionScript(
      talent.conditionScript,
      {
        actor: this.actor,
        talent,
        group: this.tree.groups.find((group) => group.id === talent.groupId),
        tree: this.tree,
        state: this.state,
        engine: this
      },
      { onError: this.onScriptError }
    );
  }
};

// src/foundry/utils.ts
function getFlag(document2, key) {
  if (!document2) return void 0;
  if (typeof document2.getFlag === "function") {
    return document2.getFlag(MODULE_ID, key);
  }
  const flags = document2.flags?.[MODULE_ID];
  if (!flags) return void 0;
  return key ? flags[key] : flags;
}
function getFlagObject(document2) {
  return getFlag(document2) ?? {};
}
function asString(value, fallback = "") {
  if (value === null || value === void 0) return fallback;
  return String(value);
}
function asOptionalString(value) {
  const string = asString(value).trim();
  return string ? string : void 0;
}
function asNumber(value, fallback = 0) {
  const numeric = Number(value);
  return Number.isFinite(numeric) ? numeric : fallback;
}
function asBoolean(value, fallback = false) {
  if (typeof value === "boolean") return value;
  if (value === "true" || value === "1" || value === 1) return true;
  if (value === "false" || value === "0" || value === 0) return false;
  return fallback;
}
function asStringArray(value) {
  if (!Array.isArray(value)) return [];
  return value.map((entry) => asString(entry)).filter(Boolean);
}
function localize(key, data) {
  if (!game?.i18n) return key;
  if (data) return game.i18n.format(key, data);
  return game.i18n.localize(key);
}
function randomId(length = 16) {
  return foundry.utils.randomID(length);
}
function notify(level, message) {
  ui?.notifications?.[level]?.(message);
}
async function confirmDialog(title, content) {
  return foundry.applications.api.DialogV2.confirm({
    window: { title },
    content
  });
}
async function enrichHtml(html) {
  if (!html) return "";
  const implementation = foundry.applications?.ux?.TextEditor?.implementation ?? TextEditor;
  if (!implementation?.enrichHTML) return html;
  return implementation.enrichHTML(html, { async: true });
}
function documentImage(document2, fallback = "icons/svg/aura.svg") {
  return asString(document2?.src ?? document2?.img ?? document2?.thumb ?? fallback, fallback);
}
function pageDescription(page) {
  return asString(page?.text?.content ?? page?.text?.markdown ?? "");
}
function findPage(journal, uuid) {
  if (!journal) return void 0;
  return Array.from(journal.pages ?? []).find((page) => page.uuid === uuid);
}
function collectionValues(collection) {
  if (!collection) return [];
  if (Array.isArray(collection)) return [...collection];
  if (Array.isArray(collection.contents)) return [...collection.contents];
  if (typeof collection.values === "function") return Array.from(collection.values());
  if (typeof collection[Symbol.iterator] === "function") return Array.from(collection);
  return [];
}

// src/foundry/actor-store.ts
var FLAG_KEY = "progression";
function readActorProgression(actor) {
  const raw = getFlagObject(actor)[FLAG_KEY];
  const treesRaw = raw?.trees ?? {};
  const trees = {};
  for (const [treeId, tree] of Object.entries(treesRaw)) {
    const talentsRaw = tree?.talents ?? {};
    const talents = {};
    for (const [talentId, points] of Object.entries(talentsRaw)) {
      talents[talentId] = Math.max(0, Math.floor(asNumber(points, 0)));
    }
    trees[treeId] = {
      points: Math.max(0, Math.floor(asNumber(tree?.points, 0))),
      talents
    };
  }
  return {
    selectedTalentTree: asString(raw?.selectedTalentTree) || void 0,
    sharedPoints: Math.max(0, Math.floor(asNumber(raw?.sharedPoints, 0))),
    trees
  };
}
async function writeActorProgression(actor, data) {
  await actor.setFlag(MODULE_ID, FLAG_KEY, data);
}
function getSelectedTalentTree(actor) {
  return readActorProgression(actor).selectedTalentTree;
}
async function setSelectedTalentTree(actor, treeId) {
  const data = readActorProgression(actor);
  data.selectedTalentTree = treeId;
  await writeActorProgression(actor, data);
}
function loadProgression(actor, tree) {
  const data = readActorProgression(actor);
  const treeData = data.trees[tree.id];
  return {
    points: tree.independentPoints ? treeData?.points ?? 0 : data.sharedPoints,
    talents: { ...treeData?.talents ?? {} }
  };
}
async function saveProgression(actor, tree, state) {
  const data = readActorProgression(actor);
  const current = data.trees[tree.id] ?? { talents: {} };
  data.trees[tree.id] = {
    points: tree.independentPoints ? Math.max(0, Math.floor(state.points)) : current.points,
    talents: Object.fromEntries(
      Object.entries(state.talents).map(([talentId, points]) => [talentId, Math.max(0, Math.floor(Number(points) || 0))]).filter(([, points]) => points > 0)
    )
  };
  if (!tree.independentPoints) {
    data.sharedPoints = Math.max(0, Math.floor(state.points));
  }
  await writeActorProgression(actor, data);
}
async function setAvailablePoints(actor, tree, points) {
  const state = loadProgression(actor, tree);
  state.points = Math.max(0, Math.floor(asNumber(points, 0)));
  await saveProgression(actor, tree, state);
  return state.points;
}
async function grantPoints(actor, tree, points) {
  const state = loadProgression(actor, tree);
  state.points = Math.max(0, state.points + Math.floor(asNumber(points, 0)));
  await saveProgression(actor, tree, state);
  return state.points;
}

// src/core/grid.ts
function safeCell(value) {
  return Number.isFinite(value) ? Math.max(0, Math.floor(value)) : 0;
}
function buildGrid(group, talents) {
  const groupTalents = talents.filter((talent) => talent.groupId === group.id);
  const maxRow = groupTalents.reduce((max, talent) => Math.max(max, safeCell(talent.row)), 0);
  const maxCol = groupTalents.reduce((max, talent) => Math.max(max, safeCell(talent.col)), 0);
  const rows = Math.max(1, group.minRows || 1, maxRow + 1);
  const cols = Math.max(1, group.minCols || 1, maxCol + 1);
  const byPosition = /* @__PURE__ */ new Map();
  for (const talent of groupTalents) {
    byPosition.set(`${safeCell(talent.row)}:${safeCell(talent.col)}`, talent);
  }
  const cells = [];
  for (let row = 0; row < rows; row += 1) {
    for (let col = 0; col < cols; col += 1) {
      cells.push({
        row,
        col,
        talent: byPosition.get(`${row}:${col}`)
      });
    }
  }
  return {
    rows,
    cols,
    gridTemplate: `repeat(${rows}, 1fr) / repeat(${cols}, 1fr)`,
    cells
  };
}
function buildGroupLayouts(tree) {
  return tree.groups.map((group) => ({
    ...group,
    ...buildGrid(group, tree.talents)
  }));
}
function getTalentEdges(talents) {
  const seen = /* @__PURE__ */ new Set();
  const edges = [];
  for (const talent of talents) {
    for (const required of talent.requiredTalents ?? []) {
      if (!required || required === talent.id) continue;
      const key = [talent.id, required].sort().join("::");
      if (seen.has(key)) continue;
      seen.add(key);
      edges.push({ from: talent.id, to: required });
    }
  }
  return edges;
}
function getTalentAt(talents, groupId, row, col) {
  return talents.find(
    (talent) => talent.groupId === groupId && safeCell(talent.row) === safeCell(row) && safeCell(talent.col) === safeCell(col)
  );
}
function getNextFreeCell(group, talents) {
  const layout = buildGrid(group, talents);
  for (const cell of layout.cells) {
    if (!cell.talent) return { row: cell.row, col: cell.col };
  }
  return { row: layout.rows, col: 0 };
}

// src/foundry/effects.ts
async function resolveLinkedItems(talent) {
  const items = [];
  for (const uuid of talent.itemUuids ?? []) {
    if (!uuid) continue;
    try {
      const item = await fromUuid(uuid);
      if (item) items.push(item);
      else notify("error", localize("talent-points.notifications.item-not-found", { uuid }));
    } catch (error) {
      console.error("[talent-points] Could not resolve item", uuid, error);
      notify("error", localize("talent-points.notifications.item-not-found", { uuid }));
    }
  }
  return items;
}
function getActorItemByName(actor, name) {
  if (!name) return void 0;
  if (typeof actor.items?.getName === "function") return actor.items.getName(name);
  if (typeof actor.items?.find === "function") {
    return actor.items.find((item) => item.name === name);
  }
  return void 0;
}
async function syncTalentItems(params) {
  const { actor, talent, tree, spent } = params;
  const items = await resolveLinkedItems(talent);
  if (items.length === 0) return { added: [], removed: [] };
  let desired = [];
  if (isTieredTalent(talent)) {
    const tier = getTalentTier(talent, spent) ?? 0;
    if (tier > 0) {
      desired = tree.multipleItemsRule === "one" ? [items[tier - 1]].filter(Boolean) : items.slice(0, tier);
    }
  } else if (spent >= getMaxPoints(talent)) {
    desired = [...items];
  }
  const desiredNames = new Set(desired.map((item) => item.name));
  const linkedNames = new Set(items.map((item) => item.name));
  const toRemove = Array.from(actor.items ?? []).filter(
    (item) => linkedNames.has(item.name) && !desiredNames.has(item.name)
  );
  const toAdd = desired.filter((item) => !getActorItemByName(actor, item.name));
  if (toRemove.length > 0) {
    await actor.deleteEmbeddedDocuments(
      "Item",
      toRemove.map((item) => item.id)
    );
  }
  if (toAdd.length > 0) {
    await actor.createEmbeddedDocuments(
      "Item",
      toAdd.map((item) => item.toObject())
    );
  }
  if (toRemove.length > 0) {
    notify(
      "info",
      localize("talent-points.notifications.removed-items") + toRemove.map((item) => item.name).join(", ")
    );
  }
  if (toAdd.length > 0) {
    notify(
      "info",
      localize("talent-points.notifications.added-items") + toAdd.map((item) => item.name).join(", ")
    );
  }
  return {
    added: toAdd.map((item) => item.name),
    removed: toRemove.map((item) => item.name)
  };
}
function playTalentSound(src) {
  if (!src) return;
  foundry.audio.AudioHelper.play(
    {
      src,
      volume: game.settings.get("core", "globalInterfaceVolume"),
      autoplay: true,
      loop: false
    },
    false
  );
}
async function runTalentChangeScript(params) {
  const { actor, tree, talent, spent, engine, state } = params;
  if (!talent.onUnlockScript) return;
  const group = tree.groups.find((candidate) => candidate.id === talent.groupId);
  const skillHelper = {
    actor,
    skill: talent,
    talent,
    group,
    skillTree: tree,
    tree,
    engine,
    state,
    get points() {
      return { value: spent, max: getMaxPoints(talent) };
    },
    get tier() {
      return getTalentTier(talent, spent);
    },
    get isUnlocked() {
      return isTalentUnlocked(talent, spent);
    },
    get skillData() {
      return talent;
    },
    get skillTreeData() {
      return tree;
    }
  };
  await runScript(talent.onUnlockScript, {
    actor,
    talent,
    group,
    tree,
    state,
    engine,
    spent,
    skill: talent,
    skillTree: tree,
    skillHelper
  });
}
async function applyTalentChange(params) {
  const itemResult = await syncTalentItems({
    actor: params.actor,
    talent: params.talent,
    tree: params.tree,
    spent: params.spent
  });
  const shouldPlaySound = params.playUnlockSound !== false && (params.becameUnlocked || itemResult.added.length > 0);
  if (shouldPlaySound) {
    const sound = params.talent.sound || params.tree.groups.find((group) => group.id === params.talent.groupId)?.sound;
    playTalentSound(sound);
  }
  await runTalentChangeScript(params);
}

// src/core/defaults.ts
var DEFAULT_GROUP_DATA = {
  name: "New Group",
  color: "#ffffff",
  image: "",
  blurBackground: false,
  sound: "",
  minRows: 5,
  minCols: 3
};
var DEFAULT_TALENT_DATA = {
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
  sound: ""
};
function createGroup(draft = {}) {
  return {
    ...DEFAULT_GROUP_DATA,
    ...draft,
    id: draft.id ?? "",
    minRows: Math.max(1, Number(draft.minRows ?? DEFAULT_GROUP_DATA.minRows)),
    minCols: Math.max(1, Number(draft.minCols ?? DEFAULT_GROUP_DATA.minCols))
  };
}
function createTalent(draft) {
  return {
    ...DEFAULT_TALENT_DATA,
    ...draft,
    maxPoints: Math.max(1, Number(draft.maxPoints ?? 1)),
    allowIncompleteProgression: Math.max(0, Number(draft.allowIncompleteProgression ?? 0)),
    minimumPointsInGroup: Math.max(0, Number(draft.minimumPointsInGroup ?? 0)),
    mutualExclusion: Math.max(0, Number(draft.mutualExclusion ?? 0)),
    requirements: [...draft.requirements ?? []],
    requiredTalents: [...draft.requiredTalents ?? []],
    lockoutTalents: [...draft.lockoutTalents ?? []],
    itemUuids: [...draft.itemUuids ?? []]
  };
}
function createEmptyTree(id = "", name = "") {
  return {
    id,
    name,
    description: "",
    groups: [],
    talents: [],
    linkedTalentRule: "some",
    multipleItemsRule: "all",
    style: "square",
    independentPoints: false,
    showPointsInGroup: false,
    pointsImage: ""
  };
}

// src/foundry/tree-repository.ts
var TREE_DEFAULT_FLAGS = {
  isTalentTree: true,
  description: "",
  linkedTalentRule: "some",
  multipleItemsRule: "all",
  style: "square",
  independentPoints: false,
  showPointsInGroup: false,
  pointsImage: ""
};
function normalizeGroup(raw, index) {
  return {
    // Deterministic fallback: groups are normally saved with an explicit id,
    // but legacy/hand-written data should not change identity on every read.
    id: asString(raw.id) || `group-${index}`,
    name: asString(raw.name, `Group ${index + 1}`),
    color: asString(raw.color, DEFAULT_GROUP_DATA.color),
    image: asOptionalString(raw.image),
    blurBackground: asBoolean(raw.blurBackground),
    sound: asOptionalString(raw.sound),
    minRows: Math.max(1, asNumber(raw.minRows, DEFAULT_GROUP_DATA.minRows)),
    minCols: Math.max(1, asNumber(raw.minCols, DEFAULT_GROUP_DATA.minCols))
  };
}
function pageToTalent(page) {
  const flags = getFlagObject(page);
  const groupId = asString(flags.groupId);
  const id = asString(page?.uuid);
  if (!groupId || !id) return null;
  return {
    id,
    name: asString(page.name, "Talent"),
    groupId,
    row: Math.max(0, asNumber(flags.row, 0)),
    col: Math.max(0, asNumber(flags.col, 0)),
    description: pageDescription(page),
    image: documentImage(page),
    maxPoints: Math.max(1, asNumber(flags.maxPoints, 1)),
    allowIncompleteProgression: Math.max(0, asNumber(flags.allowIncompleteProgression, 0)),
    minimumPointsInGroup: Math.max(0, asNumber(flags.minimumPointsInGroup, 0)),
    requirements: Array.isArray(flags.requirements) ? flags.requirements.map((requirement) => normalizeRequirement(requirement)).filter((requirement) => Boolean(requirement)) : [],
    requiredTalents: asStringArray(flags.requiredTalents ?? flags.connectedSkills),
    // 0 means "inherit the tree rule"; do not coerce it to "some" here.
    linkedTalentRule: normalizeLinkedRule(flags.linkedTalentRule, 0),
    lockoutTalents: asStringArray(flags.lockoutTalents ?? flags.lockoutSkills),
    mutualExclusion: Math.max(0, asNumber(flags.mutualExclusion, 0)),
    conditionScript: asString(flags.conditionScript),
    onUnlockScript: asString(flags.onUnlockScript),
    itemUuids: asStringArray(flags.itemUuids),
    color: asOptionalString(flags.color),
    style: normalizeStyle(flags.style),
    sound: asOptionalString(flags.sound)
  };
}
function normalizeStyle(value) {
  return value === "square" || value === "circle" ? value : "default";
}
function readTalentTree(journal) {
  const flags = getFlagObject(journal);
  const groups = Array.isArray(flags.groups) ? flags.groups.map(
    (group, index) => normalizeGroup(group ?? {}, index)
  ) : [];
  const talents = collectionValues(journal?.pages).map((page) => pageToTalent(page)).filter((talent) => Boolean(talent));
  return {
    id: asString(journal.uuid),
    name: asString(journal.name, "Talent Tree"),
    description: asString(flags.description),
    groups,
    talents,
    linkedTalentRule: flags.linkedTalentRule === "all" ? "all" : "some",
    multipleItemsRule: flags.multipleItemsRule === "one" ? "one" : "all",
    style: flags.style === "circle" ? "circle" : "square",
    independentPoints: asBoolean(flags.independentPoints),
    showPointsInGroup: asBoolean(flags.showPointsInGroup),
    pointsImage: asOptionalString(flags.pointsImage)
  };
}
function isTalentTree(journal) {
  return asBoolean(getFlagObject(journal).isTalentTree, false);
}
function listTalentTrees(permittedOnly = true) {
  return collectionValues(game.journal).filter((journal) => isTalentTree(journal)).filter((journal) => {
    if (!permittedOnly) return true;
    const level = CONST.DOCUMENT_OWNERSHIP_LEVELS?.OBSERVER ?? 2;
    return typeof journal.testUserPermission === "function" ? journal.testUserPermission(game.user, level) : true;
  }).sort((a, b) => (a.sort ?? 0) - (b.sort ?? 0) || asString(a.name).localeCompare(asString(b.name)));
}
async function getTalentTreeDocument(uuid) {
  const document2 = await fromUuid(uuid);
  return document2 && isTalentTree(document2) ? document2 : void 0;
}
function serializeTalent(draft) {
  return {
    groupId: draft.groupId,
    row: Math.max(0, Math.floor(asNumber(draft.row, 0))),
    col: Math.max(0, Math.floor(asNumber(draft.col, 0))),
    maxPoints: Math.max(1, Math.floor(asNumber(draft.maxPoints, 1))),
    allowIncompleteProgression: Math.max(0, Math.floor(asNumber(draft.allowIncompleteProgression, 0))),
    minimumPointsInGroup: Math.max(0, Math.floor(asNumber(draft.minimumPointsInGroup, 0))),
    requirements: draft.requirements ?? [],
    requiredTalents: asStringArray(draft.requiredTalents),
    linkedTalentRule: draft.linkedTalentRule === "some" || draft.linkedTalentRule === "all" ? draft.linkedTalentRule : Math.max(0, Math.floor(asNumber(draft.linkedTalentRule, 0))),
    lockoutTalents: asStringArray(draft.lockoutTalents),
    mutualExclusion: Math.max(0, Math.floor(asNumber(draft.mutualExclusion, 0))),
    conditionScript: asString(draft.conditionScript),
    onUnlockScript: asString(draft.onUnlockScript),
    itemUuids: asStringArray(draft.itemUuids),
    color: asString(draft.color),
    style: draft.style ?? "default",
    sound: asString(draft.sound)
  };
}
function draftFromDefinition(talent) {
  const { id: _id, ...draft } = talent;
  return draft;
}
var JournalTalentTreeRepository = class _JournalTalentTreeRepository {
  document;
  definitionCache;
  constructor(document2) {
    this.document = document2;
    this.definitionCache = readTalentTree(document2);
  }
  static async create(name, description = "") {
    const journal = await JournalEntry.implementation.create({
      name: name.trim() || localize("talent-points.talent-manager.default-tree-name"),
      flags: {
        [MODULE_ID]: {
          ...TREE_DEFAULT_FLAGS,
          description
        }
      }
    });
    return new _JournalTalentTreeRepository(journal);
  }
  refresh() {
    this.definitionCache = readTalentTree(this.document);
    return this.definitionCache;
  }
  get definition() {
    return this.definitionCache;
  }
  get groups() {
    return this.definitionCache.groups;
  }
  get talents() {
    return this.definitionCache.talents;
  }
  getTalent(talentId) {
    return this.definitionCache.talents.find((talent) => talent.id === talentId);
  }
  getGroup(groupId) {
    return this.definitionCache.groups.find((group) => group.id === groupId);
  }
  getPage(talentId) {
    return findPage(this.document, talentId);
  }
  async updateSettings(patch) {
    const update = {};
    if (patch.name !== void 0) update.name = patch.name;
    const current = getFlagObject(this.document);
    const flags = {
      ...TREE_DEFAULT_FLAGS,
      ...current,
      ..."description" in patch ? { description: patch.description ?? "" } : {},
      ..."linkedTalentRule" in patch ? { linkedTalentRule: patch.linkedTalentRule } : {},
      ..."multipleItemsRule" in patch ? { multipleItemsRule: patch.multipleItemsRule } : {},
      ..."style" in patch ? { style: patch.style } : {},
      ..."independentPoints" in patch ? { independentPoints: Boolean(patch.independentPoints) } : {},
      ..."showPointsInGroup" in patch ? { showPointsInGroup: Boolean(patch.showPointsInGroup) } : {},
      ..."pointsImage" in patch ? { pointsImage: patch.pointsImage ?? "" } : {}
    };
    update.flags = { [MODULE_ID]: flags };
    await this.document.update(update);
    this.refresh();
  }
  async addGroup(draft = {}) {
    const group = {
      ...DEFAULT_GROUP_DATA,
      ...draft,
      id: randomId(),
      minRows: Math.max(1, asNumber(draft.minRows, DEFAULT_GROUP_DATA.minRows)),
      minCols: Math.max(1, asNumber(draft.minCols, DEFAULT_GROUP_DATA.minCols))
    };
    await this.document.setFlag(MODULE_ID, "groups", [...this.groups, group]);
    this.refresh();
    return group;
  }
  async updateGroup(groupId, draft) {
    const groups = this.groups.map(
      (group) => group.id === groupId ? {
        ...group,
        ...draft,
        id: group.id,
        minRows: Math.max(1, asNumber(draft.minRows ?? group.minRows, group.minRows)),
        minCols: Math.max(1, asNumber(draft.minCols ?? group.minCols, group.minCols))
      } : group
    );
    await this.document.setFlag(MODULE_ID, "groups", groups);
    this.refresh();
  }
  async removeGroup(groupId, deleteTalents = true) {
    const talents = this.talents.filter((talent) => talent.groupId === groupId);
    if (deleteTalents && talents.length > 0) {
      await this.deleteTalents(talents.map((talent) => talent.id));
    }
    const groups = this.groups.filter((group) => group.id !== groupId);
    await this.document.setFlag(MODULE_ID, "groups", groups);
    this.refresh();
  }
  async moveGroup(groupId, direction) {
    const groups = [...this.groups];
    const index = groups.findIndex((group2) => group2.id === groupId);
    if (index < 0) return;
    const [group] = groups.splice(index, 1);
    if (!group) return;
    const next = Math.min(groups.length, Math.max(0, index + direction));
    groups.splice(next, 0, group);
    await this.document.setFlag(MODULE_ID, "groups", groups);
    this.refresh();
  }
  async createTalent(params) {
    const draft = createTalent({
      ...DEFAULT_TALENT_DATA,
      ...params.draft,
      name: params.draft?.name ?? localize("talent-points.talent-tree-editor.new-talent-name"),
      groupId: params.groupId,
      row: params.row,
      col: params.col
    });
    const [page] = await this.document.createEmbeddedDocuments("JournalEntryPage", [
      {
        name: draft.name,
        src: draft.image || "icons/svg/aura.svg",
        text: { content: draft.description ?? "" },
        flags: {
          [MODULE_ID]: serializeTalent(draft)
        }
      }
    ]);
    this.refresh();
    return asString(page?.uuid);
  }
  async saveTalent(talentId, draft) {
    const page = this.getPage(talentId);
    if (!page) throw new Error(`Talent page not found: ${talentId}`);
    const normalized = createTalent({
      ...draft,
      name: draft.name,
      groupId: draft.groupId,
      row: draft.row,
      col: draft.col
    });
    await page.update({
      name: normalized.name,
      src: normalized.image || "icons/svg/aura.svg",
      text: { content: normalized.description ?? "" },
      flags: {
        [MODULE_ID]: serializeTalent(normalized)
      }
    });
    this.refresh();
  }
  async deleteTalent(talentId) {
    const page = this.getPage(talentId);
    if (!page) return;
    for (const talent of this.talents) {
      if (talent.id === talentId) continue;
      const required = (talent.requiredTalents ?? []).filter((id) => id !== talentId);
      const lockout = (talent.lockoutTalents ?? []).filter((id) => id !== talentId);
      if (required.length !== (talent.requiredTalents ?? []).length) {
        await this.getPage(talent.id)?.setFlag(MODULE_ID, "requiredTalents", required);
      }
      if (lockout.length !== (talent.lockoutTalents ?? []).length) {
        await this.getPage(talent.id)?.setFlag(MODULE_ID, "lockoutTalents", lockout);
      }
    }
    await page.delete();
    this.refresh();
  }
  async deleteTalents(talentIds) {
    for (const id of talentIds) await this.deleteTalent(id);
  }
  async moveTalent(talentId, position) {
    const page = this.getPage(talentId);
    if (!page) return;
    const current = getFlagObject(page);
    await page.update({
      flags: {
        [MODULE_ID]: {
          ...current,
          groupId: position.groupId,
          row: Math.max(0, Math.floor(asNumber(position.row, 0))),
          col: Math.max(0, Math.floor(asNumber(position.col, 0)))
        }
      }
    });
    this.refresh();
  }
  async toggleLink(sourceTalentId, targetTalentId) {
    if (sourceTalentId === targetTalentId) return;
    const source = this.getTalent(sourceTalentId);
    const page = this.getPage(sourceTalentId);
    if (!source || !page) return;
    const required = new Set(source.requiredTalents ?? []);
    if (required.has(targetTalentId)) required.delete(targetTalentId);
    else required.add(targetTalentId);
    await page.setFlag(MODULE_ID, "requiredTalents", [...required]);
    this.refresh();
  }
  async createTalentFromItem(item, position, draft = {}) {
    return this.createTalent({
      ...position,
      draft: {
        ...draft,
        name: asString(item?.name, localize("talent-points.talent-tree-editor.new-talent-name")),
        image: documentImage(item, "icons/svg/item-bag.svg"),
        description: asString(item?.system?.description?.value ?? ""),
        itemUuids: [asString(item?.uuid)]
      }
    });
  }
  talentDraft(talent) {
    return draftFromDefinition(talent);
  }
};

// src/foundry/apps/base-app.ts
var HandlebarsApplication = class extends foundry.applications.api.HandlebarsApplicationMixin(
  foundry.applications.api.ApplicationV2
) {
  constructor(options = {}) {
    super(options);
  }
};

// src/foundry/apps/form-dialog.ts
function toDisplayValue(field) {
  if (field.type === "requirements") {
    return formatRequirementsText(field.value ?? []);
  }
  if (field.type === "uuid-list") {
    return Array.isArray(field.value) ? field.value.join("\n") : String(field.value ?? "");
  }
  if (field.type === "multiselect" || field.type === "select") {
    return String(field.value ?? "");
  }
  return String(field.value ?? "");
}
function prepareField(field) {
  const value = field.value;
  const values = Array.isArray(value) ? value.map(String) : [];
  const options = (field.options ?? []).map((option) => ({
    ...option,
    selected: values.length > 0 ? values.includes(option.value) : option.value === String(value ?? "")
  }));
  return {
    ...field,
    isText: field.type === "text" || field.type === "file",
    isNumber: field.type === "number",
    isCheckbox: field.type === "checkbox",
    isColor: field.type === "color",
    isSelect: field.type === "select",
    isMultiSelect: field.type === "multiselect",
    isFile: field.type === "file",
    isTextarea: field.type === "textarea",
    isScript: field.type === "script",
    isRequirements: field.type === "requirements",
    isUuidList: field.type === "uuid-list",
    checked: Boolean(value),
    displayValue: toDisplayValue(field),
    rows: field.rows ?? (field.type === "script" ? 8 : field.type === "textarea" || field.type === "requirements" ? 5 : 3),
    options
  };
}
function prepareSections(sections) {
  return sections.map((section) => ({
    ...section,
    fields: section.fields.map(prepareField)
  }));
}
function splitList(value) {
  return [...new Set(value.split(/[\n,]+/).map((entry) => entry.trim()).filter(Boolean))];
}
var FormDialogApp = class _FormDialogApp extends HandlebarsApplication {
  static DEFAULT_OPTIONS = {
    classes: ["talent-points-form-dialog"],
    tag: "form",
    window: {
      frame: true,
      positioned: true,
      minimizable: false,
      resizable: true,
      icon: "fas fa-pen-to-square"
    },
    position: {
      width: 640,
      height: "auto"
    },
    form: {
      handler: _FormDialogApp.handleSubmit,
      closeOnSubmit: false,
      submitOnChange: false
    },
    actions: {
      cancel: _FormDialogApp.cancel
    }
  };
  static PARTS = {
    content: {
      template: `${TEMPLATE_ROOT}/form-dialog.hbs`
    }
  };
  optionsData;
  sections;
  promise;
  resolvePromise;
  finished = false;
  constructor(options) {
    super({
      window: { title: options.title },
      position: { width: options.width ?? 640 }
    });
    this.optionsData = options;
    this.sections = prepareSections(options.sections);
    this.promise = new Promise((resolve) => {
      this.resolvePromise = resolve;
    });
  }
  static open(options) {
    const app = new _FormDialogApp(options);
    app.render(true);
    return app.promise;
  }
  static cancel() {
    this.finish(null);
  }
  get result() {
    return this.promise;
  }
  async _prepareContext() {
    const buttons = [
      {
        type: "submit",
        action: "submit",
        label: this.optionsData.submitLabel ?? localize("talent-points.form.save"),
        icon: "fas fa-check"
      },
      {
        type: "button",
        action: "cancel",
        label: this.optionsData.cancelLabel ?? localize("talent-points.form.cancel"),
        icon: "fas fa-times"
      }
    ];
    return {
      sections: this.sections,
      buttons
    };
  }
  static async handleSubmit(_event, _form, _formData) {
    this.finish(this.collect());
  }
  collect() {
    const result = {};
    for (const section of this.sections) {
      for (const field of section.fields) {
        const element = this.element.querySelector(
          `[name="${field.name}"]`
        );
        if (!element) {
          if (field.isCheckbox) result[field.name] = false;
          continue;
        }
        if (field.isCheckbox) {
          result[field.name] = element.checked;
        } else if (field.isMultiSelect) {
          result[field.name] = Array.from(element.selectedOptions).map(
            (option) => option.value
          );
        } else if (field.isNumber) {
          const numeric = Number(element.value);
          result[field.name] = Number.isFinite(numeric) ? numeric : 0;
        } else if (field.isRequirements) {
          result[field.name] = parseRequirementsText(element.value);
        } else if (field.isUuidList) {
          result[field.name] = splitList(element.value);
        } else {
          result[field.name] = element.value;
        }
      }
    }
    return result;
  }
  finish(value) {
    if (this.finished) return;
    this.finished = true;
    this.resolvePromise(value);
    void this.close();
  }
  _onClose() {
    if (!this.finished) {
      this.finished = true;
      this.resolvePromise(null);
    }
    super._onClose();
  }
};

// src/foundry/apps/talent-tree-editor.ts
function talentRuleValue(rule) {
  if (rule === "some" || rule === "all") return rule;
  if (typeof rule === "number" && rule > 0) return String(rule);
  return "";
}
function parseTalentRule(value) {
  const text = asString(value).trim().toLowerCase();
  if (text === "some" || text === "all") return text;
  const numeric = Number(text);
  return Number.isFinite(numeric) && numeric > 0 ? Math.floor(numeric) : 0;
}
function normalizeTalentStyle(value) {
  return value === "square" || value === "circle" ? value : "default";
}
var TalentTreeEditor = class extends HandlebarsApplication {
  journal;
  repository;
  resizeController;
  constructor(journal) {
    super();
    this.journal = journal;
    this.repository = new JournalTalentTreeRepository(journal);
  }
  static DEFAULT_OPTIONS = {
    classes: [APP_IDS.editor],
    tag: "div",
    window: {
      frame: true,
      positioned: true,
      title: "talent-points.talent-tree-editor.title",
      icon: "fas fa-code-branch",
      minimizable: true,
      resizable: true,
      contentTag: "section",
      contentClasses: ["tp-content"]
    },
    position: {
      width: 900,
      height: 700
    }
  };
  static PARTS = {
    content: {
      template: `${TEMPLATE_ROOT}/${APP_IDS.editor}.hbs`,
      scrollable: [".tp-groups"],
      classes: ["tp-scrollable"]
    }
  };
  get title() {
    return `${localize("talent-points.talent-tree-editor.title")}: ${this.journal?.name ?? ""}`;
  }
  async _prepareContext() {
    const tree = this.repository.refresh();
    const groups = tree.groups.map((group) => {
      const layout = buildGrid(group, tree.talents);
      return {
        ...group,
        gridTemplate: layout.gridTemplate,
        cells: layout.cells.map((cell) => {
          if (!cell.talent) return { empty: true, row: cell.row, col: cell.col };
          const round = cell.talent.style === "circle" || cell.talent.style !== "square" && tree.style === "circle";
          return {
            empty: false,
            row: cell.row,
            col: cell.col,
            id: cell.talent.id,
            name: cell.talent.name,
            image: cell.talent.image || "icons/svg/aura.svg",
            points: cell.talent.maxPoints > 1 ? cell.talent.maxPoints : 0,
            round,
            color: cell.talent.color || "",
            cssClass: [
              round ? "round" : "",
              cell.talent.maxPoints > 1 ? "tiered" : ""
            ].filter(Boolean).join(" ")
          };
        })
      };
    });
    return {
      tree,
      groups,
      hasGroups: tree.groups.length > 0
    };
  }
  _onRender() {
    super._onRender();
    this.element.querySelector("[data-tp-action='add-group']")?.addEventListener(
      "click",
      (event) => {
        event.preventDefault();
        void this.addGroup();
      }
    );
    this.element.querySelector("[data-tp-action='configure-tree']")?.addEventListener(
      "click",
      (event) => {
        event.preventDefault();
        void this.openTreeDialog();
      }
    );
    this.element.querySelector("[data-tp-action='close']")?.addEventListener(
      "click",
      (event) => {
        event.preventDefault();
        void this.close();
      }
    );
    const groupButtons = Array.from(
      this.element.querySelectorAll(
        "[data-tp-action='edit-group'], [data-tp-action='delete-group'], [data-tp-action='move-group-left'], [data-tp-action='move-group-right']"
      )
    );
    for (const button of groupButtons) {
      button.addEventListener("click", (event) => {
        event.preventDefault();
        const groupId = event.currentTarget.dataset.groupId;
        if (!groupId) return;
        switch (button.dataset.tpAction) {
          case "edit-group":
            void this.openGroupDialog(groupId);
            break;
          case "delete-group":
            void this.deleteGroup(groupId);
            break;
          case "move-group-left":
            void this.moveGroup(groupId, -1);
            break;
          case "move-group-right":
            void this.moveGroup(groupId, 1);
            break;
        }
      });
    }
    for (const node of Array.from(this.element.querySelectorAll(".tp-node"))) {
      const element = node;
      const talentId = element.dataset.talentId;
      const row = asNumber(element.dataset.row, 0);
      const col = asNumber(element.dataset.col, 0);
      const groupId = element.closest(".tp-group")?.dataset.groupId;
      element.addEventListener("click", (event) => {
        if (event.target.closest("button")) return;
        event.preventDefault();
        if (talentId) void this.openTalentDialog(talentId);
        else if (groupId) void this.createTalent(groupId, row, col);
      });
      if (talentId) {
        element.setAttribute("draggable", "true");
        element.addEventListener("dragstart", (event) => {
          event.dataTransfer?.setData(
            "text/plain",
            JSON.stringify({ kind: "talent", id: talentId })
          );
          if (event.dataTransfer) event.dataTransfer.effectAllowed = "link";
        });
        element.addEventListener("contextmenu", (event) => {
          event.preventDefault();
          void this.deleteTalent(talentId);
        });
      }
      element.addEventListener("dragover", (event) => {
        event.preventDefault();
        if (event.dataTransfer) event.dataTransfer.dropEffect = "link";
      });
      element.addEventListener("drop", (event) => {
        event.preventDefault();
        void this.handleDrop(event, groupId, row, col, talentId);
      });
    }
    this.drawLinks();
    this.resizeController?.abort();
    this.resizeController = new AbortController();
    window.addEventListener("resize", () => this.drawLinks(), {
      signal: this.resizeController.signal
    });
  }
  _onClose() {
    this.resizeController?.abort();
    super._onClose();
  }
  async addGroup() {
    const group = await this.repository.addGroup();
    await this.openGroupDialog(group.id);
    await this.render(true);
  }
  async moveGroup(groupId, direction) {
    await this.repository.moveGroup(groupId, direction);
    await this.render(true);
  }
  async deleteGroup(groupId) {
    const group = this.repository.getGroup(groupId);
    if (!group) return;
    const confirmed = await confirmDialog(
      localize("talent-points.talent-tree-editor.delete-group-title"),
      localize("talent-points.talent-tree-editor.delete-group-content", { name: group.name })
    );
    if (!confirmed) return;
    await this.repository.removeGroup(groupId, true);
    await this.render(true);
  }
  async createTalent(groupId, row, col) {
    const talentId = await this.repository.createTalent({ groupId, row, col });
    await this.openTalentDialog(talentId);
    await this.render(true);
  }
  async deleteTalent(talentId) {
    const talent = this.repository.getTalent(talentId);
    if (!talent) return;
    const confirmed = await confirmDialog(
      localize("talent-points.talent-tree-editor.delete-talent-title"),
      localize("talent-points.talent-tree-editor.delete-talent-content", { name: talent.name })
    );
    if (!confirmed) return;
    await this.repository.deleteTalent(talentId);
    await this.render(true);
  }
  async handleDrop(event, groupId, row, col, targetTalentId) {
    if (!groupId) return;
    const raw = event.dataTransfer?.getData("text/plain");
    if (!raw) return;
    let data;
    try {
      data = JSON.parse(raw);
    } catch {
      return;
    }
    if (data.kind === "talent" && data.id) {
      if (targetTalentId && targetTalentId !== data.id) {
        await this.repository.toggleLink(String(data.id), targetTalentId);
      } else if (!targetTalentId) {
        await this.repository.moveTalent(String(data.id), { groupId, row, col });
      }
      await this.render(true);
      return;
    }
    if (data.type === "JournalEntryPage" && data.uuid) {
      const page = await fromUuid(String(data.uuid));
      if (!page || page.parent?.uuid !== this.journal.uuid) {
        notify("warn", localize("talent-points.talent-tree-editor.drop-error"));
        return;
      }
      if (targetTalentId && targetTalentId !== page.uuid) {
        await this.repository.toggleLink(page.uuid, targetTalentId);
      } else if (!targetTalentId) {
        await this.repository.moveTalent(page.uuid, { groupId, row, col });
      }
      await this.render(true);
      return;
    }
    if (data.type === "Item" && data.uuid) {
      if (targetTalentId) {
        notify("warn", localize("talent-points.talent-tree-editor.drop-item-on-talent"));
        return;
      }
      const item = await fromUuid(data.uuid);
      if (!item) return;
      const closest = this.findClosestTalents(groupId, row, col);
      const talentId = await this.repository.createTalentFromItem(
        item,
        { groupId, row, col },
        { requiredTalents: closest.map((talent) => talent.id) }
      );
      await this.openTalentDialog(talentId);
      await this.render(true);
      return;
    }
    notify("warn", localize("talent-points.talent-tree-editor.drop-error"));
  }
  findClosestTalents(groupId, row, col) {
    const sameGroup = this.repository.talents.filter((talent) => talent.groupId === groupId);
    const adjacent = [];
    const diagonal = [];
    for (const talent of sameGroup) {
      const rowDistance = Math.abs(talent.row - row);
      const colDistance = Math.abs(talent.col - col);
      if (rowDistance === 0 && colDistance === 1 || colDistance === 0 && rowDistance === 1) {
        adjacent.push(talent);
      } else if (rowDistance === 1 && colDistance === 1) {
        diagonal.push(talent);
      }
    }
    if (adjacent.length > 0) return adjacent.slice(0, 1);
    return diagonal;
  }
  async openTreeDialog() {
    this.repository.refresh();
    const tree = this.repository.definition;
    const result = await FormDialogApp.open({
      title: localize("talent-points.talent-tree-editor.configure-tree-title"),
      sections: [
        {
          legend: localize("talent-points.talent-tree-editor.section-identity"),
          fields: [
            {
              name: "name",
              label: localize("talent-points.talent-tree-editor.tree-name"),
              type: "text",
              value: tree.name
            },
            {
              name: "description",
              label: localize("talent-points.talent-tree-editor.tree-description"),
              type: "textarea",
              value: tree.description ?? ""
            },
            {
              name: "pointsImage",
              label: localize("talent-points.talent-tree-editor.points-image"),
              hint: localize("talent-points.talent-tree-editor.points-image-hint"),
              type: "file",
              value: tree.pointsImage ?? ""
            }
          ]
        },
        {
          legend: localize("talent-points.talent-tree-editor.section-rules"),
          fields: [
            {
              name: "linkedTalentRule",
              label: localize("talent-points.talent-tree-editor.linked-rule"),
              hint: localize("talent-points.talent-tree-editor.linked-rule-hint"),
              type: "select",
              value: tree.linkedTalentRule ?? "some",
              options: [
                { value: "some", label: localize("talent-points.talent-tree-editor.rule-some") },
                { value: "all", label: localize("talent-points.talent-tree-editor.rule-all") }
              ]
            },
            {
              name: "multipleItemsRule",
              label: localize("talent-points.talent-tree-editor.items-rule"),
              hint: localize("talent-points.talent-tree-editor.items-rule-hint"),
              type: "select",
              value: tree.multipleItemsRule ?? "all",
              options: [
                { value: "all", label: localize("talent-points.talent-tree-editor.rule-all") },
                { value: "one", label: localize("talent-points.talent-tree-editor.rule-one") }
              ]
            },
            {
              name: "style",
              label: localize("talent-points.talent-tree-editor.style"),
              hint: localize("talent-points.talent-tree-editor.style-hint"),
              type: "select",
              value: tree.style ?? "square",
              options: [
                { value: "square", label: localize("talent-points.talent-tree-editor.style-square") },
                { value: "circle", label: localize("talent-points.talent-tree-editor.style-circle") }
              ]
            },
            {
              name: "independentPoints",
              label: localize("talent-points.talent-tree-editor.independent-points"),
              hint: localize("talent-points.talent-tree-editor.independent-points-hint"),
              type: "checkbox",
              value: Boolean(tree.independentPoints)
            },
            {
              name: "showPointsInGroup",
              label: localize("talent-points.talent-tree-editor.show-points-in-group"),
              hint: localize("talent-points.talent-tree-editor.show-points-in-group-hint"),
              type: "checkbox",
              value: Boolean(tree.showPointsInGroup)
            }
          ]
        }
      ]
    });
    if (!result) return;
    await this.repository.updateSettings({
      name: asString(result.name).trim() || tree.name,
      description: asString(result.description),
      pointsImage: asString(result.pointsImage),
      linkedTalentRule: result.linkedTalentRule === "all" ? "all" : "some",
      multipleItemsRule: result.multipleItemsRule === "one" ? "one" : "all",
      style: result.style === "circle" ? "circle" : "square",
      independentPoints: Boolean(result.independentPoints),
      showPointsInGroup: Boolean(result.showPointsInGroup)
    });
    await this.render(true);
  }
  async openGroupDialog(groupId) {
    const group = this.repository.getGroup(groupId);
    if (!group) return;
    const result = await FormDialogApp.open({
      title: localize("talent-points.talent-tree-editor.edit-group-title", { name: group.name }),
      sections: [
        {
          fields: [
            {
              name: "name",
              label: localize("talent-points.talent-tree-editor.group-name"),
              type: "text",
              value: group.name
            },
            {
              name: "color",
              label: localize("talent-points.talent-tree-editor.group-color"),
              type: "color",
              value: group.color
            },
            {
              name: "image",
              label: localize("talent-points.talent-tree-editor.group-image"),
              hint: localize("talent-points.talent-tree-editor.group-image-hint"),
              type: "file",
              value: group.image ?? ""
            },
            {
              name: "blurBackground",
              label: localize("talent-points.talent-tree-editor.group-blur"),
              type: "checkbox",
              value: Boolean(group.blurBackground)
            },
            {
              name: "sound",
              label: localize("talent-points.talent-tree-editor.group-sound"),
              hint: localize("talent-points.talent-tree-editor.group-sound-hint"),
              type: "file",
              value: group.sound ?? ""
            },
            {
              name: "minRows",
              label: localize("talent-points.talent-tree-editor.group-min-rows"),
              type: "number",
              min: 1,
              value: group.minRows
            },
            {
              name: "minCols",
              label: localize("talent-points.talent-tree-editor.group-min-cols"),
              type: "number",
              min: 1,
              value: group.minCols
            }
          ]
        }
      ]
    });
    if (!result) return;
    await this.repository.updateGroup(groupId, {
      name: asString(result.name).trim() || group.name,
      color: asString(result.color) || group.color,
      image: asString(result.image),
      blurBackground: Boolean(result.blurBackground),
      sound: asString(result.sound),
      minRows: Math.max(1, asNumber(result.minRows, group.minRows)),
      minCols: Math.max(1, asNumber(result.minCols, group.minCols))
    });
    await this.render(true);
  }
  async openTalentDialog(talentId) {
    this.repository.refresh();
    const tree = this.repository.definition;
    const talent = this.repository.getTalent(talentId);
    if (!talent) return;
    const groupOptions = tree.groups.map((group) => ({
      value: group.id,
      label: group.name
    }));
    const talentOptions = tree.talents.filter((candidate) => candidate.id !== talentId).map((candidate) => ({
      value: candidate.id,
      label: candidate.name
    }));
    const result = await FormDialogApp.open({
      title: localize("talent-points.talent-tree-editor.edit-talent-title", { name: talent.name }),
      width: 760,
      sections: [
        {
          legend: localize("talent-points.talent-tree-editor.section-identity"),
          fields: [
            {
              name: "name",
              label: localize("talent-points.talent-tree-editor.talent-name"),
              type: "text",
              value: talent.name
            },
            {
              name: "description",
              label: localize("talent-points.talent-tree-editor.talent-description"),
              type: "textarea",
              value: talent.description ?? ""
            },
            {
              name: "image",
              label: localize("talent-points.talent-tree-editor.talent-image"),
              type: "file",
              value: talent.image ?? ""
            },
            {
              name: "groupId",
              label: localize("talent-points.talent-tree-editor.talent-group"),
              type: "select",
              value: talent.groupId,
              options: groupOptions
            },
            {
              name: "row",
              label: localize("talent-points.talent-tree-editor.talent-row"),
              type: "number",
              min: 0,
              value: talent.row
            },
            {
              name: "col",
              label: localize("talent-points.talent-tree-editor.talent-col"),
              type: "number",
              min: 0,
              value: talent.col
            },
            {
              name: "color",
              label: localize("talent-points.talent-tree-editor.talent-color"),
              hint: localize("talent-points.talent-tree-editor.talent-color-hint"),
              type: "color",
              value: talent.color ?? ""
            },
            {
              name: "style",
              label: localize("talent-points.talent-tree-editor.talent-style"),
              type: "select",
              value: talent.style ?? "default",
              options: [
                { value: "default", label: localize("talent-points.talent-tree-editor.style-default") },
                { value: "square", label: localize("talent-points.talent-tree-editor.style-square") },
                { value: "circle", label: localize("talent-points.talent-tree-editor.style-circle") }
              ]
            },
            {
              name: "sound",
              label: localize("talent-points.talent-tree-editor.talent-sound"),
              type: "file",
              value: talent.sound ?? ""
            }
          ]
        },
        {
          legend: localize("talent-points.talent-tree-editor.section-rules"),
          fields: [
            {
              name: "maxPoints",
              label: localize("talent-points.talent-tree-editor.talent-points"),
              hint: localize("talent-points.talent-tree-editor.talent-points-hint"),
              type: "number",
              min: 1,
              value: talent.maxPoints
            },
            {
              name: "allowIncompleteProgression",
              label: localize("talent-points.talent-tree-editor.allow-incomplete"),
              hint: localize("talent-points.talent-tree-editor.allow-incomplete-hint"),
              type: "number",
              min: 0,
              value: talent.allowIncompleteProgression ?? 0
            },
            {
              name: "minimumPointsInGroup",
              label: localize("talent-points.talent-tree-editor.minimum-group"),
              hint: localize("talent-points.talent-tree-editor.minimum-group-hint"),
              type: "number",
              min: 0,
              value: talent.minimumPointsInGroup ?? 0
            },
            {
              name: "mutualExclusion",
              label: localize("talent-points.talent-tree-editor.mutual-exclusion"),
              hint: localize("talent-points.talent-tree-editor.mutual-exclusion-hint"),
              type: "number",
              min: 0,
              value: talent.mutualExclusion ?? 0
            },
            {
              name: "linkedTalentRule",
              label: localize("talent-points.talent-tree-editor.talent-linked-rule"),
              hint: localize("talent-points.talent-tree-editor.talent-linked-rule-hint"),
              type: "text",
              value: talentRuleValue(talent.linkedTalentRule),
              placeholder: "some | all | 2"
            },
            {
              name: "requiredTalents",
              label: localize("talent-points.talent-tree-editor.required-talents"),
              hint: localize("talent-points.talent-tree-editor.required-talents-hint"),
              type: "multiselect",
              value: talent.requiredTalents ?? [],
              options: talentOptions
            },
            {
              name: "lockoutTalents",
              label: localize("talent-points.talent-tree-editor.lockout-talents"),
              hint: localize("talent-points.talent-tree-editor.lockout-talents-hint"),
              type: "multiselect",
              value: talent.lockoutTalents ?? [],
              options: talentOptions
            },
            {
              name: "requirements",
              label: localize("talent-points.talent-tree-editor.requirements"),
              hint: localize("talent-points.talent-tree-editor.requirements-hint"),
              type: "requirements",
              value: talent.requirements ?? []
            }
          ]
        },
        {
          legend: localize("talent-points.talent-tree-editor.section-effects"),
          fields: [
            {
              name: "itemUuids",
              label: localize("talent-points.talent-tree-editor.items"),
              hint: localize("talent-points.talent-tree-editor.items-hint"),
              type: "uuid-list",
              value: talent.itemUuids ?? []
            },
            {
              name: "conditionScript",
              label: localize("talent-points.talent-tree-editor.condition-script"),
              hint: localize("talent-points.talent-tree-editor.condition-script-hint"),
              type: "script",
              value: talent.conditionScript ?? ""
            },
            {
              name: "onUnlockScript",
              label: localize("talent-points.talent-tree-editor.unlock-script"),
              hint: localize("talent-points.talent-tree-editor.unlock-script-hint"),
              type: "script",
              value: talent.onUnlockScript ?? ""
            }
          ]
        }
      ]
    });
    if (!result) return;
    const draft = {
      name: asString(result.name).trim() || talent.name,
      description: asString(result.description),
      image: asString(result.image),
      groupId: asString(result.groupId) || talent.groupId,
      row: Math.max(0, asNumber(result.row, talent.row)),
      col: Math.max(0, asNumber(result.col, talent.col)),
      maxPoints: Math.max(1, asNumber(result.maxPoints, 1)),
      allowIncompleteProgression: Math.max(0, asNumber(result.allowIncompleteProgression, 0)),
      minimumPointsInGroup: Math.max(0, asNumber(result.minimumPointsInGroup, 0)),
      requirements: result.requirements ?? [],
      requiredTalents: (result.requiredTalents ?? []).filter((id) => id !== talentId),
      linkedTalentRule: parseTalentRule(result.linkedTalentRule),
      lockoutTalents: (result.lockoutTalents ?? []).filter((id) => id !== talentId),
      mutualExclusion: Math.max(0, asNumber(result.mutualExclusion, 0)),
      conditionScript: asString(result.conditionScript),
      onUnlockScript: asString(result.onUnlockScript),
      itemUuids: result.itemUuids ?? [],
      color: asString(result.color),
      style: normalizeTalentStyle(result.style),
      sound: asString(result.sound)
    };
    await this.repository.saveTalent(talentId, draft);
    await this.render(true);
  }
  drawLinks() {
    const tree = this.repository.refresh();
    const edges = getTalentEdges(tree.talents);
    for (const group of tree.groups) {
      const groupElement = this.element.querySelector(
        `.tp-group[data-group-id="${group.id}"]`
      );
      if (!groupElement) continue;
      for (const previous of Array.from(groupElement.querySelectorAll("svg.tp-links"))) {
        previous.remove();
      }
      const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
      const bounds = groupElement.getBoundingClientRect();
      const origin = { x: bounds.x + 4, y: bounds.y + 4 };
      svg.setAttribute("width", "100%");
      svg.setAttribute("height", "100%");
      svg.setAttribute("viewBox", `0 0 ${Math.max(1, bounds.width - 8)} ${Math.max(1, bounds.height - 8)}`);
      svg.classList.add("tp-links");
      for (const edge of edges) {
        const source = tree.talents.find((talent) => talent.id === edge.from);
        const target = tree.talents.find((talent) => talent.id === edge.to);
        if (!source || !target || source.groupId !== group.id || target.groupId !== group.id) continue;
        const sourceElement = this.element.querySelector(
          `.tp-node[data-talent-id="${edge.from}"]`
        );
        const targetElement = this.element.querySelector(
          `.tp-node[data-talent-id="${edge.to}"]`
        );
        if (!sourceElement || !targetElement) continue;
        const sourceRect = sourceElement.getBoundingClientRect();
        const targetRect = targetElement.getBoundingClientRect();
        const x1 = sourceRect.x + sourceRect.width / 2 - origin.x;
        const y1 = sourceRect.y + sourceRect.height / 2 - origin.y;
        const x2 = targetRect.x + targetRect.width / 2 - origin.x;
        const y2 = targetRect.y + targetRect.height / 2 - origin.y;
        const mx = (x1 + x2) / 2;
        const my = (y1 + y2) / 2;
        const line = document.createElementNS("http://www.w3.org/2000/svg", "line");
        line.setAttribute("x1", String(x1));
        line.setAttribute("y1", String(y1));
        line.setAttribute("x2", String(x2));
        line.setAttribute("y2", String(y2));
        line.setAttribute("stroke", group.color);
        line.setAttribute("stroke-width", String(TALENT_LINE_WIDTH));
        const arrow = document.createElementNS("http://www.w3.org/2000/svg", "path");
        arrow.setAttribute("d", "M-3,-3 L-3,3 L3,0 Z");
        arrow.setAttribute("fill", group.color);
        arrow.setAttribute("stroke", "black");
        arrow.setAttribute("stroke-width", "1");
        arrow.setAttribute(
          "transform",
          `translate(${mx}, ${my}) rotate(${Math.atan2(y1 - y2, x1 - x2) * 180 / Math.PI})`
        );
        svg.appendChild(line);
        svg.appendChild(arrow);
      }
      groupElement.appendChild(svg);
    }
  }
};

// src/foundry/apps/talent-manager.ts
var TalentManager = class extends HandlebarsApplication {
  static DEFAULT_OPTIONS = {
    classes: [APP_IDS.manager],
    tag: "div",
    window: {
      frame: true,
      positioned: true,
      title: "talent-points.talent-manager.title",
      icon: "fas fa-list",
      minimizable: true,
      resizable: true,
      contentTag: "section",
      contentClasses: ["tp-content"]
    },
    position: {
      width: 680,
      height: 520
    }
  };
  static PARTS = {
    content: {
      template: `${TEMPLATE_ROOT}/${APP_IDS.manager}.hbs`
    }
  };
  async _prepareContext() {
    const trees = listTalentTrees(false).map((journal) => {
      const tree = readTalentTree(journal);
      return {
        uuid: tree.id,
        name: tree.name,
        description: tree.description ?? "",
        groups: tree.groups.length,
        talents: tree.talents.length
      };
    });
    return { trees };
  }
  _onRender() {
    super._onRender();
    this.element.querySelector("[data-tp-action='create']")?.addEventListener(
      "click",
      (event) => {
        event.preventDefault();
        void this.createTree();
      }
    );
    const editButtons = Array.from(
      this.element.querySelectorAll("[data-tp-action='edit']")
    );
    for (const button of editButtons) {
      button.addEventListener("click", (event) => {
        event.preventDefault();
        const uuid = event.currentTarget.dataset.uuid;
        if (uuid) void this.editTree(uuid);
      });
    }
    const permissionButtons = Array.from(
      this.element.querySelectorAll("[data-tp-action='permissions']")
    );
    for (const button of permissionButtons) {
      button.addEventListener("click", (event) => {
        event.preventDefault();
        const uuid = event.currentTarget.dataset.uuid;
        if (uuid) void this.editPermissions(uuid);
      });
    }
    const deleteButtons = Array.from(
      this.element.querySelectorAll("[data-tp-action='delete']")
    );
    for (const button of deleteButtons) {
      button.addEventListener("click", (event) => {
        event.preventDefault();
        const uuid = event.currentTarget.dataset.uuid;
        if (uuid) void this.deleteTree(uuid);
      });
    }
  }
  async createTree() {
    const result = await FormDialogApp.open({
      title: localize("talent-points.talent-manager.new-tree-title"),
      sections: [
        {
          fields: [
            {
              name: "name",
              label: localize("talent-points.talent-manager.tree-name"),
              type: "text",
              placeholder: localize("talent-points.talent-manager.tree-name-placeholder")
            },
            {
              name: "description",
              label: localize("talent-points.talent-manager.tree-description"),
              type: "textarea",
              rows: 3
            }
          ]
        }
      ],
      submitLabel: localize("talent-points.form.create")
    });
    if (!result) return;
    await JournalTalentTreeRepository.create(
      String(result.name ?? ""),
      String(result.description ?? "")
    );
    await this.render(true);
  }
  async editTree(uuid) {
    const document2 = await fromUuid(uuid);
    if (!document2) return;
    new TalentTreeEditor(document2).render(true);
  }
  async editPermissions(uuid) {
    const document2 = await fromUuid(uuid);
    if (!document2) return;
    const OwnershipConfig = foundry.applications?.apps?.DocumentOwnershipConfig ?? globalThis.DocumentOwnershipConfig;
    if (!OwnershipConfig) {
      notify("warn", localize("talent-points.talent-manager.permissions"));
      return;
    }
    new OwnershipConfig({ document: document2 }).render(true);
  }
  async deleteTree(uuid) {
    const document2 = await fromUuid(uuid);
    if (!document2) return;
    const confirmed = await confirmDialog(
      localize("talent-points.talent-manager.delete-title"),
      localize("talent-points.talent-manager.delete-content", { name: document2.name })
    );
    if (!confirmed) return;
    await document2.delete();
    notify("info", localize("talent-points.notifications.tree-deleted", { name: document2.name }));
    await this.render(true);
  }
};

// src/settings.ts
var DEFAULTS = {
  playerOwnedOnly: false,
  playersCantEditPoints: false,
  playersCantRemovePoints: false
};
function registerSettings() {
  game.settings.register(MODULE_ID, "playerOwnedOnly", {
    name: `${MODULE_ID}.settings.playerOwnedOnly.name`,
    hint: `${MODULE_ID}.settings.playerOwnedOnly.hint`,
    scope: "world",
    config: true,
    default: DEFAULTS.playerOwnedOnly,
    type: Boolean
  });
  game.settings.register(MODULE_ID, "playersCantEditPoints", {
    name: `${MODULE_ID}.settings.playersCantEditPoints.name`,
    hint: `${MODULE_ID}.settings.playersCantEditPoints.hint`,
    scope: "world",
    config: true,
    default: DEFAULTS.playersCantEditPoints,
    type: Boolean
  });
  game.settings.register(MODULE_ID, "playersCantRemovePoints", {
    name: `${MODULE_ID}.settings.playersCantRemovePoints.name`,
    hint: `${MODULE_ID}.settings.playersCantRemovePoints.hint`,
    scope: "world",
    config: true,
    default: DEFAULTS.playersCantRemovePoints,
    type: Boolean
  });
  game.settings.registerMenu(MODULE_ID, "talent-manager-menu", {
    name: `${MODULE_ID}.settings.manager.name`,
    label: `${MODULE_ID}.settings.manager.label`,
    hint: `${MODULE_ID}.settings.manager.hint`,
    icon: "fas fa-code-branch",
    type: TalentManager,
    restricted: true
  });
}
function getSetting(key) {
  return Boolean(game.settings.get(MODULE_ID, key));
}

// src/foundry/apps/talent-points-app.ts
var REASON_FALLBACK = {
  "not-allowed": "not-allowed",
  "unknown-talent": "unknown-talent",
  "no-points": "no-points",
  "max-points": "max-points",
  requirements: "requirements",
  "minimum-group-points": "minimum-group-points",
  condition: "condition",
  "locked-out": "locked-out",
  "missing-required-talents": "missing-required-talents",
  "mutual-exclusion": "mutual-exclusion",
  "nothing-to-refund": "nothing-to-refund",
  "dependency-locked": "dependency-locked"
};
var TalentPointsApp = class extends HandlebarsApplication {
  actor;
  definition;
  engine;
  operation = false;
  resizeController;
  constructor(actor) {
    super();
    this.actor = typeof actor === "string" ? fromUuidSync(actor) : actor;
  }
  static DEFAULT_OPTIONS = {
    classes: [APP_IDS.actor],
    tag: "div",
    window: {
      frame: true,
      positioned: true,
      title: "talent-points.talent-points-app.title",
      icon: "fas fa-code-branch",
      minimizable: true,
      resizable: true,
      contentTag: "section",
      contentClasses: ["tp-content"]
    },
    position: {
      width: 780,
      height: 640
    }
  };
  static PARTS = {
    content: {
      template: `${TEMPLATE_ROOT}/${APP_IDS.actor}.hbs`,
      scrollable: [".tp-groups"],
      classes: ["tp-scrollable"]
    }
  };
  get title() {
    return `${localize("talent-points.talent-points-app.title")}: ${this.actor?.name ?? ""}`;
  }
  async _prepareContext() {
    const trees = listTalentTrees();
    const treeOptions = trees.map((journal) => ({
      key: journal.uuid,
      label: journal.name,
      selected: false
    }));
    if (trees.length === 0) {
      return {
        hasTrees: false,
        treeOptions,
        treeName: "",
        treeDescription: "",
        groups: [],
        points: 0,
        earned: 0,
        spent: 0,
        canEditPoints: false,
        canRemovePoints: false,
        pointsImage: ""
      };
    }
    const selectedUuid = getSelectedTalentTree(this.actor);
    const selected = trees.find((journal) => journal.uuid === selectedUuid) ?? trees[0];
    const tree = readTalentTree(selected);
    const state = loadProgression(this.actor, tree);
    const engine = this.createEngine(tree, state);
    await engine.prepare();
    this.definition = tree;
    this.engine = engine;
    const progress = engine.getProgress();
    const statuses = await engine.statuses();
    const ownsActor = game.user.isGM || Boolean(this.actor?.isOwner);
    const canEditPoints = ownsActor && (game.user.isGM || !getSetting("playersCantEditPoints"));
    const canRemovePoints = ownsActor && (game.user.isGM || !getSetting("playersCantRemovePoints"));
    for (const option of treeOptions) option.selected = option.key === tree.id;
    const groups = await Promise.all(
      tree.groups.map(async (group) => {
        const layout = buildGrid(group, tree.talents);
        const cells = await Promise.all(
          layout.cells.map(async (cell) => {
            if (!cell.talent) {
              return { empty: true, row: cell.row, col: cell.col };
            }
            const status = statuses[cell.talent.id];
            const round = cell.talent.style === "circle" || cell.talent.style !== "square" && tree.style === "circle";
            return {
              empty: false,
              row: cell.row,
              col: cell.col,
              id: cell.talent.id,
              name: cell.talent.name,
              image: cell.talent.image || "icons/svg/aura.svg",
              tooltip: await this.buildTooltip(tree, status),
              unlocked: status.unlocked,
              available: status.available,
              excluded: status.excluded,
              round,
              color: cell.talent.color || "",
              spent: status.spent,
              maxPoints: status.maxPoints,
              showPoints: status.maxPoints > 1,
              cssClass: [
                round ? "round" : "",
                status.unlocked ? "is-unlocked" : "",
                status.available ? "can-be-unlocked" : "",
                status.excluded ? "excluded" : ""
              ].filter(Boolean).join(" ")
            };
          })
        );
        return {
          ...group,
          gridTemplate: layout.gridTemplate,
          spent: progress.groupSpent[group.id] ?? 0,
          showSpent: Boolean(tree.showPointsInGroup) && tree.groups.length > 1,
          cells
        };
      })
    );
    return {
      hasTrees: true,
      treeOptions,
      treeName: tree.name,
      treeDescription: tree.description ?? "",
      groups,
      points: progress.points,
      earned: progress.earned,
      spent: progress.spent,
      canEditPoints,
      canRemovePoints,
      pointsImage: tree.pointsImage ?? ""
    };
  }
  _onRender() {
    super._onRender();
    const treeSelect = this.element.querySelector(
      "select[name='selectedTree']"
    );
    treeSelect?.addEventListener("change", async () => {
      await setSelectedTalentTree(this.actor, treeSelect.value);
      await this.render(true);
    });
    const pointsInput = this.element.querySelector(
      "input[name='points']"
    );
    pointsInput?.addEventListener("change", async () => {
      if (!this.definition) return;
      if (!this.canControlActor() || game.user.isGM === false && getSetting("playersCantEditPoints")) {
        notify("warn", localize("talent-points.notifications.points-locked"));
        await this.render(true);
        return;
      }
      await setAvailablePoints(this.actor, this.definition, Number(pointsInput.value));
      await this.render(true);
    });
    const talentNodes = Array.from(
      this.element.querySelectorAll(".tp-node[data-talent-id]")
    );
    for (const node of talentNodes) {
      const talentId = node.getAttribute("data-talent-id");
      if (!talentId) continue;
      node.addEventListener("click", (event) => {
        event.preventDefault();
        void this.allocate(talentId);
      });
      node.addEventListener("contextmenu", (event) => {
        event.preventDefault();
        void this.refund(talentId);
      });
    }
    this.drawLinks();
    this.resizeController?.abort();
    this.resizeController = new AbortController();
    window.addEventListener("resize", () => this.drawLinks(), {
      signal: this.resizeController.signal
    });
  }
  _onClose() {
    this.resizeController?.abort();
    super._onClose();
  }
  createEngine(tree, state) {
    return new TalentEngine({
      tree,
      state,
      actor: this.actor,
      onScriptError: (error, script) => {
        console.error("[talent-points] Script error", error, script);
        notify("error", localize("talent-points.errors.script"));
      }
    });
  }
  canControlActor() {
    return game.user.isGM || Boolean(this.actor?.isOwner);
  }
  async allocate(talentId) {
    if (this.operation || !this.definition) return;
    if (!this.canControlActor()) {
      notify("warn", localize("talent-points.reasons.not-allowed"));
      return;
    }
    this.operation = true;
    try {
      const state = loadProgression(this.actor, this.definition);
      const engine = this.createEngine(this.definition, state);
      await engine.prepare();
      const result = await engine.tryAllocate(talentId);
      if (!result.allowed) {
        notify("warn", this.reasonMessage(result));
        return;
      }
      const talent = engine.getTalent(talentId);
      await saveProgression(this.actor, this.definition, result.state);
      await applyTalentChange({
        actor: this.actor,
        tree: this.definition,
        talent,
        spent: result.spent,
        becameUnlocked: result.becameUnlocked,
        engine,
        state: result.state
      });
      await this.render(true);
    } catch (error) {
      console.error("[talent-points] Allocation failed", error);
      notify("error", localize("talent-points.errors.allocation"));
    } finally {
      this.operation = false;
    }
  }
  async refund(talentId) {
    if (this.operation || !this.definition) return;
    if (!this.canControlActor()) {
      notify("warn", localize("talent-points.reasons.not-allowed"));
      return;
    }
    if (!(game.user.isGM || !getSetting("playersCantRemovePoints"))) {
      notify("warn", localize("talent-points.notifications.refund-locked"));
      return;
    }
    this.operation = true;
    try {
      const state = loadProgression(this.actor, this.definition);
      const engine = this.createEngine(this.definition, state);
      const result = engine.tryRefund(talentId);
      if (!result.allowed) {
        notify("warn", this.reasonMessage(result));
        return;
      }
      const talent = engine.getTalent(talentId);
      await saveProgression(this.actor, this.definition, result.state);
      await applyTalentChange({
        actor: this.actor,
        tree: this.definition,
        talent,
        spent: result.spent,
        becameUnlocked: false,
        playUnlockSound: false,
        engine,
        state: result.state
      });
      await this.render(true);
    } catch (error) {
      console.error("[talent-points] Refund failed", error);
      notify("error", localize("talent-points.errors.refund"));
    } finally {
      this.operation = false;
    }
  }
  reasonMessage(result) {
    return result.reasons.map((reason) => localize(`talent-points.reasons.${REASON_FALLBACK[reason] ?? "not-allowed"}`)).join(" ");
  }
  async buildTooltip(tree, status) {
    const talent = status.talent;
    const requirementResults = status.allocation.requirementResults;
    const requirements = requirementResults.map((result) => {
      const label = result.requirement.label || result.requirement.attribute || "";
      return `<span class="tp-requirement ${result.met ? "valid" : "invalid"}">${escapeHtml(label)} ${escapeHtml(
        String(result.requirement.value ?? "")
      )}</span>`;
    }).join("");
    const requiredNames = (talent.requiredTalents ?? []).map((id) => tree.talents.find((candidate) => candidate.id === id)?.name).filter((name) => Boolean(name)).map((name) => `<span class="tp-requirement">${escapeHtml(name)}</span>`).join("");
    const mutualExclusion = (talent.mutualExclusion ?? 0) > 0 ? `<p class="tp-mutual-exclusion">${escapeHtml(
      localize("talent-points.talent-points-app.mutual-exclusion", {
        count: talent.mutualExclusion
      })
    )}</p>` : "";
    const statusLine = status.unlocked ? `<p class="tp-tooltip-status">${escapeHtml(localize("talent-points.talent-points-app.unlocked"))}</p>` : status.available ? `<p class="tp-tooltip-status available">${escapeHtml(localize("talent-points.talent-points-app.available"))}</p>` : "";
    const tier = status.tier !== null && status.tier > 0 ? `<p class="tp-tooltip-tier">${escapeHtml(
      localize("talent-points.talent-points-app.tier", { tier: status.tier })
    )}</p>` : "";
    const html = `<figure>
      <img src="${escapeHtml(talent.image || "icons/svg/aura.svg")}" alt="${escapeHtml(talent.name)}" />
      <h1>${escapeHtml(talent.name)}</h1>
    </figure>
    ${statusLine}
    <p class="tp-tooltip-cost">${escapeHtml(
      localize("talent-points.talent-points-app.cost", { points: status.maxPoints })
    )}</p>
    ${tier}
    ${requirements || requiredNames ? `<div class="tp-tooltip-requirements"><strong>${escapeHtml(
      localize("talent-points.talent-points-app.prerequisites")
    )}</strong>${requirements}${requiredNames}</div>` : ""}
    ${mutualExclusion}
    ${await enrichHtml(talent.description ?? "")}`;
    return html;
  }
  drawLinks() {
    if (!this.definition) return;
    const edges = getTalentEdges(this.definition.talents);
    for (const group of this.definition.groups) {
      const groupElement = this.element.querySelector(
        `.tp-group[data-group-id="${group.id}"]`
      );
      if (!groupElement) continue;
      for (const previous of Array.from(groupElement.querySelectorAll("svg.tp-links"))) {
        previous.remove();
      }
      const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
      const bounds = groupElement.getBoundingClientRect();
      const origin = { x: bounds.x + 4, y: bounds.y + 4 };
      svg.setAttribute("width", "100%");
      svg.setAttribute("height", "100%");
      svg.setAttribute("viewBox", `0 0 ${Math.max(1, bounds.width - 8)} ${Math.max(1, bounds.height - 8)}`);
      svg.classList.add("tp-links");
      for (const edge of edges) {
        const source = this.definition.talents.find((talent) => talent.id === edge.from);
        const target = this.definition.talents.find((talent) => talent.id === edge.to);
        if (!source || !target || source.groupId !== group.id || target.groupId !== group.id) continue;
        const sourceElement = this.element.querySelector(
          `.tp-node[data-talent-id="${edge.from}"]`
        );
        const targetElement = this.element.querySelector(
          `.tp-node[data-talent-id="${edge.to}"]`
        );
        if (!sourceElement || !targetElement) continue;
        const sourceRect = sourceElement.getBoundingClientRect();
        const targetRect = targetElement.getBoundingClientRect();
        const x1 = sourceRect.x + sourceRect.width / 2 - origin.x;
        const y1 = sourceRect.y + sourceRect.height / 2 - origin.y;
        const x2 = targetRect.x + targetRect.width / 2 - origin.x;
        const y2 = targetRect.y + targetRect.height / 2 - origin.y;
        const line = document.createElementNS("http://www.w3.org/2000/svg", "line");
        line.setAttribute("x1", String(x1));
        line.setAttribute("y1", String(y1));
        line.setAttribute("x2", String(x2));
        line.setAttribute("y2", String(y2));
        line.setAttribute("stroke", group.color);
        line.setAttribute("stroke-width", String(TALENT_LINE_WIDTH));
        if (this.engine && !(this.engine.isUnlocked(edge.from) && this.engine.isUnlocked(edge.to))) {
          line.classList.add("inactive");
        }
        svg.appendChild(line);
      }
      groupElement.appendChild(svg);
    }
  }
};
function escapeHtml(value) {
  return foundry.utils.escapeHTML?.(value) ?? value;
}
function openTalentPointsApp(actor) {
  const app = new TalentPointsApp(actor);
  app.render(true);
  return app;
}

// src/api.ts
async function resolveActor(actor) {
  if (!actor) throw new Error("[talent-points] An actor is required.");
  if (typeof actor === "string") {
    const document2 = await fromUuid(actor);
    if (!document2) throw new Error(`[talent-points] Actor not found: ${actor}`);
    return document2;
  }
  if (actor.actor) return actor.actor;
  return actor;
}
async function resolveTree(actor, treeUuid) {
  if (treeUuid) {
    const document2 = await getTalentTreeDocument(treeUuid);
    if (document2) return readTalentTree(document2);
  }
  const selected = actor?.getFlag?.(MODULE_ID, "progression")?.selectedTalentTree;
  const trees = listTalentTrees();
  const journal = trees.find((candidate) => candidate.uuid === selected) ?? trees[0];
  if (!journal) {
    throw new Error(localize("talent-points.talent-points-app.no-trees"));
  }
  return readTalentTree(journal);
}
function createApi() {
  return {
    async grantPoints(actor, points, treeUuid) {
      const document2 = await resolveActor(actor);
      const tree = await resolveTree(document2, treeUuid);
      return grantPoints(document2, tree, points);
    },
    async getPoints(actor, treeUuid) {
      const document2 = await resolveActor(actor);
      const tree = await resolveTree(document2, treeUuid);
      return loadProgression(document2, tree).points;
    },
    async setPoints(actor, points, treeUuid) {
      const document2 = await resolveActor(actor);
      const tree = await resolveTree(document2, treeUuid);
      return setAvailablePoints(document2, tree, points);
    },
    async getProgress(actor, treeUuid) {
      const document2 = await resolveActor(actor);
      const tree = await resolveTree(document2, treeUuid);
      return getTreeProgress(tree, loadProgression(document2, tree));
    },
    async getState(actor, treeUuid) {
      const document2 = await resolveActor(actor);
      const tree = await resolveTree(document2, treeUuid);
      return loadProgression(document2, tree);
    },
    async setTalentPoints(actor, talentId, points, treeUuid) {
      const document2 = await resolveActor(actor);
      const tree = await resolveTree(document2, treeUuid);
      const state = loadProgression(document2, tree);
      const current = state.talents[talentId] ?? 0;
      const next = Math.max(0, Math.floor(Number(points) || 0));
      const delta = next - current;
      if (delta === 0) return current;
      if (delta > 0 && state.points < delta) {
        throw new Error(localize("talent-points.reasons.no-points"));
      }
      state.points -= delta;
      if (next === 0) delete state.talents[talentId];
      else state.talents[talentId] = next;
      await saveProgression(document2, tree, state);
      return next;
    },
    listTrees() {
      return listTalentTrees(false).map((journal) => readTalentTree(journal));
    },
    async createTree(name, description = "") {
      return JournalTalentTreeRepository.create(name, description);
    },
    open(actor) {
      return openTalentPointsApp(actor);
    },
    TalentEngine,
    async grantSkillPoints(actor, points, options = {}) {
      const document2 = await resolveActor(actor);
      const tree = await resolveTree(document2, options.skillTree?.uuid);
      return grantPoints(document2, tree, points);
    },
    async getSkillTreePoints(actor, treeUuid) {
      const document2 = await resolveActor(actor);
      const tree = await resolveTree(document2, treeUuid);
      const progress = getTreeProgress(tree, loadProgression(document2, tree));
      return { ...progress.groupSpent, total: progress.earned };
    },
    apps: {
      TalentPointsApp,
      TalentTreeEditor,
      TalentManager,
      SkillTreeActor: TalentPointsApp,
      SkillTreeApplication: TalentTreeEditor,
      SkillTreeManager: TalentManager
    }
  };
}

// src/foundry/header-buttons.ts
function openActorTree(actor) {
  const trees = listTalentTrees();
  const selected = getSelectedTalentTree(actor);
  const tree = trees.find((candidate) => candidate.uuid === selected) ?? trees[0];
  if (!tree) {
    notify("warn", localize("talent-points.talent-points-app.no-trees"));
    return;
  }
  new TalentPointsApp(actor).render(true);
}
function openJournalEditor(journal) {
  if (!journal?.getFlag?.(MODULE_ID, "isTalentTree")) return;
  new TalentTreeEditor(journal).render(true);
}
function shouldShowActorButton(document2) {
  if (!document2) return false;
  if (!document2.hasPlayerOwner && getSetting("playerOwnedOnly")) return false;
  return Boolean(document2.isOwner);
}
function registerHeaderButtons() {
  Hooks.on("getHeaderControlsJournalSheetV2", (app, buttons) => {
    const journal = app.document;
    if (!journal?.isOwner || !isTalentTree(journal)) return;
    buttons.push({
      label: `${MODULE_ID}.header-button.label`,
      class: "talent-points-header-button",
      icon: "fas fa-code-branch",
      onClick: () => openJournalEditor(journal)
    });
  });
  Hooks.on("getJournalSheetHeaderButtons", (app, buttons) => {
    const journal = app.object;
    if (!journal?.isOwner || !isTalentTree(journal)) return;
    buttons.push({
      label: `${MODULE_ID}.header-button.label`,
      class: "talent-points-header-button",
      icon: "fas fa-code-branch",
      onclick: () => openJournalEditor(journal)
    });
  });
  Hooks.on("getHeaderControlsActorSheetV2", (app, buttons) => {
    const actor = app.document;
    if (!shouldShowActorButton(actor)) return;
    buttons.push({
      label: `${MODULE_ID}.header-button.label`,
      class: "talent-points-header-button",
      icon: "fas fa-code-branch",
      onClick: () => openActorTree(actor)
    });
  });
  Hooks.on("getActorSheetHeaderButtons", (app, buttons) => {
    const actor = app.object;
    if (!shouldShowActorButton(actor)) return;
    buttons.unshift({
      label: `${MODULE_ID}.header-button.label`,
      class: "talent-points-header-button",
      icon: "fas fa-code-branch",
      onclick: () => openActorTree(actor)
    });
  });
}

// src/main.ts
Hooks.once("init", () => {
  registerSettings();
  console.info(`[${MODULE_ID}] Initialized.`);
});
Hooks.once("ready", () => {
  const api = createApi();
  const module = game.modules.get(MODULE_ID);
  if (module) {
    module.api = api;
    module.API = api;
  }
  game.talentPoints = api;
  registerHeaderButtons();
  Hooks.on("canvasReady", () => {
  });
  console.info(`[${MODULE_ID}] Ready.`, localize("talent-points.talent-points-app.title"));
});
export {
  DEFAULT_GROUP_DATA,
  DEFAULT_TALENT_DATA,
  JournalTalentTreeRepository,
  MODULE_ID,
  OPERATORS,
  TalentEngine,
  TalentManager,
  TalentPointsApp,
  TalentTreeEditor,
  buildGrid,
  buildGroupLayouts,
  checkRequirement,
  checkRequirements,
  compareValues,
  createEmptyTree,
  createGroup,
  createTalent,
  defaultAttributeResolver,
  formatRequirementsText,
  getDependentTalents,
  getGroupSpent,
  getIncompleteThreshold,
  getMaxPoints,
  getNextFreeCell,
  getPathValue,
  getPrerequisiteState,
  getSpent,
  getTalentAt,
  getTalentEdges,
  getTalentTier,
  getTreeProgress,
  isLockedOut,
  isMutuallyExcluded,
  isTalentUnlocked,
  isTalentUnlockedInState,
  isTieredTalent,
  normalizeLinkedRule,
  normalizeOperator,
  normalizeRequirement,
  parseRequirementsText,
  requirementLabel,
  resolveLinkedRule,
  runConditionScript,
  runScript,
  sharesRequiredTalent
};
//# sourceMappingURL=talent-points.js.map
