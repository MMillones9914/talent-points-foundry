import {
  defaultAttributeResolver,
  checkRequirements,
} from "./requirements";
import {
  getDependentTalents,
  getGroupSpent,
  getMaxPoints,
  getPrerequisiteState,
  getSpent,
  getTalentTier,
  getTreeProgress,
  isLockedOut,
  isMutuallyExcluded,
  isTalentUnlocked,
} from "./rules";
import { runConditionScript } from "./scripts";
import type {
  AllocationOutcome,
  AllocationReason,
  AllocationResult,
  AttributeResolver,
  ConditionRunner,
  ProgressionState,
  ScriptErrorHandler,
  TalentDefinition,
  TalentId,
  TalentStateView,
  TalentTreeDefinition,
  TalentTreeProgress,
} from "./types";

export interface TalentEngineOptions {
  tree: TalentTreeDefinition;
  state: ProgressionState;
  actor?: unknown;
  resolveAttribute?: AttributeResolver;
  runCondition?: ConditionRunner;
  onScriptError?: ScriptErrorHandler;
  /** Optional policy gates, useful for player permissions. */
  policy?: {
    canAllocate?: boolean;
    canRefund?: boolean;
  };
}

function cloneState(state: ProgressionState): ProgressionState {
  return {
    points: Math.max(0, Math.floor(Number(state.points) || 0)),
    talents: { ...state.talents },
  };
}

function emptyCheck(talent: TalentDefinition, spent: number): AllocationResult {
  return {
    allowed: false,
    reasons: [],
    requirementResults: [],
    unlocked: false,
    spent,
    maxPoints: getMaxPoints(talent),
  };
}

/**
 * Stateful rules engine for one talent tree and one actor progression.
 *
 * The engine owns a mutable copy of the progression. Call `engine.state` after
 * an operation and persist it with your storage adapter.
 */
export class TalentEngine {
  readonly tree: TalentTreeDefinition;
  readonly state: ProgressionState;

  private readonly actor?: unknown;
  private readonly resolveAttribute: AttributeResolver;
  private readonly runCondition?: ConditionRunner;
  private readonly onScriptError?: ScriptErrorHandler;
  private readonly policy: NonNullable<TalentEngineOptions["policy"]>;
  private readonly talentById: Map<TalentId, TalentDefinition>;
  private readonly conditionCache = new Map<TalentId, boolean>();
  private prepared = false;

  constructor(options: TalentEngineOptions) {
    this.tree = options.tree;
    this.state = cloneState(options.state);
    this.actor = options.actor;
    this.resolveAttribute = options.resolveAttribute ?? defaultAttributeResolver;
    this.runCondition = options.runCondition;
    this.onScriptError = options.onScriptError;
    this.policy = options.policy ?? {};
    this.talentById = new Map(options.tree.talents.map((talent) => [talent.id, talent]));
  }

  getTalent(talentId: TalentId): TalentDefinition {
    const talent = this.talentById.get(talentId);
    if (!talent) throw new Error(`Unknown talent: ${talentId}`);
    return talent;
  }

  getTalentOrUndefined(talentId: TalentId): TalentDefinition | undefined {
    return this.talentById.get(talentId);
  }

  getSpent(talentId: TalentId): number {
    return getSpent(this.state, talentId);
  }

  isUnlocked(talentId: TalentId): boolean {
    const talent = this.talentById.get(talentId);
    return talent ? isTalentUnlocked(talent, getSpent(this.state, talentId)) : false;
  }

  getTier(talentId: TalentId): number | null {
    const talent = this.talentById.get(talentId);
    return talent ? getTalentTier(talent, getSpent(this.state, talentId)) : null;
  }

  getProgress(): TalentTreeProgress {
    return getTreeProgress(this.tree, this.state);
  }

  getPointsInGroup(groupId: string): number {
    return getGroupSpent(this.tree, this.state, groupId);
  }

  /** Pre-evaluates condition scripts so the UI can render synchronously. */
  async prepare(): Promise<void> {
    for (const talent of this.tree.talents) {
      this.conditionCache.set(talent.id, await this.evaluateCondition(talent));
    }
    this.prepared = true;
  }

  isExcluded(talentId: TalentId): boolean {
    const talent = this.talentById.get(talentId);
    if (!talent) return false;
    return isLockedOut(this.tree, talent, this.state) || isMutuallyExcluded(this.tree, talent, this.state);
  }

  async canAllocate(talentId: TalentId): Promise<AllocationResult> {
    const talent = this.talentById.get(talentId);
    if (!talent) return { ...emptyCheck({} as TalentDefinition, 0), reasons: ["unknown-talent"] };

    const spent = getSpent(this.state, talentId);
    const maxPoints = getMaxPoints(talent);
    const reasons: AllocationReason[] = [];

    if (this.policy.canAllocate === false) reasons.push("not-allowed");
    if (this.state.points <= 0) reasons.push("no-points");
    if (spent >= maxPoints) reasons.push("max-points");

    const requirementResults = checkRequirements(
      talent.requirements,
      this.actor,
      this.resolveAttribute,
    );
    if (requirementResults.some((result) => !result.met)) reasons.push("requirements");

    const minimum = Math.max(0, Math.floor(Number(talent.minimumPointsInGroup) || 0));
    if (minimum > 0 && this.getPointsInGroup(talent.groupId) < minimum) {
      reasons.push("minimum-group-points");
    }

    if (!(await this.conditionFor(talent))) reasons.push("condition");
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
      maxPoints,
    };
  }

  canRefund(talentId: TalentId): AllocationResult {
    const talent = this.talentById.get(talentId);
    if (!talent) return { ...emptyCheck({} as TalentDefinition, 0), reasons: ["unknown-talent"] };

    const spent = getSpent(this.state, talentId);
    const maxPoints = getMaxPoints(talent);
    const reasons: AllocationReason[] = [];

    if (this.policy.canRefund === false) reasons.push("not-allowed");
    if (spent <= 0) reasons.push("nothing-to-refund");

    const newPoints = Math.max(0, spent - 1);
    const willRemainUnlocked = isTalentUnlocked(talent, newPoints);

    if (spent > 0 && !willRemainUnlocked) {
      const unlockedDependents = getDependentTalents(this.tree, talentId).filter(
        (dependent) => isTalentUnlocked(dependent, getSpent(this.state, dependent.id)),
      );
      if (unlockedDependents.length > 0) reasons.push("dependency-locked");
    }

    return {
      allowed: reasons.length === 0,
      reasons: [...new Set(reasons)],
      requirementResults: [],
      unlocked: isTalentUnlocked(talent, spent),
      spent,
      maxPoints,
    };
  }

  async status(talentId: TalentId): Promise<TalentStateView> {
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
      refund: this.canRefund(talentId),
    };
  }

  async statuses(): Promise<Record<TalentId, TalentStateView>> {
    const entries = await Promise.all(
      this.tree.talents.map(async (talent) => [talent.id, await this.status(talent.id)] as const),
    );
    return Object.fromEntries(entries);
  }

  async tryAllocate(talentId: TalentId): Promise<AllocationOutcome> {
    const check = await this.canAllocate(talentId);
    const previousSpent = getSpent(this.state, talentId);

    if (!check.allowed) {
      return {
        ...check,
        state: this.state,
        previousSpent,
        spent: previousSpent,
        becameUnlocked: false,
        becameLocked: false,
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
      becameLocked: wasUnlocked && !unlocked,
    };
  }

  tryRefund(talentId: TalentId): AllocationOutcome {
    const check = this.canRefund(talentId);
    const previousSpent = getSpent(this.state, talentId);

    if (!check.allowed) {
      return {
        ...check,
        state: this.state,
        previousSpent,
        spent: previousSpent,
        becameUnlocked: false,
        becameLocked: false,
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
      becameLocked: wasUnlocked && !unlocked,
    };
  }

  private async conditionFor(talent: TalentDefinition): Promise<boolean> {
    if (!talent.conditionScript) return true;

    const cached = this.conditionCache.get(talent.id);
    if (this.prepared && cached !== undefined) return cached;

    const result = await this.evaluateCondition(talent);
    this.conditionCache.set(talent.id, result);
    return result;
  }

  private async evaluateCondition(talent: TalentDefinition): Promise<boolean> {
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
        engine: this,
      },
      { onError: this.onScriptError },
    );
  }
}
