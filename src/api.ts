import { MODULE_ID } from "./constants";
import type { ProgressionState, TalentTreeDefinition } from "./core/types";
import { getTreeProgress } from "./core/rules";
import { TalentEngine } from "./core/engine";
import {
  grantPoints as grantActorPoints,
  loadProgression,
  saveProgression,
  setAvailablePoints,
} from "./foundry/actor-store";
import {
  TalentPointsApp,
  openTalentPointsApp,
} from "./foundry/apps/talent-points-app";
import { TalentTreeEditor } from "./foundry/apps/talent-tree-editor";
import { TalentManager } from "./foundry/apps/talent-manager";
import {
  JournalTalentTreeRepository,
  getTalentTreeDocument,
  listTalentTrees,
  readTalentTree,
} from "./foundry/tree-repository";
import { localize } from "./foundry/utils";

export interface TalentPointsApi {
  grantPoints(actor: any, points: number, treeUuid?: string): Promise<number>;
  getPoints(actor: any, treeUuid?: string): Promise<number>;
  setPoints(actor: any, points: number, treeUuid?: string): Promise<number>;
  getProgress(actor: any, treeUuid?: string): Promise<ReturnType<typeof getTreeProgress>>;
  getState(actor: any, treeUuid?: string): Promise<ProgressionState>;
  /**
   * Sets the invested points for one talent and adjusts unspent points.
   * This is a raw GM/automation helper: it does not evaluate unlock rules.
   */
  setTalentPoints(actor: any, talentId: string, points: number, treeUuid?: string): Promise<number>;
  listTrees(): TalentTreeDefinition[];
  createTree(name: string, description?: string): Promise<JournalTalentTreeRepository>;
  open(actor: any): TalentPointsApp;
  /** Domain engine, so macros can inspect or simulate rules without saving. */
  TalentEngine: typeof TalentEngine;
  /** Compatibility helpers mirroring the original Skill Tree API. */
  grantSkillPoints(actor: any, points: number, options?: { skillTree?: any }): Promise<number>;
  getSkillTreePoints(actor: any, treeUuid?: string): Promise<Record<string, number>>;
  apps: {
    TalentPointsApp: typeof TalentPointsApp;
    TalentTreeEditor: typeof TalentTreeEditor;
    TalentManager: typeof TalentManager;
    SkillTreeActor: typeof TalentPointsApp;
    SkillTreeApplication: typeof TalentTreeEditor;
    SkillTreeManager: typeof TalentManager;
  };
}

async function resolveActor(actor: any): Promise<any> {
  if (!actor) throw new Error("[talent-points] An actor is required.");
  if (typeof actor === "string") {
    const document = await fromUuid(actor);
    if (!document) throw new Error(`[talent-points] Actor not found: ${actor}`);
    return document;
  }
  if (actor.actor) return actor.actor;
  return actor;
}

async function resolveTree(actor: any, treeUuid?: string): Promise<TalentTreeDefinition> {
  if (treeUuid) {
    const document = await getTalentTreeDocument(treeUuid);
    if (document) return readTalentTree(document);
  }

  const selected = actor?.getFlag?.(MODULE_ID, "progression")?.selectedTalentTree;
  const trees = listTalentTrees();
  const journal = trees.find((candidate) => candidate.uuid === selected) ?? trees[0];
  if (!journal) {
    throw new Error(localize("talent-points.talent-points-app.no-trees"));
  }

  return readTalentTree(journal);
}

export function createApi(): TalentPointsApi {
  return {
    async grantPoints(actor, points, treeUuid) {
      const document = await resolveActor(actor);
      const tree = await resolveTree(document, treeUuid);
      return grantActorPoints(document, tree, points);
    },

    async getPoints(actor, treeUuid) {
      const document = await resolveActor(actor);
      const tree = await resolveTree(document, treeUuid);
      return loadProgression(document, tree).points;
    },

    async setPoints(actor, points, treeUuid) {
      const document = await resolveActor(actor);
      const tree = await resolveTree(document, treeUuid);
      return setAvailablePoints(document, tree, points);
    },

    async getProgress(actor, treeUuid) {
      const document = await resolveActor(actor);
      const tree = await resolveTree(document, treeUuid);
      return getTreeProgress(tree, loadProgression(document, tree));
    },

    async getState(actor, treeUuid) {
      const document = await resolveActor(actor);
      const tree = await resolveTree(document, treeUuid);
      return loadProgression(document, tree);
    },

    async setTalentPoints(actor, talentId, points, treeUuid) {
      const document = await resolveActor(actor);
      const tree = await resolveTree(document, treeUuid);
      const state = loadProgression(document, tree);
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

      await saveProgression(document, tree, state);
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
      const document = await resolveActor(actor);
      const tree = await resolveTree(document, options.skillTree?.uuid);
      return grantActorPoints(document, tree, points);
    },

    async getSkillTreePoints(actor, treeUuid) {
      const document = await resolveActor(actor);
      const tree = await resolveTree(document, treeUuid);
      const progress = getTreeProgress(tree, loadProgression(document, tree));
      return { ...progress.groupSpent, total: progress.earned };
    },

    apps: {
      TalentPointsApp,
      TalentTreeEditor,
      TalentManager,
      SkillTreeActor: TalentPointsApp,
      SkillTreeApplication: TalentTreeEditor,
      SkillTreeManager: TalentManager,
    },
  };
}

/** Convenience helper for macros that directly mutate a state. */
export async function saveState(
  actor: any,
  tree: TalentTreeDefinition,
  state: ProgressionState,
): Promise<void> {
  await saveProgression(actor, tree, state);
}
