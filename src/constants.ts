/**
 * Talent Points
 * Shared constants that are safe to import from any layer.
 */

export const MODULE_ID = "talent-points";
export const FLAG_SCOPE = MODULE_ID;

export const TEMPLATE_ROOT = `modules/${MODULE_ID}/templates`;

export const APP_IDS = {
  actor: "talent-points-app",
  editor: "talent-tree-editor",
  manager: "talent-manager",
  form: "talent-points-form-dialog",
} as const;

export const DEFAULT_NODE_SIZE = "3.25rem";
export const TALENT_LINE_WIDTH = 4;
