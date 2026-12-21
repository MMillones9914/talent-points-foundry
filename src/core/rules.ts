import type {
  LinkedTalentRule,
  ProgressionState,
  TalentDefinition,
  TalentId,
  TalentRequirement,
  TalentTreeDefinition,
  TalentTreeProgress,
} from "./types";

export function getSpent(state: ProgressionState, talentId: TalentId): number {
  const value = Number(state.talents[talentId] ?? 0);
  return Number.isFinite(value) ? Math.max(0, Math.floor(value)) : 0;
}

export function getMaxPoints(talent: TalentDefinition): number {
  const value = Number(talent.maxPoints ?? 1);
  return Number.isFinite(value) ? Math.max(1, Math.floor(value)) : 1;
}

export function getIncompleteThreshold(talent: TalentDefinition): number {
  const value = Number(talent.allowIncompleteProgression ?? 0);
  return Number.isFinite(value) ? Math.max(0, Math.floor(value)) : 0;
}

/** Unlocked means "can be used as a prerequisite". */
export function isTalentUnlocked(talent: TalentDefinition, spent: number): boolean {
  const invested = Math.max(0, Math.floor(Number(spent) || 0));
  const threshold = getIncompleteThreshold(talent);

  if (threshold > 0 && invested >= threshold) return true;
  // Tiered talents become unlocked as soon as the first tier is reached, even
  // though they can still be improved up to their maximum points.
  if (isTieredTalent(talent)) return invested >= 1;
  return invested >= getMaxPoints(talent);
}

export function isTalentUnlockedInState(
  talent: TalentDefinition,
  state: ProgressionState,
): boolean {
  return isTalentUnlocked(talent, getSpent(state, talent.id));
}

export function isTieredTalent(talent: TalentDefinition): boolean {
  const itemCount = talent.itemUuids?.length ?? 0;
  return itemCount > 1 && getMaxPoints(talent) > 1;
}

/**
 * Returns the current tier for a tiered talent.
 * - `null` when the talent is not tiered.
 * - `0` when tiered but no points were spent.
 */
export function getTalentTier(talent: TalentDefinition, spent: number): number | null {
  if (!isTieredTalent(talent)) return null;

  const itemCount = talent.itemUuids?.length ?? 0;
  const invested = Math.max(0, Math.floor(Number(spent) || 0));
  if (invested <= 0) return 0;

  const pointsPerItem = Math.ceil(getMaxPoints(talent) / itemCount);
  return Math.min(itemCount, Math.max(1, Math.ceil(invested / pointsPerItem)));
}

export function getGroupSpent(
  tree: TalentTreeDefinition,
  state: ProgressionState,
  groupId: string,
): number {
  return tree.talents
    .filter((talent) => talent.groupId === groupId)
    .reduce((total, talent) => total + getSpent(state, talent.id), 0);
}

export function getTreeProgress(
  tree: TalentTreeDefinition,
  state: ProgressionState,
): TalentTreeProgress {
  const groupSpent: Record<string, number> = {};
  for (const group of tree.groups) groupSpent[group.id] = 0;

  let spent = 0;
  for (const talent of tree.talents) {
    const value = getSpent(state, talent.id);
    spent += value;
    if (groupSpent[talent.groupId] !== undefined) groupSpent[talent.groupId] += value;
  }

  const points = Math.max(0, Math.floor(Number(state.points) || 0));
  return { points, spent, earned: points + spent, groupSpent };
}

export function normalizeLinkedRule(
  value: unknown,
  fallback: LinkedTalentRule = "some",
): LinkedTalentRule {
  if (value === "some" || value === "all") return value;

  const numeric = Number(value);
  if (Number.isFinite(numeric) && numeric > 0) return Math.floor(numeric);

  return fallback;
}

export function resolveLinkedRule(
  tree: TalentTreeDefinition,
  talent: TalentDefinition,
): LinkedTalentRule {
  const ownRule = talent.linkedTalentRule;
  if (ownRule === "some" || ownRule === "all") return ownRule;
  if (typeof ownRule === "number" && ownRule > 0) return Math.floor(ownRule);

  return tree.linkedTalentRule === "all" ? "all" : "some";
}

export interface PrerequisiteState {
  required: TalentId[];
  unlocked: TalentId[];
  missing: TalentId[];
  rule: LinkedTalentRule;
  met: boolean;
}

export function getPrerequisiteState(
  tree: TalentTreeDefinition,
  talent: TalentDefinition,
  state: ProgressionState,
): PrerequisiteState {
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

/** Talents that directly require `talentId`. */
export function getDependentTalents(
  tree: TalentTreeDefinition,
  talentId: TalentId,
): TalentDefinition[] {
  return tree.talents.filter((talent) => (talent.requiredTalents ?? []).includes(talentId));
}

export function sharesRequiredTalent(a: TalentDefinition, b: TalentDefinition): boolean {
  const aRequired = new Set(a.requiredTalents ?? []);
  return (b.requiredTalents ?? []).some((id) => aRequired.has(id));
}

export function isLockedOut(
  tree: TalentTreeDefinition,
  talent: TalentDefinition,
  state: ProgressionState,
): boolean {
  const lockout = talent.lockoutTalents ?? [];
  if (lockout.length === 0) return false;

  const byId = new Map(tree.talents.map((candidate) => [candidate.id, candidate]));
  return lockout.some((id) => {
    const candidate = byId.get(id);
    return candidate ? isTalentUnlockedInState(candidate, state) : false;
  });
}

export function isMutuallyExcluded(
  tree: TalentTreeDefinition,
  talent: TalentDefinition,
  state: ProgressionState,
): boolean {
  const limit = Math.max(0, Math.floor(Number(talent.mutualExclusion) || 0));
  if (limit <= 0) return false;
  if ((talent.requiredTalents ?? []).length === 0) return false;

  const unlockedRivals = tree.talents.filter(
    (candidate) =>
      candidate.id !== talent.id &&
      sharesRequiredTalent(talent, candidate) &&
      isTalentUnlockedInState(candidate, state),
  ).length;

  return unlockedRivals >= limit;
}

export function requirementLabel(requirement: TalentRequirement): string {
  return requirement.label || requirement.attribute || "Requirement";
}
