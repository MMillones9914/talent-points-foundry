import { MODULE_ID } from "../constants";
import type { ProgressionState, TalentTreeDefinition } from "../core/types";
import { asNumber, asString, asStringArray, getFlagObject } from "./utils";

export interface ActorTreeProgression {
  points?: number;
  talents: Record<string, number>;
}

export interface ActorProgressionData {
  selectedTalentTree?: string;
  sharedPoints: number;
  trees: Record<string, ActorTreeProgression>;
}

const FLAG_KEY = "progression";

export function readActorProgression(actor: any): ActorProgressionData {
  const raw = getFlagObject(actor)[FLAG_KEY] as Record<string, unknown> | undefined;
  const treesRaw = (raw?.trees ?? {}) as Record<string, any>;
  const trees: Record<string, ActorTreeProgression> = {};

  for (const [treeId, tree] of Object.entries(treesRaw)) {
    const talentsRaw = (tree?.talents ?? {}) as Record<string, unknown>;
    const talents: Record<string, number> = {};
    for (const [talentId, points] of Object.entries(talentsRaw)) {
      talents[talentId] = Math.max(0, Math.floor(asNumber(points, 0)));
    }

    trees[treeId] = {
      points: Math.max(0, Math.floor(asNumber(tree?.points, 0))),
      talents,
    };
  }

  return {
    selectedTalentTree: asString(raw?.selectedTalentTree) || undefined,
    sharedPoints: Math.max(0, Math.floor(asNumber(raw?.sharedPoints, 0))),
    trees,
  };
}

export async function writeActorProgression(
  actor: any,
  data: ActorProgressionData,
): Promise<void> {
  await actor.setFlag(MODULE_ID, FLAG_KEY, data);
}

export function getSelectedTalentTree(actor: any): string | undefined {
  return readActorProgression(actor).selectedTalentTree;
}

export async function setSelectedTalentTree(actor: any, treeId: string): Promise<void> {
  const data = readActorProgression(actor);
  data.selectedTalentTree = treeId;
  await writeActorProgression(actor, data);
}

export function loadProgression(actor: any, tree: TalentTreeDefinition): ProgressionState {
  const data = readActorProgression(actor);
  const treeData = data.trees[tree.id];

  return {
    points: tree.independentPoints ? treeData?.points ?? 0 : data.sharedPoints,
    talents: { ...(treeData?.talents ?? {}) },
  };
}

export async function saveProgression(
  actor: any,
  tree: TalentTreeDefinition,
  state: ProgressionState,
): Promise<void> {
  const data = readActorProgression(actor);
  const current = data.trees[tree.id] ?? { talents: {} };

  data.trees[tree.id] = {
    points: tree.independentPoints ? Math.max(0, Math.floor(state.points)) : current.points,
    talents: Object.fromEntries(
      Object.entries(state.talents)
        .map(([talentId, points]) => [talentId, Math.max(0, Math.floor(Number(points) || 0))])
        .filter(([, points]) => (points as number) > 0),
    ),
  };

  if (!tree.independentPoints) {
    data.sharedPoints = Math.max(0, Math.floor(state.points));
  }

  await writeActorProgression(actor, data);
}

export function getAvailablePoints(actor: any, tree: TalentTreeDefinition): number {
  return loadProgression(actor, tree).points;
}

export async function setAvailablePoints(
  actor: any,
  tree: TalentTreeDefinition,
  points: number,
): Promise<number> {
  const state = loadProgression(actor, tree);
  state.points = Math.max(0, Math.floor(asNumber(points, 0)));
  await saveProgression(actor, tree, state);
  return state.points;
}

export async function grantPoints(
  actor: any,
  tree: TalentTreeDefinition,
  points: number,
): Promise<number> {
  const state = loadProgression(actor, tree);
  state.points = Math.max(0, state.points + Math.floor(asNumber(points, 0)));
  await saveProgression(actor, tree, state);
  return state.points;
}

export function getSpentTalentIds(actor: any, tree: TalentTreeDefinition): string[] {
  const state = loadProgression(actor, tree);
  return asStringArray(Object.keys(state.talents));
}
