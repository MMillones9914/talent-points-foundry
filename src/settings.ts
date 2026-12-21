import { MODULE_ID } from "./constants";
import { TalentManager } from "./foundry/apps/talent-manager";

export interface TalentPointsSettings {
  playerOwnedOnly: boolean;
  playersCantEditPoints: boolean;
  playersCantRemovePoints: boolean;
}

const DEFAULTS: TalentPointsSettings = {
  playerOwnedOnly: false,
  playersCantEditPoints: false,
  playersCantRemovePoints: false,
};

export function registerSettings(): void {
  game.settings.register(MODULE_ID, "playerOwnedOnly", {
    name: `${MODULE_ID}.settings.playerOwnedOnly.name`,
    hint: `${MODULE_ID}.settings.playerOwnedOnly.hint`,
    scope: "world",
    config: true,
    default: DEFAULTS.playerOwnedOnly,
    type: Boolean,
  });

  game.settings.register(MODULE_ID, "playersCantEditPoints", {
    name: `${MODULE_ID}.settings.playersCantEditPoints.name`,
    hint: `${MODULE_ID}.settings.playersCantEditPoints.hint`,
    scope: "world",
    config: true,
    default: DEFAULTS.playersCantEditPoints,
    type: Boolean,
  });

  game.settings.register(MODULE_ID, "playersCantRemovePoints", {
    name: `${MODULE_ID}.settings.playersCantRemovePoints.name`,
    hint: `${MODULE_ID}.settings.playersCantRemovePoints.hint`,
    scope: "world",
    config: true,
    default: DEFAULTS.playersCantRemovePoints,
    type: Boolean,
  });

  game.settings.registerMenu(MODULE_ID, "talent-manager-menu", {
    name: `${MODULE_ID}.settings.manager.name`,
    label: `${MODULE_ID}.settings.manager.label`,
    hint: `${MODULE_ID}.settings.manager.hint`,
    icon: "fas fa-code-branch",
    type: TalentManager,
    restricted: true,
  });
}

export function getSetting<K extends keyof TalentPointsSettings>(key: K): boolean {
  return Boolean(game.settings.get(MODULE_ID, key));
}
