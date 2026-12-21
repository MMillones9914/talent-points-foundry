import { MODULE_ID } from "../constants";
import { getSelectedTalentTree } from "./actor-store";
import { TalentPointsApp } from "./apps/talent-points-app";
import { TalentTreeEditor } from "./apps/talent-tree-editor";
import { getSetting } from "../settings";
import { isTalentTree, listTalentTrees } from "./tree-repository";
import { localize, notify } from "./utils";

function openActorTree(actor: any): void {
  const trees = listTalentTrees();
  const selected = getSelectedTalentTree(actor);
  const tree = trees.find((candidate) => candidate.uuid === selected) ?? trees[0];

  if (!tree) {
    notify("warn", localize("talent-points.talent-points-app.no-trees"));
    return;
  }

  new TalentPointsApp(actor).render(true);
}

function openJournalEditor(journal: any): void {
  if (!journal?.getFlag?.(MODULE_ID, "isTalentTree")) return;
  new TalentTreeEditor(journal).render(true);
}

function shouldShowActorButton(document: any): boolean {
  if (!document) return false;
  if (!document.hasPlayerOwner && getSetting("playerOwnedOnly")) return false;
  return Boolean(document.isOwner);
}

export function registerHeaderButtons(): void {
  Hooks.on("getHeaderControlsJournalSheetV2", (app: any, buttons: any[]) => {
    const journal = app.document;
    if (!journal?.isOwner || !isTalentTree(journal)) return;

    buttons.push({
      label: `${MODULE_ID}.header-button.label`,
      class: "talent-points-header-button",
      icon: "fas fa-code-branch",
      onClick: () => openJournalEditor(journal),
    });
  });

  Hooks.on("getJournalSheetHeaderButtons", (app: any, buttons: any[]) => {
    const journal = app.object;
    if (!journal?.isOwner || !isTalentTree(journal)) return;

    buttons.push({
      label: `${MODULE_ID}.header-button.label`,
      class: "talent-points-header-button",
      icon: "fas fa-code-branch",
      onclick: () => openJournalEditor(journal),
    });
  });

  Hooks.on("getHeaderControlsActorSheetV2", (app: any, buttons: any[]) => {
    const actor = app.document;
    if (!shouldShowActorButton(actor)) return;

    buttons.push({
      label: `${MODULE_ID}.header-button.label`,
      class: "talent-points-header-button",
      icon: "fas fa-code-branch",
      onClick: () => openActorTree(actor),
    });
  });

  Hooks.on("getActorSheetHeaderButtons", (app: any, buttons: any[]) => {
    const actor = app.object;
    if (!shouldShowActorButton(actor)) return;

    buttons.unshift({
      label: `${MODULE_ID}.header-button.label`,
      class: "talent-points-header-button",
      icon: "fas fa-code-branch",
      onclick: () => openActorTree(actor),
    });
  });
}
