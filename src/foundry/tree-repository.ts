import { MODULE_ID } from "../constants";
import { normalizeRequirement } from "../core/requirements";
import { normalizeLinkedRule } from "../core/rules";
import {
  DEFAULT_GROUP_DATA,
  DEFAULT_TALENT_DATA,
  createTalent,
} from "../core/defaults";
import type {
  GroupDraft,
  MultipleItemsRule,
  TalentDefinition,
  TalentDraft,
  TalentGroup,
  TalentTreeDefinition,
} from "../core/types";
import {
  asBoolean,
  asNumber,
  asOptionalString,
  asString,
  asStringArray,
  collectionValues,
  documentImage,
  findPage,
  getFlagObject,
  localize,
  pageDescription,
  randomId,
} from "./utils";

const TREE_DEFAULT_FLAGS = {
  isTalentTree: true,
  description: "",
  linkedTalentRule: "some" as const,
  multipleItemsRule: "all" as MultipleItemsRule,
  style: "square" as const,
  independentPoints: false,
  showPointsInGroup: false,
  pointsImage: "",
};

function normalizeGroup(raw: Record<string, unknown>, index: number): TalentGroup {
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
    minCols: Math.max(1, asNumber(raw.minCols, DEFAULT_GROUP_DATA.minCols)),
  };
}

function pageToTalent(page: any): TalentDefinition | null {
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
    requirements: Array.isArray(flags.requirements)
      ? flags.requirements
          .map((requirement) => normalizeRequirement(requirement))
          .filter((requirement): requirement is NonNullable<typeof requirement> => Boolean(requirement))
      : [],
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
    sound: asOptionalString(flags.sound),
  };
}

function normalizeStyle(value: unknown): TalentDefinition["style"] {
  return value === "square" || value === "circle" ? value : "default";
}

export function readTalentTree(journal: any): TalentTreeDefinition {
  const flags = getFlagObject(journal);
  const groups = Array.isArray(flags.groups)
    ? flags.groups.map((group, index) =>
        normalizeGroup((group ?? {}) as Record<string, unknown>, index),
      )
    : [];

  const talents = collectionValues(journal?.pages)
    .map((page) => pageToTalent(page))
    .filter((talent): talent is TalentDefinition => Boolean(talent));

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
    pointsImage: asOptionalString(flags.pointsImage),
  };
}

export function isTalentTree(journal: any): boolean {
  return asBoolean(getFlagObject(journal).isTalentTree, false);
}

export function listTalentTrees(permittedOnly = true): any[] {
  return collectionValues(game.journal)
    .filter((journal) => isTalentTree(journal))
    .filter((journal) => {
      if (!permittedOnly) return true;
      const level = CONST.DOCUMENT_OWNERSHIP_LEVELS?.OBSERVER ?? 2;
      return typeof journal.testUserPermission === "function"
        ? journal.testUserPermission(game.user, level)
        : true;
    })
    .sort((a, b) => (a.sort ?? 0) - (b.sort ?? 0) || asString(a.name).localeCompare(asString(b.name)));
}

export async function getTalentTreeDocument(uuid: string): Promise<any | undefined> {
  const document = await fromUuid(uuid);
  return document && isTalentTree(document) ? document : undefined;
}

function serializeTalent(draft: TalentDraft): Record<string, unknown> {
  return {
    groupId: draft.groupId,
    row: Math.max(0, Math.floor(asNumber(draft.row, 0))),
    col: Math.max(0, Math.floor(asNumber(draft.col, 0))),
    maxPoints: Math.max(1, Math.floor(asNumber(draft.maxPoints, 1))),
    allowIncompleteProgression: Math.max(0, Math.floor(asNumber(draft.allowIncompleteProgression, 0))),
    minimumPointsInGroup: Math.max(0, Math.floor(asNumber(draft.minimumPointsInGroup, 0))),
    requirements: draft.requirements ?? [],
    requiredTalents: asStringArray(draft.requiredTalents),
    linkedTalentRule:
      draft.linkedTalentRule === "some" || draft.linkedTalentRule === "all"
        ? draft.linkedTalentRule
        : Math.max(0, Math.floor(asNumber(draft.linkedTalentRule, 0))),
    lockoutTalents: asStringArray(draft.lockoutTalents),
    mutualExclusion: Math.max(0, Math.floor(asNumber(draft.mutualExclusion, 0))),
    conditionScript: asString(draft.conditionScript),
    onUnlockScript: asString(draft.onUnlockScript),
    itemUuids: asStringArray(draft.itemUuids),
    color: asString(draft.color),
    style: draft.style ?? "default",
    sound: asString(draft.sound),
  };
}

function draftFromDefinition(talent: TalentDefinition): TalentDraft {
  const { id: _id, ...draft } = talent;
  return draft;
}

/**
 * Foundry adapter around a JournalEntry used as a talent tree.
 *
 * The repository is intentionally the only place that knows how talent data is
 * persisted. Apps and the core engine stay independent from document flags.
 */
export class JournalTalentTreeRepository {
  readonly document: any;
  private definitionCache: TalentTreeDefinition;

  constructor(document: any) {
    this.document = document;
    this.definitionCache = readTalentTree(document);
  }

  static async create(name: string, description = ""): Promise<JournalTalentTreeRepository> {
    const journal = await JournalEntry.implementation.create({
      name: name.trim() || localize("talent-points.talent-manager.default-tree-name"),
      flags: {
        [MODULE_ID]: {
          ...TREE_DEFAULT_FLAGS,
          description,
        },
      },
    });

    return new JournalTalentTreeRepository(journal);
  }

  refresh(): TalentTreeDefinition {
    this.definitionCache = readTalentTree(this.document);
    return this.definitionCache;
  }

  get definition(): TalentTreeDefinition {
    return this.definitionCache;
  }

  get groups(): TalentGroup[] {
    return this.definitionCache.groups;
  }

  get talents(): TalentDefinition[] {
    return this.definitionCache.talents;
  }

  getTalent(talentId: string): TalentDefinition | undefined {
    return this.definitionCache.talents.find((talent) => talent.id === talentId);
  }

  getGroup(groupId: string): TalentGroup | undefined {
    return this.definitionCache.groups.find((group) => group.id === groupId);
  }

  getPage(talentId: string): any | undefined {
    return findPage(this.document, talentId);
  }

  async updateSettings(
    patch: Partial<{
      name: string;
      description: string;
      linkedTalentRule: "some" | "all";
      multipleItemsRule: MultipleItemsRule;
      style: "square" | "circle";
      independentPoints: boolean;
      showPointsInGroup: boolean;
      pointsImage: string;
    }>,
  ): Promise<void> {
    const update: Record<string, unknown> = {};
    if (patch.name !== undefined) update.name = patch.name;

    const current = getFlagObject(this.document);
    const flags = {
      ...TREE_DEFAULT_FLAGS,
      ...current,
      ...("description" in patch ? { description: patch.description ?? "" } : {}),
      ...("linkedTalentRule" in patch ? { linkedTalentRule: patch.linkedTalentRule } : {}),
      ...("multipleItemsRule" in patch ? { multipleItemsRule: patch.multipleItemsRule } : {}),
      ...("style" in patch ? { style: patch.style } : {}),
      ...("independentPoints" in patch ? { independentPoints: Boolean(patch.independentPoints) } : {}),
      ...("showPointsInGroup" in patch ? { showPointsInGroup: Boolean(patch.showPointsInGroup) } : {}),
      ...("pointsImage" in patch ? { pointsImage: patch.pointsImage ?? "" } : {}),
    };

    update.flags = { [MODULE_ID]: flags };
    await this.document.update(update);
    this.refresh();
  }

  async addGroup(draft: Partial<GroupDraft> = {}): Promise<TalentGroup> {
    const group: TalentGroup = {
      ...DEFAULT_GROUP_DATA,
      ...draft,
      id: randomId(),
      minRows: Math.max(1, asNumber(draft.minRows, DEFAULT_GROUP_DATA.minRows)),
      minCols: Math.max(1, asNumber(draft.minCols, DEFAULT_GROUP_DATA.minCols)),
    };

    await this.document.setFlag(MODULE_ID, "groups", [...this.groups, group]);
    this.refresh();
    return group;
  }

  async updateGroup(groupId: string, draft: Partial<GroupDraft>): Promise<void> {
    const groups = this.groups.map((group) =>
      group.id === groupId
        ? {
            ...group,
            ...draft,
            id: group.id,
            minRows: Math.max(1, asNumber(draft.minRows ?? group.minRows, group.minRows)),
            minCols: Math.max(1, asNumber(draft.minCols ?? group.minCols, group.minCols)),
          }
        : group,
    );

    await this.document.setFlag(MODULE_ID, "groups", groups);
    this.refresh();
  }

  async removeGroup(groupId: string, deleteTalents = true): Promise<void> {
    const talents = this.talents.filter((talent) => talent.groupId === groupId);
    if (deleteTalents && talents.length > 0) {
      await this.deleteTalents(talents.map((talent) => talent.id));
    }

    const groups = this.groups.filter((group) => group.id !== groupId);
    await this.document.setFlag(MODULE_ID, "groups", groups);
    this.refresh();
  }

  async moveGroup(groupId: string, direction: -1 | 1): Promise<void> {
    const groups = [...this.groups];
    const index = groups.findIndex((group) => group.id === groupId);
    if (index < 0) return;

    const [group] = groups.splice(index, 1);
    if (!group) return;
    const next = Math.min(groups.length, Math.max(0, index + direction));
    groups.splice(next, 0, group);

    await this.document.setFlag(MODULE_ID, "groups", groups);
    this.refresh();
  }

  async createTalent(params: {
    groupId: string;
    row: number;
    col: number;
    draft?: Partial<TalentDraft>;
  }): Promise<string> {
    const draft = createTalent({
      ...DEFAULT_TALENT_DATA,
      ...params.draft,
      name: params.draft?.name ?? localize("talent-points.talent-tree-editor.new-talent-name"),
      groupId: params.groupId,
      row: params.row,
      col: params.col,
    });

    const [page] = await this.document.createEmbeddedDocuments("JournalEntryPage", [
      {
        name: draft.name,
        src: draft.image || "icons/svg/aura.svg",
        text: { content: draft.description ?? "" },
        flags: {
          [MODULE_ID]: serializeTalent(draft),
        },
      },
    ]);

    this.refresh();
    return asString(page?.uuid);
  }

  async saveTalent(talentId: string, draft: TalentDraft): Promise<void> {
    const page = this.getPage(talentId);
    if (!page) throw new Error(`Talent page not found: ${talentId}`);

    const normalized = createTalent({
      ...draft,
      name: draft.name,
      groupId: draft.groupId,
      row: draft.row,
      col: draft.col,
    });

    await page.update({
      name: normalized.name,
      src: normalized.image || "icons/svg/aura.svg",
      text: { content: normalized.description ?? "" },
      flags: {
        [MODULE_ID]: serializeTalent(normalized),
      },
    });

    this.refresh();
  }

  async deleteTalent(talentId: string): Promise<void> {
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

  async deleteTalents(talentIds: string[]): Promise<void> {
    for (const id of talentIds) await this.deleteTalent(id);
  }

  async moveTalent(
    talentId: string,
    position: { groupId: string; row: number; col: number },
  ): Promise<void> {
    const page = this.getPage(talentId);
    if (!page) return;

    // Merge with the current page flags instead of replacing the whole scope,
    // otherwise moving a talent would erase its rules, items and scripts.
    const current = getFlagObject(page);
    await page.update({
      flags: {
        [MODULE_ID]: {
          ...current,
          groupId: position.groupId,
          row: Math.max(0, Math.floor(asNumber(position.row, 0))),
          col: Math.max(0, Math.floor(asNumber(position.col, 0))),
        },
      },
    });
    this.refresh();
  }

  async toggleLink(sourceTalentId: string, targetTalentId: string): Promise<void> {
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

  async createTalentFromItem(
    item: any,
    position: { groupId: string; row: number; col: number },
    draft: Partial<TalentDraft> = {},
  ): Promise<string> {
    return this.createTalent({
      ...position,
      draft: {
        ...draft,
        name: asString(item?.name, localize("talent-points.talent-tree-editor.new-talent-name")),
        image: documentImage(item, "icons/svg/item-bag.svg"),
        description: asString(item?.system?.description?.value ?? ""),
        itemUuids: [asString(item?.uuid)],
      },
    });
  }

  talentDraft(talent: TalentDefinition): TalentDraft {
    return draftFromDefinition(talent);
  }
}
