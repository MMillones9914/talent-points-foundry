/**
 * Core domain types.
 *
 * This file deliberately has no Foundry VTT imports. The entire core can be
 * unit-tested or reused outside Foundry by passing plain objects to it.
 */

export type TalentTreeId = string;
export type TalentId = string;
export type GroupId = string;

export type ComparisonOperator =
  | "equals"
  | "not-equals"
  | "greater-than"
  | "less-than"
  | "greater-or-equals"
  | "less-or-equals";

export type LinkedTalentRule = "some" | "all" | number;

export type TalentStyle = "default" | "square" | "circle";

export type MultipleItemsRule = "all" | "one";

export interface TalentRequirement {
  label: string;
  attribute?: string;
  operator: ComparisonOperator;
  value: string | number | boolean;
}

export interface TalentGroup {
  id: GroupId;
  name: string;
  color: string;
  image?: string;
  blurBackground?: boolean;
  sound?: string;
  minRows: number;
  minCols: number;
}

export interface TalentDefinition {
  id: TalentId;
  name: string;
  groupId: GroupId;
  row: number;
  col: number;
  description?: string;
  image?: string;
  /** Total number of points needed to fully unlock the talent. */
  maxPoints: number;
  /** When greater than zero, the talent counts as unlocked at this point value. */
  allowIncompleteProgression?: number;
  /** Minimum points spent in the group before this talent becomes available. */
  minimumPointsInGroup?: number;
  requirements?: TalentRequirement[];
  /** Talents that must be unlocked first. */
  requiredTalents?: TalentId[];
  /** Overrides the tree rule. Use "some", "all" or a number. */
  linkedTalentRule?: LinkedTalentRule;
  /** If any of these talents is unlocked this talent is blocked. */
  lockoutTalents?: TalentId[];
  /** Maximum number of rivals sharing a requirement that may be unlocked. */
  mutualExclusion?: number;
  conditionScript?: string;
  onUnlockScript?: string;
  /** Items granted while the talent is unlocked. */
  itemUuids?: string[];
  color?: string;
  style?: TalentStyle;
  sound?: string;
}

export interface TalentTreeDefinition {
  id: TalentTreeId;
  name: string;
  description?: string;
  groups: TalentGroup[];
  talents: TalentDefinition[];
  linkedTalentRule?: "some" | "all";
  multipleItemsRule?: MultipleItemsRule;
  style?: "square" | "circle";
  independentPoints?: boolean;
  showPointsInGroup?: boolean;
  pointsImage?: string;
}

export interface ProgressionState {
  /** Unspent points. */
  points: number;
  /** Points spent per talent id. */
  talents: Record<TalentId, number>;
}

export interface TalentTreeProgress {
  points: number;
  spent: number;
  earned: number;
  groupSpent: Record<GroupId, number>;
}

export interface RequirementResult {
  requirement: TalentRequirement;
  met: boolean;
  actual: unknown;
}

export type AllocationReason =
  | "not-allowed"
  | "unknown-talent"
  | "no-points"
  | "max-points"
  | "requirements"
  | "minimum-group-points"
  | "condition"
  | "locked-out"
  | "missing-required-talents"
  | "mutual-exclusion"
  | "nothing-to-refund"
  | "dependency-locked";

export interface AllocationResult {
  allowed: boolean;
  reasons: AllocationReason[];
  requirementResults: RequirementResult[];
  unlocked: boolean;
  spent: number;
  maxPoints: number;
}

export interface AllocationOutcome extends AllocationResult {
  state: ProgressionState;
  previousSpent: number;
  spent: number;
  becameUnlocked: boolean;
  becameLocked: boolean;
}

export interface TalentStateView {
  talent: TalentDefinition;
  spent: number;
  maxPoints: number;
  unlocked: boolean;
  available: boolean;
  excluded: boolean;
  tier: number | null;
  allocation: AllocationResult;
  refund: AllocationResult;
}

export interface GridCell {
  row: number;
  col: number;
  talent?: TalentDefinition;
}

export interface GridLayout {
  rows: number;
  cols: number;
  gridTemplate: string;
  cells: GridCell[];
}

export interface GroupLayout extends TalentGroup {
  rows: number;
  cols: number;
  gridTemplate: string;
  cells: GridCell[];
}

export interface TalentEdge {
  from: TalentId;
  to: TalentId;
}

/** A talent without its document id, used when creating or editing. */
export type TalentDraft = Omit<TalentDefinition, "id">;

/** A group without its id, used when creating or editing. */
export type GroupDraft = Omit<TalentGroup, "id">;

export interface AttributeResolver {
  (actor: unknown, path: string): unknown;
}

export interface ConditionRunner {
  (talent: TalentDefinition, engine: unknown): boolean | Promise<boolean>;
}

export interface ScriptErrorHandler {
  (error: unknown, script: string, context: Record<string, unknown>): void;
}
