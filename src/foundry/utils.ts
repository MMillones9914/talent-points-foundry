import { MODULE_ID } from "../constants";

export function getFlag<T = Record<string, unknown>>(document: any, key?: string): T | undefined {
  if (!document) return undefined;
  if (typeof document.getFlag === "function") {
    return document.getFlag(MODULE_ID, key) as T | undefined;
  }

  const flags = document.flags?.[MODULE_ID] as Record<string, unknown> | undefined;
  if (!flags) return undefined;
  return (key ? flags[key] : flags) as T | undefined;
}

export function getFlagObject(document: any): Record<string, unknown> {
  return (getFlag(document) ?? {}) as Record<string, unknown>;
}

export function asString(value: unknown, fallback = ""): string {
  if (value === null || value === undefined) return fallback;
  return String(value);
}

export function asOptionalString(value: unknown): string | undefined {
  const string = asString(value).trim();
  return string ? string : undefined;
}

export function asNumber(value: unknown, fallback = 0): number {
  const numeric = Number(value);
  return Number.isFinite(numeric) ? numeric : fallback;
}

export function asBoolean(value: unknown, fallback = false): boolean {
  if (typeof value === "boolean") return value;
  if (value === "true" || value === "1" || value === 1) return true;
  if (value === "false" || value === "0" || value === 0) return false;
  return fallback;
}

export function asStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.map((entry) => asString(entry)).filter(Boolean);
}

export function localize(key: string, data?: Record<string, unknown>): string {
  if (!game?.i18n) return key;
  if (data) return game.i18n.format(key, data);
  return game.i18n.localize(key);
}

export function randomId(length = 16): string {
  return foundry.utils.randomID(length);
}

export function notify(level: "info" | "warn" | "error", message: string): void {
  ui?.notifications?.[level]?.(message);
}

export async function confirmDialog(title: string, content: string): Promise<boolean> {
  return foundry.applications.api.DialogV2.confirm({
    window: { title },
    content,
  });
}

export async function enrichHtml(html: string): Promise<string> {
  if (!html) return "";
  const implementation = foundry.applications?.ux?.TextEditor?.implementation ?? TextEditor;
  if (!implementation?.enrichHTML) return html;
  return implementation.enrichHTML(html, { async: true });
}

export function documentImage(document: any, fallback = "icons/svg/aura.svg"): string {
  return asString(document?.src ?? document?.img ?? document?.thumb ?? fallback, fallback);
}

export function pageDescription(page: any): string {
  return asString(page?.text?.content ?? page?.text?.markdown ?? "");
}

export function findPage(journal: any, uuid: string): any | undefined {
  if (!journal) return undefined;
  return Array.from(journal.pages ?? []).find((page: any) => page.uuid === uuid);
}

export function findJournalByUuid(uuid: string): any | undefined {
  const direct = fromUuidSync(uuid);
  if (direct) return direct;

  return (game.journal?.contents ?? []).find((journal: any) => journal.uuid === uuid);
}

export function isTalentTreeDocument(document: any): boolean {
  return asBoolean(getFlag(document, "isTalentTree"), false);
}

export function collectionValues<T = any>(collection: any): T[] {
  if (!collection) return [];
  if (Array.isArray(collection)) return [...collection] as T[];
  if (Array.isArray(collection.contents)) return [...collection.contents] as T[];
  if (typeof collection.values === "function") return Array.from(collection.values()) as T[];
  if (typeof collection[Symbol.iterator] === "function") return Array.from(collection) as T[];
  return [];
}
