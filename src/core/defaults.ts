import type {
  GroupDraft,
  TalentDraft,
  TalentGroup,
  TalentTreeDefinition,
} from "./types";

export const DEFAULT_GROUP_DATA: GroupDraft = {
  name: "New Group",
  color: "#ffffff",
  image: "",
  blurBackground: false,
  sound: "",
  minRows: 5,
  minCols: 3,
};

export const DEFAULT_TALENT_DATA: Omit<TalentDraft, "name" | "groupId" | "row" | "col"> = {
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
};

export function createGroup(draft: Partial<TalentGroup> = {}): TalentGroup {
  return {
    ...DEFAULT_GROUP_DATA,
    ...draft,
    id: draft.id ?? "",
    minRows: Math.max(1, Number(draft.minRows ?? DEFAULT_GROUP_DATA.minRows)),
    minCols: Math.max(1, Number(draft.minCols ?? DEFAULT_GROUP_DATA.minCols)),
  };
}

export function createTalent(draft: Partial<TalentDraft> & Pick<TalentDraft, "name" | "groupId" | "row" | "col">): TalentDraft {
  return {
    ...DEFAULT_TALENT_DATA,
    ...draft,
    maxPoints: Math.max(1, Number(draft.maxPoints ?? 1)),
    allowIncompleteProgression: Math.max(0, Number(draft.allowIncompleteProgression ?? 0)),
    minimumPointsInGroup: Math.max(0, Number(draft.minimumPointsInGroup ?? 0)),
    mutualExclusion: Math.max(0, Number(draft.mutualExclusion ?? 0)),
    requirements: [...(draft.requirements ?? [])],
    requiredTalents: [...(draft.requiredTalents ?? [])],
    lockoutTalents: [...(draft.lockoutTalents ?? [])],
    itemUuids: [...(draft.itemUuids ?? [])],
  };
}

export function createEmptyTree(id = "", name = ""): TalentTreeDefinition {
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
    pointsImage: "",
  };
}
