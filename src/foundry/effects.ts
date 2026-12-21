import { runScript } from "../core/scripts";
import {
  getTalentTier,
  getMaxPoints,
  isTalentUnlocked,
  isTieredTalent,
} from "../core/rules";
import type { TalentDefinition, TalentTreeDefinition } from "../core/types";
import { localize, notify } from "./utils";

interface TalentChangeParams {
  actor: any;
  tree: TalentTreeDefinition;
  talent: TalentDefinition;
  spent: number;
  becameUnlocked: boolean;
  playUnlockSound?: boolean;
  engine?: unknown;
  state?: unknown;
}

interface ItemSyncResult {
  added: string[];
  removed: string[];
}

async function resolveLinkedItems(talent: TalentDefinition): Promise<any[]> {
  const items: any[] = [];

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

function getActorItemByName(actor: any, name: string): any | undefined {
  if (!name) return undefined;
  if (typeof actor.items?.getName === "function") return actor.items.getName(name);
  if (typeof actor.items?.find === "function") {
    return actor.items.find((item: any) => item.name === name);
  }
  return undefined;
}

async function syncTalentItems(params: {
  actor: any;
  talent: TalentDefinition;
  tree: TalentTreeDefinition;
  spent: number;
}): Promise<ItemSyncResult> {
  const { actor, talent, tree, spent } = params;
  const items = await resolveLinkedItems(talent);
  if (items.length === 0) return { added: [], removed: [] };

  let desired: any[] = [];

  if (isTieredTalent(talent)) {
    const tier = getTalentTier(talent, spent) ?? 0;
    if (tier > 0) {
      desired =
        tree.multipleItemsRule === "one"
          ? [items[tier - 1]].filter(Boolean)
          : items.slice(0, tier);
    }
  } else if (spent >= getMaxPoints(talent)) {
    desired = [...items];
  }

  const desiredNames = new Set(desired.map((item) => item.name));
  const linkedNames = new Set(items.map((item) => item.name));

  const toRemove = (Array.from(actor.items ?? []) as any[]).filter(
    (item) => linkedNames.has(item.name) && !desiredNames.has(item.name),
  );

  const toAdd = desired.filter((item) => !getActorItemByName(actor, item.name));

  if (toRemove.length > 0) {
    await actor.deleteEmbeddedDocuments(
      "Item",
      toRemove.map((item) => item.id),
    );
  }

  if (toAdd.length > 0) {
    await actor.createEmbeddedDocuments(
      "Item",
      toAdd.map((item) => item.toObject()),
    );
  }

  if (toRemove.length > 0) {
    notify(
      "info",
      localize("talent-points.notifications.removed-items") +
        toRemove.map((item) => item.name).join(", "),
    );
  }

  if (toAdd.length > 0) {
    notify(
      "info",
      localize("talent-points.notifications.added-items") +
        toAdd.map((item) => item.name).join(", "),
    );
  }

  return {
    added: toAdd.map((item) => item.name),
    removed: toRemove.map((item) => item.name),
  };
}

export function playTalentSound(src: string | undefined): void {
  if (!src) return;

  foundry.audio.AudioHelper.play(
    {
      src,
      volume: game.settings.get("core", "globalInterfaceVolume"),
      autoplay: true,
      loop: false,
    },
    false,
  );
}

async function runTalentChangeScript(params: TalentChangeParams): Promise<void> {
  const { actor, tree, talent, spent, engine, state } = params;
  if (!talent.onUnlockScript) return;

  const group = tree.groups.find((candidate) => candidate.id === talent.groupId);

  // `skillHelper` mirrors the object the original module exposed, so scripts
  // written for it keep working with the most common properties.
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
    },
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
    skillHelper,
  });
}

/**
 * Applies the side effects of spending or refunding a point:
 * item grants/removals, sound and the optional change script.
 */
export async function applyTalentChange(params: TalentChangeParams): Promise<void> {
  const itemResult = await syncTalentItems({
    actor: params.actor,
    talent: params.talent,
    tree: params.tree,
    spent: params.spent,
  });

  const shouldPlaySound =
    params.playUnlockSound !== false && (params.becameUnlocked || itemResult.added.length > 0);

  if (shouldPlaySound) {
    const sound = params.talent.sound || params.tree.groups.find((group) => group.id === params.talent.groupId)?.sound;
    playTalentSound(sound);
  }

  await runTalentChangeScript(params);
}

/** Used by the editor preview to show the item cost of a talent. */
export function talentPointLabel(talent: TalentDefinition): string {
  return localize("talent-points.talent-points-app.cost", {
    points: getMaxPoints(talent),
  });
}
