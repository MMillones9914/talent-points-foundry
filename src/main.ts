import { createApi } from "./api";
import { MODULE_ID } from "./constants";
import { registerHeaderButtons } from "./foundry/header-buttons";
import { localize } from "./foundry/utils";
import { registerSettings } from "./settings";

export { MODULE_ID } from "./constants";
export * from "./core";
export { TalentPointsApp } from "./foundry/apps/talent-points-app";
export { TalentTreeEditor } from "./foundry/apps/talent-tree-editor";
export { TalentManager } from "./foundry/apps/talent-manager";
export { JournalTalentTreeRepository } from "./foundry/tree-repository";
export type { TalentPointsApi } from "./api";

Hooks.once("init", () => {
  registerSettings();
  console.info(`[${MODULE_ID}] Initialized.`);
});

Hooks.once("ready", () => {
  const api = createApi();
  const module = game.modules.get(MODULE_ID);
  if (module) {
    module.api = api;
    // Kept for compatibility with the original module naming.
    module.API = api;
  }
  // Convenient global for macros: game.talentPoints.
  game.talentPoints = api;

  registerHeaderButtons();

  Hooks.on("canvasReady", () => {
    // Reserved for future canvas integrations. The module is journal based.
  });

  console.info(`[${MODULE_ID}] Ready.`, localize("talent-points.talent-points-app.title"));
});
